"""Unit tests for backend.history."""

from contextlib import closing
import re
import sqlite3

import pytest

from backend.database import get_connection, init_db
from backend.history import get_history, get_history_by_id, save_lookup


def _sample_success_record(
    *,
    domain: str = "example.com",
    record_type: str = "A",
    resolver: str | None = "8.8.8.8",
    response_time_ms: float | None = 24.5,
    created_at: str | None = "2026-12-11T10:00:00Z",
) -> dict:
    """Create a valid successful lookup payload for history persistence."""
    record = {
        "domain": domain,
        "record_type": record_type,
        "resolver": resolver,
        "status": "success",
        "response_time_ms": response_time_ms,
        "record_count": 1,
        "records": [{"type": record_type, "value": "192.0.2.1", "ttl": 3600}],
        "analysis": {
            "record_count": 1,
            "min_ttl": 3600,
            "max_ttl": 3600,
            "ttl_category": "standard",
            "notes": ["Standard TTL"],
        },
        "error": None,
    }
    if created_at is not None:
        record["created_at"] = created_at
    return record


def _sample_error_record(
    *,
    domain: str = "missing.example",
    created_at: str | None = "2026-12-11T10:05:00Z",
) -> dict:
    """Create a valid failed DNS lookup payload for history persistence."""
    record = {
        "query": {
            "domain": domain,
            "record_type": "AAAA",
            "resolver": "1.1.1.1",
        },
        "status": "error",
        "response_time_ms": 18.2,
        "records": [],
        "analysis": {
            "record_count": 0,
            "min_ttl": None,
            "max_ttl": None,
            "ttl_category": "unavailable",
            "error_code": "NXDOMAIN",
            "notes": ["Domain name does not exist in DNS (NXDOMAIN)."],
        },
        "error": {
            "code": "NXDOMAIN",
            "message": f"Domain '{domain}' does not exist (NXDOMAIN).",
        },
    }
    if created_at is not None:
        record["created_at"] = created_at
    return record


class TestSaveLookup:
    """Tests for save_lookup()."""

    def test_saves_success_and_error_lookups_with_incrementing_ids(self, tmp_path):
        db_file = tmp_path / "history.db"
        init_db(db_file)

        first_id = save_lookup(db_file, _sample_success_record())
        second_id = save_lookup(db_file, _sample_error_record())

        assert isinstance(first_id, int)
        assert isinstance(second_id, int)
        assert first_id == 1
        assert second_id == 2

        first_entry = get_history_by_id(db_file, first_id)
        second_entry = get_history_by_id(db_file, second_id)

        assert first_entry == {
            "id": 1,
            "domain": "example.com",
            "record_type": "A",
            "resolver": "8.8.8.8",
            "status": "success",
            "response_time_ms": 24.5,
            "record_count": 1,
            "records": [{"type": "A", "value": "192.0.2.1", "ttl": 3600}],
            "analysis": {
                "record_count": 1,
                "min_ttl": 3600,
                "max_ttl": 3600,
                "ttl_category": "standard",
                "notes": ["Standard TTL"],
            },
            "error": None,
            "created_at": "2026-12-11T10:00:00Z",
        }
        assert second_entry == {
            "id": 2,
            "domain": "missing.example",
            "record_type": "AAAA",
            "resolver": "1.1.1.1",
            "status": "error",
            "response_time_ms": 18.2,
            "record_count": 0,
            "records": [],
            "analysis": {
                "record_count": 0,
                "min_ttl": None,
                "max_ttl": None,
                "ttl_category": "unavailable",
                "error_code": "NXDOMAIN",
                "notes": ["Domain name does not exist in DNS (NXDOMAIN)."],
            },
            "error": {
                "code": "NXDOMAIN",
                "message": "Domain 'missing.example' does not exist (NXDOMAIN).",
            },
            "created_at": "2026-12-11T10:05:00Z",
        }

    def test_missing_optional_fields_store_null_and_generate_utc_timestamp(self, tmp_path):
        db_file = tmp_path / "optional.db"
        init_db(db_file)

        payload = {
            "domain": "  example.org  ",
            "record_type": "mx",
            "resolver": "   ",
            "status": "success",
            "response_time_ms": None,
            "records": [{"type": "MX", "value": "10 mail.example.org", "ttl": 600}],
            "analysis": {"record_count": 1, "notes": []},
        }

        entry_id = save_lookup(db_file, payload)

        with closing(get_connection(db_file)) as conn:
            raw_row = conn.execute("SELECT * FROM lookup_history WHERE id = ?", (entry_id,)).fetchone()

        assert raw_row["domain"] == "example.org"
        assert raw_row["record_type"] == "MX"
        assert raw_row["resolver"] is None
        assert raw_row["response_time_ms"] is None
        assert raw_row["record_count"] == 1
        assert raw_row["error_json"] is None
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", raw_row["created_at"])

    @pytest.mark.parametrize(
        "bad_payload",
        [
            None,
            "not-a-dict",
            [],
            {"query": "not-a-dict", "status": "success", "records": [], "analysis": {}},
            {"record_type": "A", "status": "success", "records": [], "analysis": {}},
            {"domain": "", "record_type": "A", "status": "success", "records": [], "analysis": {}},
            {"domain": 123, "record_type": "A", "status": "success", "records": [], "analysis": {}},
            {"domain": "example.com", "status": "success", "records": [], "analysis": {}},
            {"domain": "example.com", "record_type": "  ", "status": "success", "records": [], "analysis": {}},
            {"domain": "example.com", "record_type": "A", "status": "pending", "records": [], "analysis": {}},
            {"domain": "example.com", "record_type": "A", "resolver": 8888, "status": "success", "records": [], "analysis": {}},
            {"domain": "example.com", "record_type": "A", "status": "success", "response_time_ms": True, "records": [], "analysis": {}},
            {"domain": "example.com", "record_type": "A", "status": "success", "response_time_ms": -1.0, "records": [], "analysis": {}},
            {"domain": "example.com", "record_type": "A", "status": "success", "response_time_ms": float("nan"), "records": [], "analysis": {}},
            {"domain": "example.com", "record_type": "A", "status": "success", "records": "[]", "analysis": {}},
            {"domain": "example.com", "record_type": "A", "status": "success", "records": [], "analysis": []},
            {"domain": "example.com", "record_type": "A", "status": "success", "record_count": True, "records": [], "analysis": {}},
            {"domain": "example.com", "record_type": "A", "status": "success", "record_count": -1, "records": [], "analysis": {}},
            {"domain": "example.com", "record_type": "A", "status": "success", "records": [], "analysis": {}, "error": "fail"},
            {"domain": "example.com", "record_type": "A", "status": "success", "records": [], "analysis": {}, "created_at": ""},
            {"domain": "example.com", "record_type": "A", "status": "success", "records": [object()], "analysis": {}},
        ],
    )
    def test_invalid_lookup_record_raises_value_error(self, tmp_path, bad_payload):
        db_file = tmp_path / "validation.db"
        init_db(db_file)

        with pytest.raises(ValueError):
            save_lookup(db_file, bad_payload)

        assert get_history(db_file) == []

    def test_uninitialized_database_raises_operational_error(self, tmp_path):
        db_file = tmp_path / "no_schema.db"

        with pytest.raises(sqlite3.OperationalError, match="no such table: lookup_history"):
            save_lookup(db_file, _sample_success_record())


class TestGetHistory:
    """Tests for get_history()."""

    def test_empty_database_returns_empty_list(self, tmp_path):
        db_file = tmp_path / "empty.db"
        init_db(db_file)

        assert get_history(db_file) == []

    def test_returns_only_summary_fields_ordered_newest_first(self, tmp_path):
        db_file = tmp_path / "ordered.db"
        init_db(db_file)

        id1 = save_lookup(db_file, _sample_success_record(domain="older.example", created_at="2026-12-11T09:00:00Z"))
        id2 = save_lookup(db_file, _sample_success_record(domain="tie-first.example", created_at="2026-12-11T10:00:00Z"))
        id3 = save_lookup(db_file, _sample_success_record(domain="tie-second.example", created_at="2026-12-11T10:00:00Z"))
        id4 = save_lookup(db_file, _sample_success_record(domain="newest.example", created_at="2026-12-11T11:00:00Z"))

        items = get_history(db_file)

        assert [item["id"] for item in items] == [id4, id3, id2, id1]
        expected_keys = {"id", "domain", "record_type", "resolver", "response_time_ms", "created_at"}
        for item in items:
            assert set(item.keys()) == expected_keys

    def test_limit_and_domain_filtering(self, tmp_path):
        db_file = tmp_path / "filter.db"
        init_db(db_file)

        save_lookup(db_file, _sample_success_record(domain="alpha.example", created_at="2026-12-11T09:00:00Z"))
        save_lookup(db_file, _sample_success_record(domain="beta.example", created_at="2026-12-11T10:00:00Z"))
        alpha_latest = save_lookup(
            db_file, _sample_success_record(domain="alpha.example", created_at="2026-12-11T11:00:00Z")
        )
        save_lookup(db_file, _sample_success_record(domain="gamma.example", created_at="2026-12-11T12:00:00Z"))

        limited = get_history(db_file, limit=2)
        assert len(limited) == 2
        assert [item["domain"] for item in limited] == ["gamma.example", "alpha.example"]

        filtered = get_history(db_file, domain="  alpha.example  ")
        assert len(filtered) == 2
        assert filtered[0]["id"] == alpha_latest
        assert all(item["domain"] == "alpha.example" for item in filtered)

        filtered_limited = get_history(db_file, limit=1, domain="alpha.example")
        assert len(filtered_limited) == 1
        assert filtered_limited[0]["id"] == alpha_latest

        assert get_history(db_file, domain="nonexistent.example") == []

    @pytest.mark.parametrize("bad_limit", [0, -1, True, False, 1.5, "10", None])
    def test_invalid_limit_raises_value_error(self, tmp_path, bad_limit):
        db_file = tmp_path / "bad_limit.db"
        init_db(db_file)

        with pytest.raises(ValueError):
            get_history(db_file, limit=bad_limit)

    @pytest.mark.parametrize("bad_domain", ["", "   ", 123, ["example.com"]])
    def test_invalid_domain_filter_raises_value_error(self, tmp_path, bad_domain):
        db_file = tmp_path / "bad_domain.db"
        init_db(db_file)

        with pytest.raises(ValueError):
            get_history(db_file, domain=bad_domain)


class TestGetHistoryById:
    """Tests for get_history_by_id()."""

    def test_returns_none_for_missing_id(self, tmp_path):
        db_file = tmp_path / "missing_id.db"
        init_db(db_file)
        save_lookup(db_file, _sample_success_record())

        assert get_history_by_id(db_file, 999) is None

    @pytest.mark.parametrize("bad_id", [0, -5, True, False, 1.5, "1", None])
    def test_invalid_entry_id_raises_value_error(self, tmp_path, bad_id):
        db_file = tmp_path / "bad_id.db"
        init_db(db_file)

        with pytest.raises(ValueError):
            get_history_by_id(db_file, bad_id)
