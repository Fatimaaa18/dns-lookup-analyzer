"""API routes for DNS lookup history."""

from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from backend.history import get_history, get_history_by_id

history_bp = Blueprint("history", __name__, url_prefix="/api")

_DEFAULT_HISTORY_LIMIT = 50


@history_bp.get("/history")
def list_history():
    """Retrieve saved DNS lookup history entries ordered newest first."""
    raw_limit = request.args.get("limit")
    if raw_limit is None:
        limit = _DEFAULT_HISTORY_LIMIT
    else:
        try:
            limit = int(raw_limit)
        except ValueError:
            return (
                jsonify(
                    {
                        "status": "error",
                        "message": "Query parameter 'limit' must be a positive integer.",
                    }
                ),
                400,
            )

    domain = request.args.get("domain")
    db_path = current_app.config["DATABASE_PATH"]

    try:
        items = get_history(db_path, limit=limit, domain=domain)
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

    return (
        jsonify(
            {
                "status": "success",
                "count": len(items),
                "items": items,
            }
        ),
        200,
    )


@history_bp.get("/history/<int:entry_id>")
def get_history_entry(entry_id: int):
    """Retrieve a single saved DNS lookup history entry by ID."""
    db_path = current_app.config["DATABASE_PATH"]

    try:
        item = get_history_by_id(db_path, entry_id)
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

    if item is None:
        return (
            jsonify(
                {
                    "status": "error",
                    "message": f"History entry {entry_id} not found.",
                }
            ),
            404,
        )

    return (
        jsonify(
            {
                "status": "success",
                "item": item,
            }
        ),
        200,
    )
