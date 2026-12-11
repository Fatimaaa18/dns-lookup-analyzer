"""SQLite database connection and schema management."""

from __future__ import annotations

from contextlib import closing
from pathlib import Path
import sqlite3


_CREATE_LOOKUP_HISTORY_TABLE_SQL = """
CREATE TABLE IF NOT EXISTS lookup_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    domain TEXT NOT NULL,
    record_type TEXT NOT NULL,
    resolver TEXT,
    status TEXT NOT NULL,
    response_time_ms REAL,
    record_count INTEGER NOT NULL DEFAULT 0,
    records_json TEXT NOT NULL,
    analysis_json TEXT NOT NULL,
    error_json TEXT,
    created_at TEXT NOT NULL
);
"""

_CREATE_HISTORY_ORDER_INDEX_SQL = """
CREATE INDEX IF NOT EXISTS idx_lookup_history_created_at_id
ON lookup_history (created_at DESC, id DESC);
"""

_CREATE_DOMAIN_HISTORY_INDEX_SQL = """
CREATE INDEX IF NOT EXISTS idx_lookup_history_domain_created_at_id
ON lookup_history (domain, created_at DESC, id DESC);
"""


def _normalize_db_path(db_path: str | Path) -> str:
    """Validate a SQLite database path and return its normalized string form."""
    if not isinstance(db_path, (str, Path)):
        raise ValueError("Database path must be a string or pathlib.Path.")

    raw_path = str(db_path).strip()
    if not raw_path or "\x00" in raw_path:
        raise ValueError("Database path must not be empty or contain null bytes.")

    if raw_path == ":memory:":
        return ":memory:"

    if raw_path in (".", "..") or raw_path.endswith(("/", "\\")):
        raise ValueError(f"Database path must refer to a file, not a directory: {db_path!r}.")

    path_obj = Path(raw_path)
    if path_obj.exists() and path_obj.is_dir():
        raise ValueError(f"Database path refers to an existing directory: {db_path!r}.")

    return str(path_obj)


def get_connection(db_path: str | Path) -> sqlite3.Connection:
    """Open a SQLite database connection with row access by column name."""
    normalized_path = _normalize_db_path(db_path)

    if normalized_path != ":memory:":
        parent_dir = Path(normalized_path).parent
        if str(parent_dir) not in ("", "."):
            parent_dir.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(normalized_path)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: str | Path) -> None:
    """Initialize required SQLite tables and indexes for lookup history."""
    with closing(get_connection(db_path)) as conn:
        with conn:
            conn.execute("BEGIN")
            conn.execute(_CREATE_LOOKUP_HISTORY_TABLE_SQL)
            conn.execute(_CREATE_HISTORY_ORDER_INDEX_SQL)
            conn.execute(_CREATE_DOMAIN_HISTORY_INDEX_SQL)
