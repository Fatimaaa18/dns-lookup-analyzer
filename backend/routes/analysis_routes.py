"""API routes for DNS analysis and resolver comparison (placeholder endpoints)."""

from flask import Blueprint, jsonify

analysis_bp = Blueprint("analysis", __name__, url_prefix="/api")


@analysis_bp.post("/compare")
def compare_dns_resolvers():
    """Planned endpoint for comparing DNS responses across resolvers."""
    return jsonify(
        {
            "status": "error",
            "message": "POST /api/compare is not implemented yet.",
        }
    ), 501
