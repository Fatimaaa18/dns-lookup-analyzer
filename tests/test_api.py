"""API endpoint tests for the Flask backend."""

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import dns.exception
import dns.rdataclass
import dns.rdatatype
import dns.rdata
import dns.resolver
import pytest

from backend.app import create_app


@pytest.fixture
def client():
    """Create a Flask test client."""
    app = create_app({"TESTING": True})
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
