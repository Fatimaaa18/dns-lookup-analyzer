"""API routes for DNS lookup operations (placeholder endpoints)."""

from flask import Blueprint, jsonify

lookup_bp = Blueprint("lookup", __name__, url_prefix="/api")


@lookup_bp.post("/lookup")
def lookup_domain():
    """Planned endpoint for performing a DNS lookup."""
    return jsonify(
        {
            "status": "error",
            "message": "POST /api/lookup is not implemented yet.",
        }
    ), 501
