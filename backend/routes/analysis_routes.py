"""API routes for DNS analysis and resolver comparison."""

from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from backend.resolver_comparison import compare_resolvers

analysis_bp = Blueprint("analysis", __name__, url_prefix="/api")


@analysis_bp.post("/compare")
def compare_dns_resolvers():
    """Compare DNS responses across multiple resolvers."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return (
            jsonify(
                {
                    "status": "error",
                    "message": "Request body must be a valid JSON object.",
                }
            ),
            400,
        )

    domain = payload.get("domain")
    if domain is None:
        return (
            jsonify(
                {
                    "status": "error",
                    "message": "Field 'domain' is required.",
                }
            ),
            400,
        )

    raw_record_type = payload.get("record_type")
    record_type = "A" if raw_record_type is None else raw_record_type
    resolvers = payload.get("resolvers")

    default_timeout = current_app.config.get("DNS_TIMEOUT", 5.0)
    raw_timeout = payload.get("timeout")
    timeout = default_timeout if raw_timeout is None else raw_timeout

    try:
        comparison_result = compare_resolvers(
            domain=domain,
            record_type=record_type,
            resolvers=resolvers,
            timeout=timeout,
        )
    except ValueError as exc:
        return (
            jsonify(
                {
                    "status": "error",
                    "message": str(exc),
                }
            ),
            400,
        )

    return jsonify(comparison_result), 200
