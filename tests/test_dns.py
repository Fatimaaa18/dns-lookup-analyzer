"""Unit tests for backend.dns_lookup."""

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import dns.exception
import dns.rdataclass
import dns.rdatatype
import dns.rdata
import dns.resolver
import pytest

from backend.dns_lookup import SUPPORTED_RECORD_TYPES, perform_dns_lookup


def _make_mock_answer(record_type: str, rdata_texts: list[str], ttl: int = 300, nameserver: str = "8.8.8.8"):
    """Build a mock dnspython Answer object containing real dnspython rdata records."""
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


class TestInputValidation:
    """Validate domain, record_type, resolver_ip, and timeout arguments."""

    @pytest.mark.parametrize(
        "bad_domain",
        [
            "",
            "   ",
            None,
            123,
            "invalid",
            "http://example.com",
            "example.com/path",
            "bad domain.com",
            "example..com",
            "example.com..",
            "-bad.com",
            "bad-.com",
            "a" * 64 + ".com",
            ".".join(["a" * 50] * 6),
        ],
    )
    def test_invalid_domain_raises_value_error(self, bad_domain):
        with pytest.raises(ValueError):
            perform_dns_lookup(bad_domain)

    @pytest.mark.parametrize("bad_type", ["", "   ", "PTR", "SRV", "INVALID", 123, None])
    def test_invalid_record_type_raises_value_error(self, bad_type):
        with pytest.raises(ValueError):
            perform_dns_lookup("example.com", record_type=bad_type)

    @pytest.mark.parametrize("bad_timeout", [0, -1, -0.5, True, False, "5", None, float("inf"), float("nan")])
    def test_invalid_timeout_raises_value_error(self, bad_timeout):
        with pytest.raises(ValueError):
            perform_dns_lookup("example.com", timeout=bad_timeout)

    @pytest.mark.parametrize("bad_ip", ["not-an-ip", "999.999.999.999", "8.8.8.8:53", 123])
    def test_invalid_resolver_ip_raises_value_error(self, bad_ip):
        with pytest.raises(ValueError):
            perform_dns_lookup("example.com", resolver_ip=bad_ip)


class TestSuccessfulLookups:
    """Verify record parsing, normalization, timing, and resolver metadata."""

    @pytest.mark.parametrize(
        ("record_type", "rdata_texts", "expected_values"),
        [
            ("A", ["93.184.216.34"], ["93.184.216.34"]),
            ("AAAA", ["2606:2800:220:1:248:1893:25c8:1946"], ["2606:2800:220:1:248:1893:25c8:1946"]),
            ("MX", ["10 mail.example.com.", "20 backup.example.com."], ["10 mail.example.com", "20 backup.example.com"]),
            ("NS", ["ns1.example.com.", "ns2.example.com."], ["ns1.example.com", "ns2.example.com"]),
            ("TXT", ['"v=spf1 " "include:_spf.example.com ~all"'], ["v=spf1 include:_spf.example.com ~all"]),
            ("CNAME", ["target.example.com."], ["target.example.com"]),
            (
                "SOA",
                ["ns1.example.com. hostmaster.example.com. 2024010101 7200 900 1209600 300"],
                ["ns1.example.com hostmaster.example.com (serial=2024010101, refresh=7200, retry=900, expire=1209600, minimum=300)"],
            ),
        ],
    )
    def test_supported_record_types_formatted_cleanly(self, record_type, rdata_texts, expected_values):
        mock_resolver = MagicMock()
        mock_resolver.nameservers = ["8.8.8.8"]
        mock_resolver.resolve.return_value = _make_mock_answer(
            record_type, rdata_texts, ttl=3600, nameserver="8.8.8.8"
        )

        with patch("backend.dns_lookup.dns.resolver.Resolver", return_value=mock_resolver) as resolver_cls:
            result = perform_dns_lookup("  EXAMPLE.COM. ", record_type=record_type.lower(), resolver_ip="8.8.8.8", timeout=3)

        resolver_cls.assert_called_once_with(configure=False)
        assert mock_resolver.nameservers == ["8.8.8.8"]
        assert mock_resolver.timeout == 3.0
        assert mock_resolver.lifetime == 3.0
        mock_resolver.resolve.assert_called_once_with("example.com", record_type)

        assert result["status"] == "success"
        assert result["query"] == {
            "domain": "example.com",
            "record_type": record_type,
            "resolver": "8.8.8.8",
            "resolver_source": "custom",
            "nameservers": ["8.8.8.8"],
            "timeout": 3.0,
        }
        assert isinstance(result["response_time_ms"], float)
        assert result["response_time_ms"] >= 0
        assert result["ttl"] == 3600
        assert result["record_count"] == len(expected_values)
        assert result["records"] == [
            {"type": record_type, "value": value, "ttl": 3600}
            for value in expected_values
        ]
        assert result["error"] is None

    def test_supported_record_types_constant_matches_requirements(self):
        assert SUPPORTED_RECORD_TYPES == ("A", "AAAA", "MX", "NS", "TXT", "CNAME", "SOA")

    def test_uses_system_resolver_when_none_or_empty_provided(self):
        mock_resolver = MagicMock()
        mock_resolver.nameservers = ["192.168.1.1", "192.168.1.2"]
        mock_resolver.resolve.return_value = _make_mock_answer(
            "A", ["93.184.216.34"], ttl=600, nameserver="192.168.1.1"
        )

        with patch("backend.dns_lookup.dns.resolver.Resolver", return_value=mock_resolver) as resolver_cls:
            result = perform_dns_lookup("example.com", resolver_ip="  ")

        resolver_cls.assert_called_once_with()
        assert result["status"] == "success"
        assert result["query"]["resolver"] == "192.168.1.1"
        assert result["query"]["resolver_source"] == "system"
        assert result["query"]["nameservers"] == ["192.168.1.1", "192.168.1.2"]

    def test_accepts_ipv6_custom_resolver(self):
        mock_resolver = MagicMock()
        mock_resolver.nameservers = ["2001:4860:4860::8888"]
        mock_resolver.resolve.return_value = _make_mock_answer(
            "AAAA", ["2606:2800:220:1:248:1893:25c8:1946"], ttl=300, nameserver="2001:4860:4860::8888"
        )

        with patch("backend.dns_lookup.dns.resolver.Resolver", return_value=mock_resolver):
            result = perform_dns_lookup("example.com", record_type="AAAA", resolver_ip="2001:4860:4860::8888")

        assert result["status"] == "success"
        assert result["query"]["resolver"] == "2001:4860:4860::8888"
        assert result["query"]["resolver_source"] == "custom"


class TestDnsErrorHandling:
    """Verify consistent structured error dictionaries for DNS failures."""

    @pytest.mark.parametrize(
        ("exc", "expected_code"),
        [
            (dns.resolver.NXDOMAIN(), "NXDOMAIN"),
            (dns.resolver.NoAnswer(), "NO_ANSWER"),
            (dns.resolver.NoNameservers(), "NO_NAMESERVERS"),
            (dns.resolver.LifetimeTimeout(timeout=2.0, errors=[]), "TIMEOUT"),
            (dns.exception.Timeout(), "TIMEOUT"),
            (dns.exception.DNSException("Unexpected DNS failure"), "DNS_ERROR"),
        ],
    )
    def test_dns_exceptions_return_consistent_error_structure(self, exc, expected_code):
        mock_resolver = MagicMock()
        mock_resolver.nameservers = ["1.1.1.1"]
        mock_resolver.resolve.side_effect = exc

        with patch("backend.dns_lookup.dns.resolver.Resolver", return_value=mock_resolver):
            result = perform_dns_lookup("nonexistent.example", record_type="A", resolver_ip="1.1.1.1", timeout=2.0)

        assert set(result.keys()) == {
            "status",
            "query",
            "response_time_ms",
            "ttl",
            "record_count",
            "records",
            "error",
        }
        assert result["status"] == "error"
        assert result["query"] == {
            "domain": "nonexistent.example",
            "record_type": "A",
            "resolver": "1.1.1.1",
            "resolver_source": "custom",
            "nameservers": ["1.1.1.1"],
            "timeout": 2.0,
        }
        assert isinstance(result["response_time_ms"], float)
        assert result["response_time_ms"] >= 0
        assert result["ttl"] is None
        assert result["record_count"] == 0
        assert result["records"] == []
        assert result["error"]["code"] == expected_code
        assert isinstance(result["error"]["message"], str) and len(result["error"]["message"]) > 0

    def test_missing_system_resolver_configuration_returns_dns_error(self):
        with patch(
            "backend.dns_lookup.dns.resolver.Resolver",
            side_effect=dns.resolver.NoResolverConfiguration("No system nameservers"),
        ):
            result = perform_dns_lookup("example.com")

        assert result["status"] == "error"
        assert result["error"]["code"] == "DNS_ERROR"
        assert result["records"] == []
        assert result["record_count"] == 0
        assert result["ttl"] is None
