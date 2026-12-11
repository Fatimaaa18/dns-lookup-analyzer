"""Unit tests for backend.database."""

from contextlib import closing
from pathlib import Path
import sqlite3

import pytest

from backend.database import get_connection, init_db


def _insert_sample_row(conn: sqlite3.Connection, domain: str = "example.com") -> int:
    """Insert a valid lookup_history row and return its inserted ID."""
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
            domain,
            "A",
            "8.8.8.8",
            "success",
            21.5,
            1,
            '[{"type": "A", "value": "192.0.2.1", "ttl": 3600}]',
            '{"record_count": 1, "min_ttl": 3600}',
            None,
            "2026-12-11T10:00:00Z",
        ),
    )
    return int(cursor.lastrowid)


class TestGetConnection:
    """Tests for get_connection()."""

    def test_creates_connection_with_str_and_path_and_enables_row_factory(self, tmp_path):
        str_db = str(tmp_path / "str_test.db")
        path_db = tmp_path / "path_test.db"

        with closing(get_connection(str_db)) as conn_str:
            assert isinstance(conn_str, sqlite3.Connection)
            assert conn_str.row_factory is sqlite3.Row
            row = conn_str.execute("SELECT 42 AS answer").fetchone()
            assert row["answer"] == 42

        with closing(get_connection(path_db)) as conn_path:
            assert isinstance(conn_path, sqlite3.Connection)
            assert conn_path.row_factory is sqlite3.Row

    def test_in_memory_connection_does_not_create_directory_or_file(self, tmp_path, monkeypatch):
        monkeypatch.chdir(tmp_path)

        with closing(get_connection(":memory:")) as conn:
            assert isinstance(conn, sqlite3.Connection)
            assert conn.row_factory is sqlite3.Row
            row = conn.execute("SELECT 'ok' AS status").fetchone()
            assert row["status"] == "ok"

        assert list(tmp_path.iterdir()) == []

    def test_creates_nested_parent_directories_automatically(self, tmp_path):
        nested_db = tmp_path / "nested" / "sub" / "dns_history.db"
        assert not nested_db.parent.exists()

        with closing(get_connection(nested_db)) as conn:
            assert nested_db.parent.is_dir()
            assert isinstance(conn, sqlite3.Connection)

        assert nested_db.is_file()

    def test_get_connection_does_not_initialize_schema(self, tmp_path):
        db_file = tmp_path / "uninitialized.db"

        with closing(get_connection(db_file)) as conn:
            with pytest.raises(sqlite3.OperationalError, match="no such table: lookup_history"):
                conn.execute("SELECT * FROM lookup_history")

    @pytest.mark.parametrize(
        "bad_path",
        [
            "",
            "   ",
            None,
            123,
            True,
            ".",
            "..",
            Path(""),
            Path("."),
            "folder/",
            "folder\\",
            "bad\x00path.db",
        ],
    )
    def test_invalid_or_empty_paths_raise_value_error(self, bad_path):
        with pytest.raises(ValueError):
            get_connection(bad_path)

    def test_existing_directory_path_raises_value_error(self, tmp_path):
        with pytest.raises(ValueError):
            get_connection(tmp_path)


class TestInitDb:
    """Tests for init_db() schema, indexes, idempotency, and constraints."""

    def test_creates_lookup_history_table_with_expected_columns(self, tmp_path):
        db_file = tmp_path / "schema.db"
        init_db(db_file)

        with closing(get_connection(db_file)) as conn:
            columns = conn.execute("PRAGMA table_info(lookup_history)").fetchall()

        column_map = {col["name"]: col for col in columns}
        expected_columns = [
            "id",
            "domain",
            "record_type",
            "resolver",
            "status",
            "response_time_ms",
            "record_count",
            "records_json",
            "analysis_json",
            "error_json",
            "created_at",
        ]
        assert list(column_map.keys()) == expected_columns

        assert column_map["id"]["type"] == "INTEGER"
        assert column_map["id"]["pk"] == 1
        assert column_map["domain"]["notnull"] == 1
        assert column_map["record_type"]["notnull"] == 1
        assert column_map["resolver"]["notnull"] == 0
        assert column_map["status"]["notnull"] == 1
        assert column_map["response_time_ms"]["type"] == "REAL"
        assert column_map["response_time_ms"]["notnull"] == 0
        assert column_map["record_count"]["notnull"] == 1
        assert column_map["record_count"]["dflt_value"] == "0"
        assert column_map["records_json"]["notnull"] == 1
        assert column_map["analysis_json"]["notnull"] == 1
        assert column_map["error_json"]["notnull"] == 0
        assert column_map["created_at"]["notnull"] == 1

    def test_creates_expected_indexes(self, tmp_path):
        db_file = tmp_path / "indexes.db"
        init_db(db_file)

        with closing(get_connection(db_file)) as conn:
            indexes = conn.execute("PRAGMA index_list(lookup_history)").fetchall()
            index_names = {row["name"] for row in indexes}

            assert "idx_lookup_history_created_at_id" in index_names
            assert "idx_lookup_history_domain_created_at_id" in index_names

            order_cols = [
                row["name"]
                for row in conn.execute("PRAGMA index_info(idx_lookup_history_created_at_id)").fetchall()
            ]
            domain_cols = [
                row["name"]
                for row in conn.execute("PRAGMA index_info(idx_lookup_history_domain_created_at_id)").fetchall()
            ]

        assert order_cols == ["created_at", "id"]
        assert domain_cols == ["domain", "created_at", "id"]

    def test_repeated_init_db_is_idempotent_and_preserves_existing_rows(self, tmp_path):
        db_file = tmp_path / "idempotent.db"
        init_db(db_file)

        with closing(get_connection(db_file)) as conn:
            with conn:
                inserted_id = _insert_sample_row(conn, domain="example.com")

        # Re-running init_db must succeed without deleting or altering existing data
        init_db(db_file)
        init_db(str(db_file))

        with closing(get_connection(db_file)) as conn:
            rows = conn.execute("SELECT * FROM lookup_history").fetchall()

        assert len(rows) == 1
        assert rows[0]["id"] == inserted_id
        assert rows[0]["domain"] == "example.com"
        assert rows[0]["record_type"] == "A"
        assert rows[0]["resolver"] == "8.8.8.8"
        assert rows[0]["status"] == "success"
        assert rows[0]["response_time_ms"] == 21.5
        assert rows[0]["record_count"] == 1

    def test_insert_with_default_record_count_and_nullable_fields(self, tmp_path):
        db_file = tmp_path / "defaults.db"
        init_db(db_file)

        with closing(get_connection(db_file)) as conn:
            with conn:
                conn.execute(
                    """
                    INSERT INTO lookup_history (
                        domain, record_type, status, records_json, analysis_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    ("example.org", "AAAA", "error", "[]", '{"notes": []}', "2026-12-11T10:05:00Z"),
                )
            row = conn.execute("SELECT * FROM lookup_history WHERE domain = ?", ("example.org",)).fetchone()

        assert row is not None
        assert row["resolver"] is None
        assert row["response_time_ms"] is None
        assert row["record_count"] == 0
        assert row["error_json"] is None

    @pytest.mark.parametrize(
        "missing_column",
        ["domain", "record_type", "status", "records_json", "analysis_json", "created_at"],
    )
    def test_not_null_constraints_enforced(self, tmp_path, missing_column):
        db_file = tmp_path / "constraints.db"
        init_db(db_file)

        values = {
            "domain": "example.com",
            "record_type": "A",
            "status": "success",
            "records_json": "[]",
            "analysis_json": "{}",
            "created_at": "2026-12-11T10:10:00Z",
        }
        values[missing_column] = None

        with closing(get_connection(db_file)) as conn:
            with pytest.raises(sqlite3.IntegrityError):
                with conn:
                    conn.execute(
                        """
                        INSERT INTO lookup_history (
                            domain, record_type, status, records_json, analysis_json, created_at
                        ) VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (
                            values["domain"],
                            values["record_type"],
                            values["status"],
                            values["records_json"],
                            values["analysis_json"],
                            values["created_at"],
                        ),
                    )

    def test_init_db_rolls_back_atomically_on_index_failure(self, tmp_path):
        db_file = tmp_path / "atomic_rollback.db"

        # Pre-create a table sharing the second index's name so CREATE TABLE and the
        # first CREATE INDEX succeed, while the second CREATE INDEX fails.
        with closing(get_connection(db_file)) as conn:
            with conn:
                conn.execute("CREATE TABLE idx_lookup_history_domain_created_at_id (marker INTEGER NOT NULL)")
                conn.execute("INSERT INTO idx_lookup_history_domain_created_at_id (marker) VALUES (99)")

        with pytest.raises(sqlite3.OperationalError):
            init_db(db_file)

        with closing(get_connection(db_file)) as conn:
            objects = {
                (row["type"], row["name"])
                for row in conn.execute("SELECT type, name FROM sqlite_master").fetchall()
            }
            preserved_rows = conn.execute(
                "SELECT marker FROM idx_lookup_history_domain_created_at_id"
            ).fetchall()

        assert ("table", "lookup_history") not in objects
        assert ("index", "idx_lookup_history_created_at_id") not in objects
        assert ("table", "idx_lookup_history_domain_created_at_id") in objects
        assert [row["marker"] for row in preserved_rows] == [99]
