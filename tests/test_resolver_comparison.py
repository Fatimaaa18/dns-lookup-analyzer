"""Unit tests for backend.resolver_comparison."""

import json
import time
from unittest.mock import call, patch

import pytest

from backend.resolver_comparison import DEFAULT_RESOLVERS, compare_resolvers


def _make_lookup_success(
    domain: str,
    record_type: str,
    resolver_ip: str,
    values: list[str],
    ttl: int = 3600,
    response_time_ms: float = 15.0,
) -> dict:
    """Build a structured success result matching perform_dns_lookup."""
    return {
        "status": "success",
        "query": {
            "domain": domain,
            "record_type": record_type,
            "resolver": resolver_ip,
            "resolver_source": "custom",
            "nameservers": [resolver_ip],
            "timeout": 5.0,
        },
        "response_time_ms": response_time_ms,
        "ttl": ttl,
        "record_count": len(values),
        "records": [{"type": record_type, "value": v, "ttl": ttl} for v in values],
        "error": None,
    }


def _make_lookup_error(
    domain: str,
    record_type: str,
    resolver_ip: str,
    code: str = "TIMEOUT",
    message: str = "Query timed out.",
    response_time_ms: float = 5000.0,
) -> dict:
    """Build a structured error result matching perform_dns_lookup."""
    return {
        "status": "error",
        "query": {
            "domain": domain,
            "record_type": record_type,
            "resolver": resolver_ip,
            "resolver_source": "custom",
            "nameservers": [resolver_ip],
            "timeout": 5.0,
        },
        "response_time_ms": response_time_ms,
        "ttl": None,
        "record_count": 0,
        "records": [],
        "error": {"code": code, "message": message},
    }


class TestComparisonValidation:
    """Verify input validation runs before any DNS lookups are made."""

    @pytest.mark.parametrize(
        "bad_resolvers",
        [
            [],
            "8.8.8.8",
            ("1.1.1.1", "8.8.8.8"),
            123,
            [""],
            ["   "],
            ["not-an-ip"],
            ["8.8.8.8", "999.999.999.999"],
            [123],
            [None],
        ],
    )
    def test_invalid_or_empty_resolver_list_raises_value_error(self, bad_resolvers):
        with patch("backend.resolver_comparison.perform_dns_lookup") as mock_lookup:
            with pytest.raises(ValueError):
                compare_resolvers("example.com", resolvers=bad_resolvers)

        mock_lookup.assert_not_called()

    @pytest.mark.parametrize("bad_domain", ["", "   ", "invalid", "http://example.com", None])
    def test_invalid_domain_raises_value_error_without_querying(self, bad_domain):
        with patch("backend.resolver_comparison.perform_dns_lookup") as mock_lookup:
            with pytest.raises(ValueError):
                compare_resolvers(bad_domain)

        mock_lookup.assert_not_called()

    @pytest.mark.parametrize("bad_type", ["", "PTR", "INVALID", None])
    def test_invalid_record_type_raises_value_error_without_querying(self, bad_type):
        with patch("backend.resolver_comparison.perform_dns_lookup") as mock_lookup:
            with pytest.raises(ValueError):
                compare_resolvers("example.com", record_type=bad_type)

        mock_lookup.assert_not_called()

    @pytest.mark.parametrize("bad_timeout", [0, -1, True, "5", float("inf"), float("nan")])
    def test_invalid_timeout_raises_value_error_without_querying(self, bad_timeout):
        with patch("backend.resolver_comparison.perform_dns_lookup") as mock_lookup:
            with pytest.raises(ValueError):
                compare_resolvers("example.com", timeout=bad_timeout)

        mock_lookup.assert_not_called()


class TestResolverComparisonExecution:
    """Verify default/custom resolver comparisons, error isolation, ordering, and summaries."""

    def test_default_three_resolver_comparison_success(self):
        timings = {"1.1.1.1": 12.4, "8.8.8.8": 24.8, "9.9.9.9": 19.1}

        def fake_lookup(domain, record_type="A", resolver_ip=None, timeout=5.0):
            # Return identical values in different order for one resolver to verify order-insensitive consistency
            values = ["192.0.2.2", "192.0.2.1"] if resolver_ip == "8.8.8.8" else ["192.0.2.1", "192.0.2.2"]
            return _make_lookup_success(
                domain,
                record_type,
                resolver_ip,
                values,
                ttl=3600,
                response_time_ms=timings[resolver_ip],
            )

        with patch("backend.resolver_comparison.perform_dns_lookup", side_effect=fake_lookup) as mock_lookup:
            result = compare_resolvers("  EXAMPLE.COM. ", record_type="a", timeout=4)

        assert mock_lookup.call_count == 3
        mock_lookup.assert_has_calls(
            [
                call("example.com", record_type="A", resolver_ip="1.1.1.1", timeout=4.0),
                call("example.com", record_type="A", resolver_ip="8.8.8.8", timeout=4.0),
                call("example.com", record_type="A", resolver_ip="9.9.9.9", timeout=4.0),
            ],
            any_order=True,
        )

        assert result["status"] == "success"
        assert result["query"] == {
            "domain": "example.com",
            "record_type": "A",
            "resolvers": ["1.1.1.1", "8.8.8.8", "9.9.9.9"],
            "timeout": 4.0,
        }
        assert [item["resolver"] for item in result["results"]] == ["1.1.1.1", "8.8.8.8", "9.9.9.9"]
        assert [item["name"] for item in result["results"]] == ["Cloudflare", "Google", "Quad9"]
        assert result["results"][0]["ttl"] == 3600
        assert result["results"][0]["record_count"] == 2
        assert result["results"][0]["error"] is None
        assert result["summary"] == {
            "total_resolvers": 3,
            "successful_resolvers": 3,
            "failed_resolvers": 0,
            "consistent_answers": True,
            "fastest_resolver": "1.1.1.1",
        }
        json.dumps(result)

    def test_custom_resolver_list_including_ipv6_and_inconsistent_answers(self):
        custom = ["8.8.4.4", "2001:4860:4860::8888", "8.8.8.8"]

        def fake_lookup(domain, record_type="A", resolver_ip=None, timeout=5.0):
            ip_map = {
                "8.8.4.4": (["192.0.2.10"], 30.0),
                "2001:4860:4860::8888": (["192.0.2.20"], 18.5),
                "8.8.8.8": (["192.0.2.10"], 25.0),
            }
            values, latency = ip_map[resolver_ip]
            return _make_lookup_success(domain, record_type, resolver_ip, values, ttl=300, response_time_ms=latency)

        with patch("backend.resolver_comparison.perform_dns_lookup", side_effect=fake_lookup) as mock_lookup:
            result = compare_resolvers("example.com", record_type="A", resolvers=custom)

        assert mock_lookup.call_count == 3
        assert [item["resolver"] for item in result["results"]] == custom
        assert [item["name"] for item in result["results"]] == [
            "Custom (8.8.4.4)",
            "Custom (2001:4860:4860::8888)",
            "Google",
        ]
        assert result["summary"]["consistent_answers"] is False
        assert result["summary"]["fastest_resolver"] == "2001:4860:4860::8888"

    def test_one_resolver_failing_while_others_succeed(self):
        def fake_lookup(domain, record_type="A", resolver_ip=None, timeout=5.0):
            if resolver_ip == "1.1.1.1":
                return _make_lookup_error(domain, record_type, resolver_ip, code="TIMEOUT", response_time_ms=5.0)
            if resolver_ip == "8.8.8.8":
                return _make_lookup_success(domain, record_type, resolver_ip, ["192.0.2.1"], response_time_ms=22.0)
            return _make_lookup_success(domain, record_type, resolver_ip, ["192.0.2.1"], response_time_ms=14.0)

        with patch("backend.resolver_comparison.perform_dns_lookup", side_effect=fake_lookup) as mock_lookup:
            result = compare_resolvers("example.com")

        assert mock_lookup.call_count == 3
        assert result["status"] == "success"
        assert result["results"][0]["status"] == "error"
        assert result["results"][0]["error"]["code"] == "TIMEOUT"
        assert result["results"][1]["status"] == "success"
        assert result["results"][2]["status"] == "success"
        assert result["summary"] == {
            "total_resolvers": 3,
            "successful_resolvers": 2,
            "failed_resolvers": 1,
            "consistent_answers": False,
            "fastest_resolver": "9.9.9.9",
        }

    def test_unexpected_exception_in_one_resolver_does_not_abort_others(self):
        def fake_lookup(domain, record_type="A", resolver_ip=None, timeout=5.0):
            if resolver_ip == "8.8.8.8":
                raise RuntimeError("Socket error")
            return _make_lookup_success(domain, record_type, resolver_ip, ["192.0.2.1"], response_time_ms=15.0)

        with patch("backend.resolver_comparison.perform_dns_lookup", side_effect=fake_lookup):
            result = compare_resolvers("example.com")

        assert result["status"] == "success"
        assert result["results"][1]["status"] == "error"
        assert result["results"][1]["error"]["code"] == "DNS_ERROR"
        assert "Socket error" in result["results"][1]["error"]["message"]
        assert result["summary"]["successful_resolvers"] == 2
        assert result["summary"]["failed_resolvers"] == 1

    def test_all_resolvers_failing_returns_error_status_and_no_fastest(self):
        def fake_lookup(domain, record_type="A", resolver_ip=None, timeout=5.0):
            return _make_lookup_error(
                domain,
                record_type,
                resolver_ip,
                code="NXDOMAIN",
                message=f"Domain '{domain}' does not exist (NXDOMAIN).",
                response_time_ms=11.0,
            )

        with patch("backend.resolver_comparison.perform_dns_lookup", side_effect=fake_lookup) as mock_lookup:
            result = compare_resolvers("missing.example")

        assert mock_lookup.call_count == 3
        assert result["status"] == "error"
        assert all(item["status"] == "error" for item in result["results"])
        assert result["summary"] == {
            "total_resolvers": 3,
            "successful_resolvers": 0,
            "failed_resolvers": 3,
            "consistent_answers": False,
            "fastest_resolver": None,
        }
        json.dumps(result)

    def test_preserves_resolver_order_even_when_earlier_resolver_is_slower(self):
        custom_order = ["9.9.9.9", "8.8.8.8", "1.1.1.1"]

        def fake_lookup(domain, record_type="A", resolver_ip=None, timeout=5.0):
            if resolver_ip == "9.9.9.9":
                time.sleep(0.05)
            elif resolver_ip == "8.8.8.8":
                time.sleep(0.02)
            return _make_lookup_success(domain, record_type, resolver_ip, ["192.0.2.1"], response_time_ms=10.0)

        with patch("backend.resolver_comparison.perform_dns_lookup", side_effect=fake_lookup):
            result = compare_resolvers("example.com", resolvers=custom_order)

        assert [item["resolver"] for item in result["results"]] == custom_order
        assert [item["name"] for item in result["results"]] == ["Quad9", "Google", "Cloudflare"]

    def test_default_resolvers_constant_contains_expected_providers(self):
        assert DEFAULT_RESOLVERS == (
            {"name": "Cloudflare", "ip": "1.1.1.1"},
            {"name": "Google", "ip": "8.8.8.8"},
            {"name": "Quad9", "ip": "9.9.9.9"},
        )
