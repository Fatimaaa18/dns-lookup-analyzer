"""API routes for DNS lookup operations."""

from __future__ import annotations

import sqlite3

from flask import Blueprint, current_app, jsonify, request

from backend.dns_analysis import analyze_dns_response
from backend.dns_lookup import perform_dns_lookup
from backend.history import save_lookup

lookup_bp = Blueprint("lookup", __name__, url_prefix="/api")

_DNS_ERROR_STATUS_CODES: dict[str, int] = {
    "NXDOMAIN": 404,
    "NO_ANSWER": 422,
    "TIMEOUT": 504,
    "NO_NAMESERVERS": 502,
    "DNS_ERROR": 502,
}


@lookup_bp.post("/lookup")
def lookup_domain():
    """Perform a DNS lookup, analyze the response, and persist it to history."""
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
    resolver_ip = payload.get("resolver")

    default_timeout = current_app.config.get("DNS_TIMEOUT", 5.0)
    raw_timeout = payload.get("timeout")
    timeout = default_timeout if raw_timeout is None else raw_timeout

    try:
        lookup_result = perform_dns_lookup(
            domain=domain,
            record_type=record_type,
            resolver_ip=resolver_ip,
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

    analysis_result = analyze_dns_response(lookup_result)

    history_record = {
        "domain": lookup_result["query"]["domain"],
        "record_type": lookup_result["query"]["record_type"],
        "resolver": lookup_result["query"].get("resolver"),
        "status": lookup_result["status"],
        "response_time_ms": lookup_result["response_time_ms"],
        "record_count": lookup_result["record_count"],
        "records": lookup_result["records"],
        "analysis": analysis_result,
        "error": lookup_result.get("error"),
    }

    try:
        history_id = save_lookup(current_app.config["DATABASE_PATH"], history_record)
    except (sqlite3.Error, OSError, ValueError):
        current_app.logger.exception("Failed to save DNS lookup history.")
        return (
            jsonify(
                {
                    "status": "error",
                    "message": "Failed to save DNS lookup history.",
                }
            ),
            500,
        )

    if lookup_result["status"] == "error":
        error_info = lookup_result.get("error") or {}
        error_code = error_info.get("code", "DNS_ERROR")
        error_message = error_info.get("message", "DNS lookup failed.")
        http_status = _DNS_ERROR_STATUS_CODES.get(error_code, 502)

        return (
            jsonify(
                {
                    "status": "error",
                    "message": error_message,
                    "error": error_info,
                    "query": lookup_result["query"],
                    "response_time_ms": lookup_result["response_time_ms"],
                    "records": lookup_result["records"],
                    "analysis": analysis_result,
                    "history_id": history_id,
                }
            ),
            http_status,
        )

    return (
        jsonify(
            {
                "status": "success",
                "query": lookup_result["query"],
                "response_time_ms": lookup_result["response_time_ms"],
                "ttl": lookup_result["ttl"],
                "record_count": lookup_result["record_count"],
                "records": lookup_result["records"],
                "analysis": analysis_result,
                "history_id": history_id,
            }
        ),
        200,
    )
