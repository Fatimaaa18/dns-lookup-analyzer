"""API routes for DNS lookup history (placeholder endpoints)."""

from flask import Blueprint, jsonify

history_bp = Blueprint("history", __name__, url_prefix="/api")


@history_bp.get("/history")
def list_history():
    """Planned endpoint for listing saved DNS lookup history."""
    return jsonify(
        {
            "status": "error",
            "message": "GET /api/history is not implemented yet.",
        }
    ), 501


@history_bp.get("/history/<int:entry_id>")
def get_history_entry(entry_id: int):
    """Planned endpoint for retrieving a single lookup history entry."""
    return jsonify(
        {
            "status": "error",
            "message": f"GET /api/history/{entry_id} is not implemented yet.",
        }
    ), 501
