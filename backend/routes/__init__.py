"""Route blueprint registration for the backend API."""

from flask import Flask

from backend.routes.analysis_routes import analysis_bp
from backend.routes.history_routes import history_bp
from backend.routes.lookup_routes import lookup_bp


def register_blueprints(app: Flask) -> None:
    """Register all API route blueprints on the Flask app."""
    app.register_blueprint(lookup_bp)
    app.register_blueprint(analysis_bp)
    app.register_blueprint(history_bp)
