"""Flask application entry point and factory."""

import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, send_from_directory

from backend.database import init_db
from backend.routes import register_blueprints

load_dotenv()

FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"


def create_app(test_config=None):
    """Create and configure the Flask application instance."""
    app = Flask(
        __name__,
        static_folder=str(FRONTEND_DIR),
        static_url_path="",
    )

    app.config.from_mapping(
        DATABASE_PATH=os.getenv("DATABASE_PATH", "dns_history.db"),
        DNS_TIMEOUT=float(os.getenv("DNS_TIMEOUT", "5.0")),
    )

    if test_config is not None:
        app.config.update(test_config)

    should_init_db = not app.config.get("TESTING", False) or (
        test_config is not None and "DATABASE_PATH" in test_config
    )
    if should_init_db:
        init_db(app.config["DATABASE_PATH"])

    register_blueprints(app)

    @app.get("/")
    def index():
        """Serve the frontend landing page."""
        return send_from_directory(FRONTEND_DIR, "index.html")

    @app.get("/api/health")
    def health_check():
        """Return basic service health status."""
        return jsonify({"status": "ok", "service": "dns-lookup-analyzer"}), 200

    return app


if __name__ == "__main__":
    app = create_app()
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "5000"))
    debug = os.getenv("FLASK_DEBUG", "1") == "1"
    app.run(host=host, port=port, debug=debug)
