"""Lookup history persistence operations."""

from __future__ import annotations

from contextlib import closing
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3
from typing import Any

from backend.database import get_connection


_VALID_STATUSES = ("success", "error")


def _validate_positive_int(value: Any, field_name: str) -> int:
    """Validate that a value is a positive integer and not a boolean."""
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ValueError(f"{field_name} must be a positive integer.")
    return value


def _validate_non_empty_str(value: Any, field_name: str) -> str:
    """Validate that a value is a non-empty string and return it trimmed."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field_name} must be a non-empty string.")
    return value.strip()


def _normalize_optional_resolver(resolver: Any) -> str | None:
    """Validate an optional resolver value and return trimmed string or None."""
    if resolver is None:
        return None
    if not isinstance(resolver, str):
        raise ValueError("resolver must be a string or None.")
    cleaned = resolver.strip()
    return cleaned or None


def _normalize_optional_response_time(response_time_ms: Any) -> float | None:
    """Validate optional response time in milliseconds."""
    if response_time_ms is None:
        return None
    if isinstance(response_time_ms, bool) or not isinstance(response_time_ms, (int, float)):
        raise ValueError("response_time_ms must be a number or None.")
    value = float(response_time_ms)
    if not math.isfinite(value) or value < 0:
        raise ValueError("response_time_ms must be a finite non-negative number.")
    return value


def _normalize_created_at(created_at: Any) -> str:
    """Validate optional created_at string or generate current UTC ISO-8601 timestamp."""
    if created_at is None:
        return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    return _validate_non_empty_str(created_at, "created_at")


def _extract_lookup_fields(lookup_record: dict[str, Any]) -> dict[str, Any]:
    """Validate and normalize a lookup record dictionary for SQLite storage."""
    if not isinstance(lookup_record, dict):
        raise ValueError("lookup_record must be a dictionary.")

    query = lookup_record.get("query")
    if query is not None and not isinstance(query, dict):
        raise ValueError("lookup_record['query'] must be a dictionary when provided.")
    query_dict = query if isinstance(query, dict) else {}

    raw_domain = lookup_record.get("domain") if "domain" in lookup_record else query_dict.get("domain")
    domain = _validate_non_empty_str(raw_domain, "domain")

    raw_record_type = (
        lookup_record.get("record_type")
        if "record_type" in lookup_record
        else query_dict.get("record_type")
    )
    record_type = _validate_non_empty_str(raw_record_type, "record_type").upper()

    raw_resolver = (
        lookup_record.get("resolver")
        if "resolver" in lookup_record
        else query_dict.get("resolver")
    )
    resolver = _normalize_optional_resolver(raw_resolver)

    status = _validate_non_empty_str(lookup_record.get("status"), "status").lower()
    if status not in _VALID_STATUSES:
        raise ValueError(f"status must be one of {_VALID_STATUSES}.")

    response_time_ms = _normalize_optional_response_time(lookup_record.get("response_time_ms"))

    records = lookup_record.get("records")
    if not isinstance(records, list):
        raise ValueError("records must be a list.")

    analysis = lookup_record.get("analysis")
    if not isinstance(analysis, dict):
        raise ValueError("analysis must be a dictionary.")

    raw_record_count = lookup_record.get("record_count")
    if raw_record_count is None:
        record_count = len(records)
    elif isinstance(raw_record_count, bool) or not isinstance(raw_record_count, int) or raw_record_count < 0:
        raise ValueError("record_count must be a non-negative integer.")
    else:
        record_count = raw_record_count

    error = lookup_record.get("error")
    if error is not None and not isinstance(error, dict):
        raise ValueError("error must be a dictionary or None.")

    created_at = _normalize_created_at(lookup_record.get("created_at"))

    try:
        records_json = json.dumps(records)
        analysis_json = json.dumps(analysis)
        error_json = json.dumps(error) if error is not None else None
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Lookup record fields must be JSON-serializable: {exc}") from exc

    return {
        "domain": domain,
        "record_type": record_type,
        "resolver": resolver,
        "status": status,
        "response_time_ms": response_time_ms,
        "record_count": record_count,
        "records_json": records_json,
        "analysis_json": analysis_json,
        "error_json": error_json,
        "created_at": created_at,
    }


def save_lookup(db_path: str | Path, lookup_record: dict) -> int:
    """Save a DNS lookup entry to SQLite history and return its row ID."""
    fields = _extract_lookup_fields(lookup_record)

    with closing(get_connection(db_path)) as conn:
        with conn:
            cursor = conn.execute(
                """
                INSERT INTO lookup_history (
                    domain,
                    record_type,
                    resolver,
                    status,
                    response_time_ms,
                    record_count,
                    records_json,
                    analysis_json,
                    error_json,
                    created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    fields["domain"],
                    fields["record_type"],
                    fields["resolver"],
                    fields["status"],
                    fields["response_time_ms"],
                    fields["record_count"],
                    fields["records_json"],
                    fields["analysis_json"],
                    fields["error_json"],
                    fields["created_at"],
                ),
            )
            return int(cursor.lastrowid)


def get_history(db_path: str | Path, limit: int = 50, domain: str | None = None) -> list[dict]:
    """Retrieve recent DNS lookup history summary entries ordered newest first."""
    validated_limit = _validate_positive_int(limit, "limit")
    domain_filter = _validate_non_empty_str(domain, "domain") if domain is not None else None

    with closing(get_connection(db_path)) as conn:
        if domain_filter is not None:
            rows = conn.execute(
                """
                SELECT id, domain, record_type, resolver, response_time_ms, created_at
                FROM lookup_history
                WHERE domain = ?
                ORDER BY created_at DESC, id DESC
                LIMIT ?
                """,
                (domain_filter, validated_limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, domain, record_type, resolver, response_time_ms, created_at
                FROM lookup_history
                ORDER BY created_at DESC, id DESC
                LIMIT ?
                """,
                (validated_limit,),
            ).fetchall()

    return [
        {
            "id": row["id"],
            "domain": row["domain"],
            "record_type": row["record_type"],
            "resolver": row["resolver"],
            "response_time_ms": row["response_time_ms"],
            "created_at": row["created_at"],
        }
        for row in rows
    ]


def _row_to_full_entry(row: sqlite3.Row) -> dict[str, Any]:
    """Convert a full lookup_history row into a deserialized dictionary."""
    return {
        "id": row["id"],
        "domain": row["domain"],
        "record_type": row["record_type"],
        "resolver": row["resolver"],
        "status": row["status"],
        "response_time_ms": row["response_time_ms"],
        "record_count": row["record_count"],
        "records": json.loads(row["records_json"]),
        "analysis": json.loads(row["analysis_json"]),
        "error": json.loads(row["error_json"]) if row["error_json"] is not None else None,
        "created_at": row["created_at"],
    }


def get_history_by_id(db_path: str | Path, entry_id: int) -> dict | None:
    """Retrieve a single DNS lookup history entry by its ID, or None if missing."""
    validated_id = _validate_positive_int(entry_id, "entry_id")

    with closing(get_connection(db_path)) as conn:
        row = conn.execute(
            """
            SELECT
                id,
                domain,
                record_type,
                resolver,
                status,
                response_time_ms,
                record_count,
                records_json,
                analysis_json,
                error_json,
                created_at
            FROM lookup_history
            WHERE id = ?
            """,
            (validated_id,),
        ).fetchone()

    if row is None:
        return None

    return _row_to_full_entry(row)
