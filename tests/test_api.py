"""API endpoint tests for the Flask backend."""

from contextlib import closing
import importlib
import sqlite3
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import dns.exception
import dns.rdataclass
import dns.rdatatype
import dns.rdata
import dns.resolver
import pytest

import backend.app as app_module
from backend.app import create_app
from backend.database import get_connection
from backend.history import get_history_by_id, save_lookup


@pytest.fixture
def client(tmp_path):
    """Create a Flask test client backed by an isolated temporary database."""
    app = create_app({"TESTING": True, "DATABASE_PATH": str(tmp_path / "test_api.db")})
    return app.test_client()


def _make_mock_answer(record_type: str, rdata_texts: list[str], ttl: int = 3600, nameserver: str = "8.8.8.8"):
    """Create a mock dnspython Answer using real dnspython rdata records."""
    rdtype = dns.rdatatype.from_text(record_type)
    rdata_items = [
        dns.rdata.from_text(dns.rdataclass.IN, rdtype, text)
        for text in rdata_texts
    ]
    answer = MagicMock()
    answer.__iter__.return_value = iter(rdata_items)
    answer.rrset = SimpleNamespace(ttl=ttl)
    answer.nameserver = nameserver
    return answer


def test_health_endpoint(client):
    """Verify GET /api/health returns 200 OK with expected status payload."""
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.get_json() == {
        "status": "ok",
        "service": "dns-lookup-analyzer",
    }


class TestLookupEndpoint:
    """Tests for POST /api/lookup."""

    def test_successful_dns_lookup_and_analysis_integration(self, client):
        mock_resolver = MagicMock()
        mock_resolver.nameservers = ["8.8.8.8"]
        mock_resolver.resolve.return_value = _make_mock_answer(
            "MX",
            ["10 mail.example.com.", "20 backup.example.com."],
            ttl=3600,
            nameserver="8.8.8.8",
        )

        with patch("backend.dns_lookup.dns.resolver.Resolver", return_value=mock_resolver) as resolver_cls:
            response = client.post(
                "/api/lookup",
                json={"domain": "example.com", "record_type": "MX", "resolver": "8.8.8.8"},
            )

        # Ensure only one DNS query is executed (no duplicate query for analysis)
        resolver_cls.assert_called_once_with(configure=False)
        mock_resolver.resolve.assert_called_once_with("example.com", "MX")

        assert response.status_code == 200
        data = response.get_json()
        assert data["status"] == "success"
        assert data["query"]["domain"] == "example.com"
        assert data["query"]["record_type"] == "MX"
        assert data["query"]["resolver"] == "8.8.8.8"
        assert isinstance(data["response_time_ms"], float)
        assert data["ttl"] == 3600
        assert data["record_count"] == 2
        assert data["records"] == [
            {"type": "MX", "value": "10 mail.example.com", "ttl": 3600},
            {"type": "MX", "value": "20 backup.example.com", "ttl": 3600},
        ]
        assert data["analysis"]["status"] == "success"
        assert data["analysis"]["record_count"] == 2
        assert data["analysis"]["min_ttl"] == 3600
        assert data["analysis"]["max_ttl"] == 3600
        assert data["analysis"]["ttl_category"] == "standard"
        assert any("Multiple MX records" in note for note in data["analysis"]["notes"])
        assert isinstance(data["history_id"], int) and data["history_id"] == 1

        saved_entry = get_history_by_id(client.application.config["DATABASE_PATH"], data["history_id"])
        assert saved_entry is not None
        assert saved_entry["domain"] == "example.com"
        assert saved_entry["record_type"] == "MX"
        assert saved_entry["resolver"] == "8.8.8.8"
        assert saved_entry["status"] == "success"
        assert saved_entry["record_count"] == 2
        assert saved_entry["records"] == data["records"]
        assert saved_entry["analysis"] == data["analysis"]
        assert saved_entry["error"] is None

    def test_missing_or_null_record_type_defaults_to_a(self, client):
        mock_resolver = MagicMock()
        mock_resolver.nameservers = ["1.1.1.1"]
        mock_resolver.resolve.return_value = _make_mock_answer(
            "A", ["192.0.2.1"], ttl=300, nameserver="1.1.1.1"
        )

        with patch("backend.dns_lookup.dns.resolver.Resolver", return_value=mock_resolver):
            res_omitted = client.post("/api/lookup", json={"domain": "example.com"})
            res_null = client.post("/api/lookup", json={"domain": "example.com", "record_type": None})

        assert res_omitted.status_code == 200
        assert res_omitted.get_json()["query"]["record_type"] == "A"
        assert res_null.status_code == 200
        assert res_null.get_json()["query"]["record_type"] == "A"
        assert mock_resolver.resolve.call_count == 2
        mock_resolver.resolve.assert_any_call("example.com", "A")

    @pytest.mark.parametrize(
        "payload",
        [
            {},
            {"record_type": "A"},
            {"domain": None, "record_type": "A"},
            {"domain": "", "record_type": "A"},
            {"domain": "   ", "record_type": "A"},
            {"domain": "invalid", "record_type": "A"},
        ],
    )
    def test_missing_or_invalid_domain_returns_400(self, client, payload):
        with patch("backend.dns_lookup.dns.resolver.Resolver") as resolver_cls:
            response = client.post("/api/lookup", json=payload)

        resolver_cls.assert_not_called()
        assert response.status_code == 400
        data = response.get_json()
        assert data["status"] == "error"
        assert isinstance(data["message"], str) and len(data["message"]) > 0

    def test_invalid_record_type_or_resolver_returns_400(self, client):
        res_bad_type = client.post("/api/lookup", json={"domain": "example.com", "record_type": "PTR"})
        assert res_bad_type.status_code == 400
        assert res_bad_type.get_json()["status"] == "error"

        res_bad_ip = client.post("/api/lookup", json={"domain": "example.com", "resolver": "not-an-ip"})
        assert res_bad_ip.status_code == 400
        assert res_bad_ip.get_json()["status"] == "error"

    def test_invalid_json_returns_400(self, client):
        res_malformed = client.post(
            "/api/lookup",
            data="{not-valid-json",
            content_type="application/json",
        )
        assert res_malformed.status_code == 400
        assert res_malformed.get_json()["status"] == "error"

        res_non_object = client.post("/api/lookup", json=["example.com"])
        assert res_non_object.status_code == 400
        assert res_non_object.get_json()["status"] == "error"

        res_empty = client.post("/api/lookup", data="", content_type="application/json")
        assert res_empty.status_code == 400
        assert res_empty.get_json()["status"] == "error"

    @pytest.mark.parametrize(
        ("exc", "expected_code", "expected_status"),
        [
            (dns.resolver.NXDOMAIN(), "NXDOMAIN", 404),
            (dns.resolver.NoAnswer(), "NO_ANSWER", 422),
            (dns.resolver.LifetimeTimeout(timeout=5.0, errors=[]), "TIMEOUT", 504),
            (dns.resolver.NoNameservers(), "NO_NAMESERVERS", 502),
            (dns.exception.DNSException("Upstream failure"), "DNS_ERROR", 502),
        ],
    )
    def test_dns_error_returns_appropriate_status_and_analysis(
        self, client, exc, expected_code, expected_status
    ):
        mock_resolver = MagicMock()
        mock_resolver.nameservers = ["8.8.8.8"]
        mock_resolver.resolve.side_effect = exc

        with patch("backend.dns_lookup.dns.resolver.Resolver", return_value=mock_resolver):
            response = client.post(
                "/api/lookup",
                json={"domain": "missing.example", "record_type": "A", "resolver": "8.8.8.8"},
            )

        assert response.status_code == expected_status
        data = response.get_json()
        assert data["status"] == "error"
        assert isinstance(data["message"], str) and len(data["message"]) > 0
        assert data["error"]["code"] == expected_code
        assert data["records"] == []
        assert data["analysis"]["status"] == "error"
        assert data["analysis"]["error_code"] == expected_code
        assert len(data["analysis"]["notes"]) >= 1
        assert isinstance(data["history_id"], int) and data["history_id"] == 1

        saved_entry = get_history_by_id(client.application.config["DATABASE_PATH"], data["history_id"])
        assert saved_entry is not None
        assert saved_entry["domain"] == "missing.example"
        assert saved_entry["record_type"] == "A"
        assert saved_entry["resolver"] == "8.8.8.8"
        assert saved_entry["status"] == "error"
        assert saved_entry["record_count"] == 0
        assert saved_entry["records"] == []
        assert saved_entry["analysis"] == data["analysis"]
        assert saved_entry["error"] == data["error"]

    def test_lookup_persists_entry_accessible_via_history_api(self, client):
        mock_resolver = MagicMock()
        mock_resolver.nameservers = ["1.1.1.1"]
        mock_resolver.resolve.return_value = _make_mock_answer(
            "A", ["192.0.2.55"], ttl=600, nameserver="1.1.1.1"
        )

        with patch("backend.dns_lookup.dns.resolver.Resolver", return_value=mock_resolver):
            lookup_res = client.post(
                "/api/lookup",
                json={"domain": "example.org", "record_type": "A", "resolver": "1.1.1.1"},
            )

        assert lookup_res.status_code == 200
        lookup_data = lookup_res.get_json()
        history_id = lookup_data["history_id"]
        mock_resolver.resolve.assert_called_once_with("example.org", "A")

        list_res = client.get("/api/history")
        assert list_res.status_code == 200
        list_data = list_res.get_json()
        assert list_data["count"] == 1
        assert list_data["items"][0]["id"] == history_id
        assert list_data["items"][0]["domain"] == "example.org"

        detail_res = client.get(f"/api/history/{history_id}")
        assert detail_res.status_code == 200
        item = detail_res.get_json()["item"]
        assert item["id"] == history_id
        assert item["records"] == lookup_data["records"]
        assert item["analysis"] == lookup_data["analysis"]
        assert item["error"] is None

    @pytest.mark.parametrize("dns_fails", [False, True])
    def test_lookup_handles_database_persistence_failure_safely(self, client, dns_fails):
        mock_resolver = MagicMock()
        mock_resolver.nameservers = ["8.8.8.8"]
        if dns_fails:
            mock_resolver.resolve.side_effect = dns.resolver.NXDOMAIN()
        else:
            mock_resolver.resolve.return_value = _make_mock_answer(
                "A", ["192.0.2.1"], ttl=300, nameserver="8.8.8.8"
            )

        db_exc = sqlite3.OperationalError("disk I/O error at C:\\secret\\dns_history.db")
        with (
            patch("backend.dns_lookup.dns.resolver.Resolver", return_value=mock_resolver),
            patch("backend.routes.lookup_routes.save_lookup", side_effect=db_exc) as mock_save,
        ):
            response = client.post(
                "/api/lookup",
                json={"domain": "example.com", "record_type": "A", "resolver": "8.8.8.8"},
            )

        mock_resolver.resolve.assert_called_once_with("example.com", "A")
        mock_save.assert_called_once()
        assert response.status_code == 500
        data = response.get_json()
        assert data == {
            "status": "error",
            "message": "Failed to save DNS lookup history.",
        }
        assert "history_id" not in data
        assert "disk I/O" not in data["message"]
        assert "secret" not in data["message"]


class TestCompareEndpoint:
    """Tests for POST /api/compare."""

    def test_successful_comparison_with_default_resolvers(self, client):
        expected_result = {
            "status": "success",
            "query": {
                "domain": "example.com",
                "record_type": "MX",
                "resolvers": ["1.1.1.1", "8.8.8.8", "9.9.9.9"],
                "timeout": 5.0,
            },
            "results": [
                {
                    "name": "Cloudflare",
                    "resolver": "1.1.1.1",
                    "status": "success",
                    "response_time_ms": 12.1,
                    "ttl": 3600,
                    "record_count": 1,
                    "records": [{"type": "MX", "value": "10 mail.example.com", "ttl": 3600}],
                    "error": None,
                },
                {
                    "name": "Google",
                    "resolver": "8.8.8.8",
                    "status": "success",
                    "response_time_ms": 20.5,
                    "ttl": 3600,
                    "record_count": 1,
                    "records": [{"type": "MX", "value": "10 mail.example.com", "ttl": 3600}],
                    "error": None,
                },
                {
                    "name": "Quad9",
                    "resolver": "9.9.9.9",
                    "status": "success",
                    "response_time_ms": 17.8,
                    "ttl": 3600,
                    "record_count": 1,
                    "records": [{"type": "MX", "value": "10 mail.example.com", "ttl": 3600}],
                    "error": None,
                },
            ],
            "summary": {
                "total_resolvers": 3,
                "successful_resolvers": 3,
                "failed_resolvers": 0,
                "consistent_answers": True,
                "fastest_resolver": "1.1.1.1",
            },
        }

        with patch("backend.routes.analysis_routes.compare_resolvers", return_value=expected_result) as mock_compare:
            response = client.post("/api/compare", json={"domain": "example.com", "record_type": "MX"})

        mock_compare.assert_called_once_with(
            domain="example.com",
            record_type="MX",
            resolvers=None,
            timeout=5.0,
        )
        assert response.status_code == 200
        assert response.get_json() == expected_result

    def test_custom_resolver_list_and_timeout(self, client):
        expected_result = {
            "status": "success",
            "query": {
                "domain": "example.com",
                "record_type": "AAAA",
                "resolvers": ["1.1.1.1", "8.8.4.4"],
                "timeout": 2.5,
            },
            "results": [
                {
                    "name": "Cloudflare",
                    "resolver": "1.1.1.1",
                    "status": "success",
                    "response_time_ms": 10.0,
                    "ttl": 300,
                    "record_count": 1,
                    "records": [{"type": "AAAA", "value": "2001:db8::1", "ttl": 300}],
                    "error": None,
                },
                {
                    "name": "Custom (8.8.4.4)",
                    "resolver": "8.8.4.4",
                    "status": "success",
                    "response_time_ms": 15.0,
                    "ttl": 300,
                    "record_count": 1,
                    "records": [{"type": "AAAA", "value": "2001:db8::1", "ttl": 300}],
                    "error": None,
                },
            ],
            "summary": {
                "total_resolvers": 2,
                "successful_resolvers": 2,
                "failed_resolvers": 0,
                "consistent_answers": True,
                "fastest_resolver": "1.1.1.1",
            },
        }

        with patch("backend.routes.analysis_routes.compare_resolvers", return_value=expected_result) as mock_compare:
            response = client.post(
                "/api/compare",
                json={
                    "domain": "example.com",
                    "record_type": "AAAA",
                    "resolvers": ["1.1.1.1", "8.8.4.4"],
                    "timeout": 2.5,
                },
            )

        mock_compare.assert_called_once_with(
            domain="example.com",
            record_type="AAAA",
            resolvers=["1.1.1.1", "8.8.4.4"],
            timeout=2.5,
        )
        assert response.status_code == 200
        assert response.get_json() == expected_result

    def test_missing_or_null_record_type_defaults_to_a_and_uses_app_timeout(self, tmp_path):
        app = create_app(
            {
                "TESTING": True,
                "DNS_TIMEOUT": 3.5,
                "DATABASE_PATH": str(tmp_path / "test_compare.db"),
            }
        )
        custom_client = app.test_client()
        expected_result = {
            "status": "success",
            "query": {"domain": "example.com", "record_type": "A", "resolvers": ["1.1.1.1"], "timeout": 3.5},
            "results": [],
            "summary": {
                "total_resolvers": 0,
                "successful_resolvers": 0,
                "failed_resolvers": 0,
                "consistent_answers": False,
                "fastest_resolver": None,
            },
        }

        with patch("backend.routes.analysis_routes.compare_resolvers", return_value=expected_result) as mock_compare:
            res_omitted = custom_client.post("/api/compare", json={"domain": "example.com"})
            res_null_type = custom_client.post("/api/compare", json={"domain": "example.com", "record_type": None})
            res_null_timeout = custom_client.post("/api/compare", json={"domain": "example.com", "timeout": None})

        assert res_omitted.status_code == 200
        assert res_null_type.status_code == 200
        assert res_null_timeout.status_code == 200
        assert mock_compare.call_count == 3
        mock_compare.assert_called_with(
            domain="example.com",
            record_type="A",
            resolvers=None,
            timeout=3.5,
        )

    def test_invalid_json_and_non_object_bodies_return_400(self, client):
        with patch("backend.routes.analysis_routes.compare_resolvers") as mock_compare:
            res_malformed = client.post("/api/compare", data="{invalid-json", content_type="application/json")
            res_list = client.post("/api/compare", json=["example.com"])
            res_string = client.post("/api/compare", json="example.com")
            res_empty = client.post("/api/compare", data="", content_type="application/json")

        mock_compare.assert_not_called()
        for res in (res_malformed, res_list, res_string, res_empty):
            assert res.status_code == 400
            data = res.get_json()
            assert data["status"] == "error"
            assert isinstance(data["message"], str) and len(data["message"]) > 0

    @pytest.mark.parametrize("payload", [{}, {"record_type": "A"}, {"domain": None}])
    def test_missing_domain_returns_400_without_calling_compare_resolvers(self, client, payload):
        with patch("backend.routes.analysis_routes.compare_resolvers") as mock_compare:
            response = client.post("/api/compare", json=payload)

        mock_compare.assert_not_called()
        assert response.status_code == 400
        data = response.get_json()
        assert data["status"] == "error"
        assert "domain" in data["message"].lower()

    @pytest.mark.parametrize(
        ("payload", "error_msg"),
        [
            ({"domain": "invalid"}, "Invalid domain name: 'invalid'."),
            ({"domain": ""}, "Domain name must not be empty."),
            ({"domain": "example.com", "record_type": "PTR"}, "Unsupported record type: 'PTR'."),
            ({"domain": "example.com", "resolvers": []}, "Resolvers must be a non-empty list."),
            ({"domain": "example.com", "resolvers": ["bad-ip"]}, "Invalid resolver IP address: 'bad-ip'."),
            ({"domain": "example.com", "timeout": -1}, "Timeout must be greater than zero."),
        ],
    )
    def test_invalid_inputs_raising_value_error_return_400(self, client, payload, error_msg):
        with patch("backend.routes.analysis_routes.compare_resolvers", side_effect=ValueError(error_msg)) as mock_compare:
            response = client.post("/api/compare", json=payload)

        mock_compare.assert_called_once()
        assert response.status_code == 400
        assert response.get_json() == {
            "status": "error",
            "message": error_msg,
        }

    def test_partial_resolver_failure_returns_200_with_all_results(self, client):
        partial_result = {
            "status": "success",
            "query": {
                "domain": "example.com",
                "record_type": "A",
                "resolvers": ["1.1.1.1", "8.8.8.8", "9.9.9.9"],
                "timeout": 5.0,
            },
            "results": [
                {
                    "name": "Cloudflare",
                    "resolver": "1.1.1.1",
                    "status": "error",
                    "response_time_ms": 5000.0,
                    "ttl": None,
                    "record_count": 0,
                    "records": [],
                    "error": {"code": "TIMEOUT", "message": "Timed out."},
                },
                {
                    "name": "Google",
                    "resolver": "8.8.8.8",
                    "status": "success",
                    "response_time_ms": 21.0,
                    "ttl": 300,
                    "record_count": 1,
                    "records": [{"type": "A", "value": "192.0.2.1", "ttl": 300}],
                    "error": None,
                },
                {
                    "name": "Quad9",
                    "resolver": "9.9.9.9",
                    "status": "success",
                    "response_time_ms": 14.0,
                    "ttl": 300,
                    "record_count": 1,
                    "records": [{"type": "A", "value": "192.0.2.1", "ttl": 300}],
                    "error": None,
                },
            ],
            "summary": {
                "total_resolvers": 3,
                "successful_resolvers": 2,
                "failed_resolvers": 1,
                "consistent_answers": False,
                "fastest_resolver": "9.9.9.9",
            },
        }

        with patch("backend.routes.analysis_routes.compare_resolvers", return_value=partial_result) as mock_compare:
            response = client.post("/api/compare", json={"domain": "example.com"})

        mock_compare.assert_called_once()
        assert response.status_code == 200
        assert response.get_json() == partial_result

    def test_all_resolvers_failing_returns_200_with_error_status_payload(self, client):
        all_failed_result = {
            "status": "error",
            "query": {
                "domain": "missing.example",
                "record_type": "A",
                "resolvers": ["1.1.1.1", "8.8.8.8", "9.9.9.9"],
                "timeout": 5.0,
            },
            "results": [
                {
                    "name": "Cloudflare",
                    "resolver": "1.1.1.1",
                    "status": "error",
                    "response_time_ms": 11.0,
                    "ttl": None,
                    "record_count": 0,
                    "records": [],
                    "error": {"code": "NXDOMAIN", "message": "Domain does not exist."},
                },
                {
                    "name": "Google",
                    "resolver": "8.8.8.8",
                    "status": "error",
                    "response_time_ms": 12.0,
                    "ttl": None,
                    "record_count": 0,
                    "records": [],
                    "error": {"code": "NXDOMAIN", "message": "Domain does not exist."},
                },
                {
                    "name": "Quad9",
                    "resolver": "9.9.9.9",
                    "status": "error",
                    "response_time_ms": 13.0,
                    "ttl": None,
                    "record_count": 0,
                    "records": [],
                    "error": {"code": "NXDOMAIN", "message": "Domain does not exist."},
                },
            ],
            "summary": {
                "total_resolvers": 3,
                "successful_resolvers": 0,
                "failed_resolvers": 3,
                "consistent_answers": False,
                "fastest_resolver": None,
            },
        }

        with patch("backend.routes.analysis_routes.compare_resolvers", return_value=all_failed_result) as mock_compare:
            response = client.post("/api/compare", json={"domain": "missing.example"})

        mock_compare.assert_called_once()
        assert response.status_code == 200
        data = response.get_json()
        assert data == all_failed_result
        assert data["status"] == "error"


class TestAppDatabaseInitialization:
    """Tests for SQLite initialization behavior in create_app() and backend.app."""

    def test_create_app_initializes_lookup_history_at_explicit_database_path(self, tmp_path):
        db_file = tmp_path / "explicit_app.db"
        assert not db_file.exists()

        app = create_app({"TESTING": True, "DATABASE_PATH": str(db_file)})

        assert app.config["DATABASE_PATH"] == str(db_file)
        assert db_file.is_file()
        with closing(get_connection(db_file)) as conn:
            table = conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'lookup_history'"
            ).fetchone()
        assert table is not None

    def test_importing_backend_app_does_not_create_default_database(self, tmp_path, monkeypatch):
        monkeypatch.chdir(tmp_path)
        monkeypatch.delenv("DATABASE_PATH", raising=False)

        importlib.reload(app_module)

        assert not (tmp_path / "dns_history.db").exists()
        assert list(tmp_path.iterdir()) == []

    def test_testing_app_without_database_path_does_not_create_default_database(
        self, tmp_path, monkeypatch
    ):
        monkeypatch.chdir(tmp_path)
        monkeypatch.delenv("DATABASE_PATH", raising=False)

        app = create_app({"TESTING": True})

        assert app.config["DATABASE_PATH"] == "dns_history.db"
        assert not (tmp_path / "dns_history.db").exists()
        assert list(tmp_path.iterdir()) == []


class TestHistoryEndpoints:
    """Tests for GET /api/history and GET /api/history/<id>."""

    @staticmethod
    def _save_entry(
        db_path: str,
        *,
        domain: str = "example.com",
        record_type: str = "A",
        resolver: str | None = "8.8.8.8",
        status: str = "success",
        response_time_ms: float | None = 24.5,
        records: list[dict] | None = None,
        analysis: dict | None = None,
        error: dict | None = None,
        created_at: str = "2026-12-11T10:00:00Z",
    ) -> int:
        return save_lookup(
            db_path,
            {
                "domain": domain,
                "record_type": record_type,
                "resolver": resolver,
                "status": status,
                "response_time_ms": response_time_ms,
                "records": records if records is not None else [{"type": record_type, "value": "192.0.2.1", "ttl": 3600}],
                "analysis": analysis if analysis is not None else {"record_count": 1, "min_ttl": 3600, "max_ttl": 3600, "ttl_category": "standard", "notes": []},
                "error": error,
                "created_at": created_at,
            },
        )

    def test_get_history_empty_returns_empty_list(self, client):
        response = client.get("/api/history")

        assert response.status_code == 200
        assert response.get_json() == {
            "status": "success",
            "count": 0,
            "items": [],
        }

    def test_get_history_returns_multiple_entries_newest_first(self, client):
        db_path = client.application.config["DATABASE_PATH"]
        id1 = self._save_entry(db_path, domain="older.example", created_at="2026-12-11T09:00:00Z")
        id2 = self._save_entry(db_path, domain="middle.example", record_type="MX", created_at="2026-12-11T10:00:00Z")
        id3 = self._save_entry(db_path, domain="newest.example", resolver="1.1.1.1", created_at="2026-12-11T11:00:00Z")

        response = client.get("/api/history")

        assert response.status_code == 200
        data = response.get_json()
        assert data["status"] == "success"
        assert data["count"] == 3
        assert [item["id"] for item in data["items"]] == [id3, id2, id1]
        expected_keys = {"id", "domain", "record_type", "resolver", "response_time_ms", "created_at"}
        for item in data["items"]:
            assert set(item.keys()) == expected_keys

    def test_get_history_respects_default_limit_of_50(self, client):
        db_path = client.application.config["DATABASE_PATH"]
        for i in range(55):
            self._save_entry(
                db_path,
                domain=f"site{i}.example",
                created_at=f"2026-12-11T10:{i:02d}:00Z",
            )

        response = client.get("/api/history")

        assert response.status_code == 200
        data = response.get_json()
        assert data["status"] == "success"
        assert data["count"] == 50
        assert len(data["items"]) == 50
        assert data["items"][0]["domain"] == "site54.example"
        assert data["items"][-1]["domain"] == "site5.example"

    def test_get_history_custom_limit_and_domain_filtering(self, client):
        db_path = client.application.config["DATABASE_PATH"]
        self._save_entry(db_path, domain="alpha.example", created_at="2026-12-11T08:00:00Z")
        self._save_entry(db_path, domain="beta.example", created_at="2026-12-11T09:00:00Z")
        alpha_latest_id = self._save_entry(db_path, domain="alpha.example", created_at="2026-12-11T10:00:00Z")
        self._save_entry(db_path, domain="gamma.example", created_at="2026-12-11T11:00:00Z")

        res_limited = client.get("/api/history?limit=2")
        assert res_limited.status_code == 200
        assert res_limited.get_json()["count"] == 2
        assert [item["domain"] for item in res_limited.get_json()["items"]] == ["gamma.example", "alpha.example"]

        res_filtered = client.get("/api/history?domain=alpha.example")
        assert res_filtered.status_code == 200
        filtered_data = res_filtered.get_json()
        assert filtered_data["count"] == 2
        assert all(item["domain"] == "alpha.example" for item in filtered_data["items"])

        res_combined = client.get("/api/history?domain=alpha.example&limit=1")
        assert res_combined.status_code == 200
        combined_data = res_combined.get_json()
        assert combined_data["count"] == 1
        assert combined_data["items"][0]["id"] == alpha_latest_id

        res_no_match = client.get("/api/history?domain=unknown.example")
        assert res_no_match.status_code == 200
        assert res_no_match.get_json() == {"status": "success", "count": 0, "items": []}

    @pytest.mark.parametrize("bad_limit", ["0", "-1", "abc", "1.5", "true", ""])
    def test_get_history_invalid_limit_returns_400(self, client, bad_limit):
        response = client.get(f"/api/history?limit={bad_limit}")

        assert response.status_code == 400
        data = response.get_json()
        assert data["status"] == "error"
        assert isinstance(data["message"], str) and len(data["message"]) > 0

    @pytest.mark.parametrize("bad_domain", ["", "   "])
    def test_get_history_empty_domain_param_returns_400(self, client, bad_domain):
        response = client.get("/api/history", query_string={"domain": bad_domain})

        assert response.status_code == 400
        data = response.get_json()
        assert data["status"] == "error"
        assert isinstance(data["message"], str) and len(data["message"]) > 0

    def test_get_history_by_id_returns_existing_success_and_error_entries(self, client):
        db_path = client.application.config["DATABASE_PATH"]
        success_id = self._save_entry(
            db_path,
            domain="example.com",
            record_type="A",
            resolver="8.8.8.8",
            status="success",
            response_time_ms=24.5,
            records=[{"type": "A", "value": "192.0.2.1", "ttl": 3600}],
            analysis={"record_count": 1, "min_ttl": 3600, "max_ttl": 3600, "ttl_category": "standard", "notes": []},
            error=None,
            created_at="2026-12-11T10:00:00Z",
        )
        error_id = self._save_entry(
            db_path,
            domain="missing.example",
            record_type="AAAA",
            resolver="1.1.1.1",
            status="error",
            response_time_ms=15.0,
            records=[],
            analysis={"record_count": 0, "min_ttl": None, "max_ttl": None, "ttl_category": "unavailable", "notes": []},
            error={"code": "NXDOMAIN", "message": "Domain does not exist."},
            created_at="2026-12-11T10:05:00Z",
        )

        res_success = client.get(f"/api/history/{success_id}")
        assert res_success.status_code == 200
        assert res_success.get_json() == {
            "status": "success",
            "item": {
                "id": success_id,
                "domain": "example.com",
                "record_type": "A",
                "resolver": "8.8.8.8",
                "status": "success",
                "response_time_ms": 24.5,
                "record_count": 1,
                "records": [{"type": "A", "value": "192.0.2.1", "ttl": 3600}],
                "analysis": {"record_count": 1, "min_ttl": 3600, "max_ttl": 3600, "ttl_category": "standard", "notes": []},
                "error": None,
                "created_at": "2026-12-11T10:00:00Z",
            },
        }

        res_error = client.get(f"/api/history/{error_id}")
        assert res_error.status_code == 200
        assert res_error.get_json()["item"]["error"] == {
            "code": "NXDOMAIN",
            "message": "Domain does not exist.",
        }

    def test_get_history_by_id_missing_entry_returns_404(self, client):
        response = client.get("/api/history/999")

        assert response.status_code == 404
        data = response.get_json()
        assert data["status"] == "error"
        assert "999" in data["message"]

    def test_get_history_by_id_zero_returns_400_and_non_integer_returns_404(self, client):
        res_zero = client.get("/api/history/0")
        assert res_zero.status_code == 400
        assert res_zero.get_json()["status"] == "error"

        res_negative = client.get("/api/history/-1")
        assert res_negative.status_code == 404

        res_text = client.get("/api/history/not-an-id")
        assert res_text.status_code == 404
