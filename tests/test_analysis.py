"""Unit tests for backend.dns_analysis."""

import json
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import dns.rdataclass
import dns.rdatatype
import dns.rdata
import dns.resolver
import pytest

from backend.dns_analysis import analyze_dns_response
from backend.dns_lookup import perform_dns_lookup


def _make_lookup_result(
    *,
    status: str = "success",
    domain: str = "example.com",
    record_type: str = "A",
    resolver: str = "8.8.8.8",
    response_time_ms: float | None = 25.0,
    ttl: int | None = 3600,
    records: list[dict] | None = None,
    error: dict | None = None,
) -> dict:
    """Construct a structured lookup result matching perform_dns_lookup's output schema."""
    record_list = [] if records is None else records
    return {
        "status": status,
        "query": {
            "domain": domain,
            "record_type": record_type,
            "resolver": resolver,
            "resolver_source": "custom",
            "nameservers": [resolver],
            "timeout": 5.0,
        },
        "response_time_ms": response_time_ms,
        "ttl": ttl,
        "record_count": len(record_list),
        "records": record_list,
        "error": error,
    }


class TestAnalysisValidation:
    """Verify input validation on analyze_dns_response."""

    @pytest.mark.parametrize("bad_input", [None, "not-a-dict", [], 123])
    def test_non_dict_lookup_result_raises_value_error(self, bad_input):
        with pytest.raises(ValueError):
            analyze_dns_response(bad_input)

    def test_invalid_records_field_raises_value_error(self):
        with pytest.raises(ValueError):
            analyze_dns_response({"status": "success", "records": "not-a-list"})

    def test_invalid_query_field_raises_value_error(self):
        with pytest.raises(ValueError):
            analyze_dns_response({"status": "success", "query": "not-a-dict", "records": []})

    def test_non_dict_record_entries_are_ignored_safely(self):
        lookup_result = _make_lookup_result(
            record_type="A",
            ttl=300,
            records=[
                "invalid-entry",
                {"type": "A", "value": "192.0.2.1", "ttl": 300},
                123,
                None,
                {"type": "A", "value": "192.0.2.2", "ttl": 600},
            ],
        )

        analysis = analyze_dns_response(lookup_result)

        assert analysis["record_count"] == 2
        assert analysis["min_ttl"] == 300
        assert analysis["max_ttl"] == 600
        assert any("Ignored 3 malformed non-dictionary record entries." in note for note in analysis["notes"])
        assert any("Multiple IPv4 records (2)" in note for note in analysis["notes"])
        assert "Resolved 2 A records" in analysis["summary"]
        json.dumps(analysis)

    def test_only_non_dict_record_entries_results_in_zero_record_count(self):
        lookup_result = {
            "status": "success",
            "query": {"domain": "example.com"},
            "records": ["bad-entry", 42],
        }

        analysis = analyze_dns_response(lookup_result)

        assert analysis["record_count"] == 0
        assert analysis["record_type"] == "UNKNOWN"
        assert analysis["min_ttl"] is None
        assert analysis["ttl_category"] == "unavailable"
        assert any("Ignored 2 malformed non-dictionary record entries." in note for note in analysis["notes"])
        assert "0 records" in analysis["summary"]

    @pytest.mark.parametrize("invalid_domain", [None, "", "   ", 123, ["example.com"], {"domain": "example.com"}])
    def test_missing_empty_or_non_string_domain_handled_safely(self, invalid_domain):
        lookup_result = {
            "status": "success",
            "query": {"domain": invalid_domain, "record_type": "A"},
            "response_time_ms": 20.0,
            "records": [{"type": "A", "value": "192.0.2.1", "ttl": 300}],
        }

        analysis = analyze_dns_response(lookup_result)

        assert analysis["domain"] is None
        assert "unknown domain" in analysis["summary"]
        json.dumps(analysis)

    def test_missing_domain_key_in_query_handled_safely(self):
        lookup_result = {
            "status": "success",
            "query": {"record_type": "A", "resolver": "8.8.8.8"},
            "response_time_ms": 20.0,
            "ttl": 300,
            "record_count": 1,
            "records": [{"type": "A", "value": "192.0.2.1", "ttl": 300}],
            "error": None,
        }

        analysis = analyze_dns_response(lookup_result)

        assert analysis["domain"] is None
        assert "unknown domain" in analysis["summary"]
        json.dumps(analysis)

    def test_domain_is_trimmed_when_valid_string(self):
        lookup_result = _make_lookup_result(
            domain="  example.com  ",
            records=[{"type": "A", "value": "192.0.2.1", "ttl": 300}],
        )

        analysis = analyze_dns_response(lookup_result)

        assert analysis["domain"] == "example.com"
        assert "for example.com" in analysis["summary"]


class TestTtlAndLatencyClassification:
    """Verify TTL and response latency categorization and JSON serializability."""

    @pytest.mark.parametrize(
        ("ttl", "expected_category"),
        [
            (30, "very_short"),
            (60, "very_short"),
            (300, "short"),
            (3600, "standard"),
            (86400, "long"),
            (172800, "very_long"),
            (None, "unavailable"),
        ],
    )
    def test_ttl_categories(self, ttl, expected_category):
        records = [{"type": "A", "value": "192.0.2.1", "ttl": ttl}] if ttl is not None else [{"type": "A", "value": "192.0.2.1", "ttl": None}]
        lookup_result = _make_lookup_result(ttl=ttl, records=records)

        analysis = analyze_dns_response(lookup_result)

        assert analysis["min_ttl"] == ttl
        assert analysis["max_ttl"] == ttl
        assert analysis["ttl_category"] == expected_category
        json.dumps(analysis)

    def test_mixed_ttls_report_min_max_and_note(self):
        lookup_result = _make_lookup_result(
            ttl=60,
            records=[
                {"type": "A", "value": "192.0.2.1", "ttl": 60},
                {"type": "A", "value": "192.0.2.2", "ttl": 3600},
            ],
        )

        analysis = analyze_dns_response(lookup_result)

        assert analysis["min_ttl"] == 60
        assert analysis["max_ttl"] == 3600
        assert analysis["ttl_category"] == "very_short"
        assert any("mixed TTLs" in note for note in analysis["notes"])

    @pytest.mark.parametrize(
        ("latency", "expected_category"),
        [
            (12.4, "fast"),
            (85.0, "moderate"),
            (250.0, "slow"),
            (620.5, "very_slow"),
            (None, "unknown"),
        ],
    )
    def test_latency_categories(self, latency, expected_category):
        lookup_result = _make_lookup_result(
            response_time_ms=latency,
            records=[{"type": "A", "value": "192.0.2.1", "ttl": 300}],
        )

        analysis = analyze_dns_response(lookup_result)

        assert analysis["response_time_ms"] == latency
        assert analysis["latency_category"] == expected_category


class TestRecordTypeInsights:
    """Verify meaningful analysis across supported DNS record types."""

    def test_multiple_a_records_and_private_ip_detection(self):
        lookup_result = _make_lookup_result(
            record_type="A",
            records=[
                {"type": "A", "value": "192.0.2.1", "ttl": 300},
                {"type": "A", "value": "10.0.0.5", "ttl": 300},
            ],
        )

        analysis = analyze_dns_response(lookup_result)

        assert analysis["record_count"] == 2
        assert any("Multiple IPv4 records" in note for note in analysis["notes"])
        assert any("10.0.0.5" in note for note in analysis["notes"])

    def test_aaaa_multiple_records(self):
        lookup_result = _make_lookup_result(
            record_type="AAAA",
            records=[
                {"type": "AAAA", "value": "2001:db8::1", "ttl": 300},
                {"type": "AAAA", "value": "2001:db8::2", "ttl": 300},
            ],
        )

        analysis = analyze_dns_response(lookup_result)

        assert analysis["record_type"] == "AAAA"
        assert any("Multiple IPv6 records" in note for note in analysis["notes"])

    def test_mx_single_and_null_mx_insights(self):
        single_mx = analyze_dns_response(
            _make_lookup_result(
                record_type="MX",
                records=[{"type": "MX", "value": "10 mail.example.com", "ttl": 3600}],
            )
        )
        assert any("Single MX record" in note for note in single_mx["notes"])

        null_mx = analyze_dns_response(
            _make_lookup_result(
                record_type="MX",
                records=[{"type": "MX", "value": "0 .", "ttl": 3600}],
            )
        )
        assert any("Null MX" in note for note in null_mx["notes"])

    def test_ns_single_nameserver_warning(self):
        analysis = analyze_dns_response(
            _make_lookup_result(
                record_type="NS",
                records=[{"type": "NS", "value": "ns1.example.com", "ttl": 86400}],
            )
        )
        assert any("at least two authoritative nameservers" in note for note in analysis["notes"])

    def test_txt_spf_and_dmarc_detection(self):
        analysis = analyze_dns_response(
            _make_lookup_result(
                record_type="TXT",
                records=[
                    {"type": "TXT", "value": "v=spf1 -all", "ttl": 3600},
                    {"type": "TXT", "value": "v=DMARC1; p=reject", "ttl": 3600},
                ],
            )
        )
        assert any("SPF" in note and "DMARC" in note for note in analysis["notes"])

    def test_cname_and_soa_insights(self):
        cname_analysis = analyze_dns_response(
            _make_lookup_result(
                record_type="CNAME",
                records=[{"type": "CNAME", "value": "target.example.com", "ttl": 300}],
            )
        )
        assert any("CNAME alias" in note for note in cname_analysis["notes"])

        soa_analysis = analyze_dns_response(
            _make_lookup_result(
                record_type="SOA",
                records=[{"type": "SOA", "value": "ns1.example.com hostmaster.example.com (serial=1, refresh=7200, retry=900, expire=1209600, minimum=300)", "ttl": 3600}],
            )
        )
        assert any("SOA record" in note for note in soa_analysis["notes"])


class TestEmptyAnswersErrorsAndNoDuplicateQueries:
    """Verify empty answers, error payloads, lookup integration, and zero extra queries."""

    def test_empty_success_answer(self):
        lookup_result = _make_lookup_result(status="success", record_type="TXT", ttl=None, records=[])

        analysis = analyze_dns_response(lookup_result)

        assert analysis["status"] == "success"
        assert analysis["record_count"] == 0
        assert analysis["min_ttl"] is None
        assert analysis["max_ttl"] is None
        assert analysis["ttl_category"] == "unavailable"
        assert "0 records" in analysis["summary"]
        assert any("returned 0 TXT records" in note for note in analysis["notes"])
        json.dumps(analysis)

    @pytest.mark.parametrize(
        ("error_code", "message"),
        [
            ("NXDOMAIN", "Domain 'missing.example' does not exist (NXDOMAIN)."),
            ("NO_ANSWER", "No AAAA records found for 'example.com' (NoAnswer)."),
            ("NO_NAMESERVERS", "All nameservers failed to answer."),
            ("TIMEOUT", "DNS query timed out after 5.0s."),
            ("DNS_ERROR", "DNS lookup failed."),
        ],
    )
    def test_dns_error_responses(self, error_code, message):
        lookup_result = _make_lookup_result(
            status="error",
            domain="missing.example",
            record_type="A",
            response_time_ms=18.5,
            ttl=None,
            records=[],
            error={"code": error_code, "message": message},
        )

        analysis = analyze_dns_response(lookup_result)

        assert analysis["status"] == "error"
        assert analysis["error_code"] == error_code
        assert analysis["record_count"] == 0
        assert analysis["min_ttl"] is None
        assert analysis["ttl_category"] == "unavailable"
        assert error_code in analysis["summary"]
        assert len(analysis["notes"]) >= 1
        json.dumps(analysis)

    def test_integrates_with_perform_dns_lookup_without_duplicate_queries(self):
        rdtype = dns.rdatatype.from_text("A")
        rdata = dns.rdata.from_text(dns.rdataclass.IN, rdtype, "192.0.2.10")
        mock_answer = MagicMock()
        mock_answer.__iter__.return_value = iter([rdata])
        mock_answer.rrset = SimpleNamespace(ttl=1800)
        mock_answer.nameserver = "1.1.1.1"

        mock_resolver = MagicMock()
        mock_resolver.nameservers = ["1.1.1.1"]
        mock_resolver.resolve.return_value = mock_answer

        with patch("backend.dns_lookup.dns.resolver.Resolver", return_value=mock_resolver) as resolver_cls:
            lookup_result = perform_dns_lookup("example.com", record_type="A", resolver_ip="1.1.1.1")
            analysis = analyze_dns_response(lookup_result)

        # Resolver must only be instantiated and queried once (by perform_dns_lookup, never by analyze_dns_response)
        resolver_cls.assert_called_once()
        mock_resolver.resolve.assert_called_once_with("example.com", "A")

        assert analysis["status"] == "success"
        assert analysis["domain"] == "example.com"
        assert analysis["record_type"] == "A"
        assert analysis["resolver"] == "1.1.1.1"
        assert analysis["record_count"] == 1
        assert analysis["min_ttl"] == 1800
        assert analysis["max_ttl"] == 1800
        assert analysis["ttl_category"] == "standard"
        assert analysis["error_code"] is None
        json.dumps(analysis)
