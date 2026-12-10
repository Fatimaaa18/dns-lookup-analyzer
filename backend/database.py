"""SQLite database connection and schema management (planned implementation)."""

import sqlite3


def get_connection(db_path: str) -> sqlite3.Connection:
    """Open a SQLite database connection with row access by column name."""
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    return conn


def init_db(db_path: str) -> None:
    """Initialize required SQLite tables for lookup history.

    Raises:
        NotImplementedError: Database schema initialization is not implemented yet.
    """
    raise NotImplementedError("Database initialization is not implemented yet.")
