"""DNS response analysis helpers."""

from __future__ import annotations

import ipaddress
import math
from typing import Any


_TTL_THRESHOLDS: tuple[tuple[int, str, str], ...] = (
    (60, "very_short", "Very short TTL (<=60s): changes propagate quickly, but resolvers query upstream frequently."),
    (300, "short", "Short TTL (61s-300s): supports rapid failover with moderate DNS caching."),
    (3600, "standard", "Standard TTL (301s-3600s): balances DNS cache efficiency and update agility."),
    (86400, "long", "Long TTL (3601s-86400s): reduces lookup traffic, but record updates take hours to propagate."),
)

_LATENCY_THRESHOLDS: tuple[tuple[float, str], ...] = (
    (50.0, "fast"),
    (150.0, "moderate"),
    (500.0, "slow"),
)

_ERROR_GUIDANCE: dict[str, str] = {
    "NXDOMAIN": "Domain name does not exist in DNS (NXDOMAIN); check spelling or DNS zone delegation.",
    "NO_ANSWER": "Domain exists, but no records of the requested type were returned (NoAnswer).",
    "NO_NAMESERVERS": "Resolvers could not obtain an answer from any authoritative nameserver (possible delegation or DNSSEC failure).",
    "TIMEOUT": "DNS query timed out before receiving a response; check network connectivity, UDP/TCP port 53 access, or try another resolver.",
    "DNS_ERROR": "DNS resolution failed due to a resolver or protocol error.",
}


def _normalize_domain(raw_domain: Any) -> str | None:
    """Return a trimmed domain string, or None when missing, non-string, or empty."""
    if not isinstance(raw_domain, str):
        return None
    cleaned = raw_domain.strip()
    return cleaned or None


def _extract_ttls(records: list[dict[str, Any]], fallback_ttl: Any) -> list[int]:
    """Collect valid integer TTL values from records or top-level metadata."""
    ttls: list[int] = []
    for record in records:
        if not isinstance(record, dict):
            continue
        ttl = record.get("ttl")
        if isinstance(ttl, int) and not isinstance(ttl, bool) and ttl >= 0:
            ttls.append(ttl)

    if not ttls and isinstance(fallback_ttl, int) and not isinstance(fallback_ttl, bool) and fallback_ttl >= 0:
        ttls.append(fallback_ttl)

    return ttls


def _classify_ttl(min_ttl: int | None) -> tuple[str, str | None]:
    """Classify TTL duration and return an explanatory caching note."""
    if min_ttl is None:
        return "unavailable", None

    for upper_bound, category, note in _TTL_THRESHOLDS:
        if min_ttl <= upper_bound:
            return category, note

    return (
        "very_long",
        "Very long TTL (>86400s): aggressive caching improves hit rates, but changes take over a day to propagate.",
    )


def _classify_latency(response_time_ms: Any) -> tuple[float | None, str]:
    """Validate response time in milliseconds and classify query latency."""
    if isinstance(response_time_ms, bool) or not isinstance(response_time_ms, (int, float)):
        return None, "unknown"

    latency = float(response_time_ms)
    if not math.isfinite(latency) or latency < 0:
        return None, "unknown"

    rounded = round(latency, 2)
    for upper_bound, category in _LATENCY_THRESHOLDS:
        if rounded < upper_bound:
            return rounded, category

    return rounded, "very_slow"


def _analyze_ip_records(records: list[dict[str, Any]], family: str) -> list[str]:
    """Inspect A or AAAA record values for multiplicity and address scope."""
    notes: list[str] = []
    if len(records) > 1:
        notes.append(
            f"Multiple {family} records ({len(records)}) returned, indicating load balancing or redundancy."
        )

    private_or_special = []
    for record in records:
        value = str(record.get("value", "")).strip()
        try:
            ip_obj = ipaddress.ip_address(value)
        except ValueError:
            continue
        if ip_obj.is_private or ip_obj.is_loopback or ip_obj.is_reserved:
            private_or_special.append(value)

    if private_or_special:
        joined = ", ".join(private_or_special)
        notes.append(
            f"Contains non-public/special-use {family} address(es): {joined}."
        )
    return notes


def _analyze_mx_records(records: list[dict[str, Any]]) -> list[str]:
    """Inspect MX records for mail redundancy or null-MX configuration."""
    values = [str(rec.get("value", "")).strip() for rec in records]
    if any(val == "0 ." or val == "0" for val in values):
        return ["Null MX record detected (0 .), indicating this domain does not accept email."]
    if len(records) == 1:
        return ["Single MX record configured; adding a secondary MX improves mail delivery redundancy."]
    return [f"Multiple MX records ({len(records)}) configured for mail failover or load distribution."]


def _analyze_ns_records(records: list[dict[str, Any]]) -> list[str]:
    """Inspect NS records for nameserver redundancy."""
    if len(records) == 1:
        return ["Only 1 NS record found; using at least two authoritative nameservers is recommended for redundancy."]
    return [f"{len(records)} authoritative nameservers advertised for zone redundancy."]


def _analyze_txt_records(records: list[dict[str, Any]]) -> list[str]:
    """Identify common DNS TXT uses such as SPF, DMARC, DKIM, and verification tokens."""
    values = [str(rec.get("value", "")) for rec in records]
    joined_lower = " ".join(values).lower()
    detected: list[str] = []

    if "v=spf1" in joined_lower:
        detected.append("SPF")
    if "v=dmarc1" in joined_lower:
        detected.append("DMARC")
    if "v=dkim1" in joined_lower:
        detected.append("DKIM")
    if any(token in joined_lower for token in ("site-verification=", "ms=", "verification")):
        detected.append("domain verification")

    if detected:
        return [f"TXT records include {', '.join(detected)} metadata."]
    return []


def _analyze_cname_records(records: list[dict[str, Any]]) -> list[str]:
    """Inspect CNAME alias behavior."""
    notes = ["CNAME alias points to another hostname, requiring an additional resolution step."]
    if len(records) > 1:
        notes.append("Multiple CNAME targets returned; standard DNS configurations expect a single CNAME.")
    return notes


def _analyze_soa_records(records: list[dict[str, Any]]) -> list[str]:
    """Inspect SOA zone authority record."""
    if len(records) >= 1:
        return ["SOA record defines the primary nameserver, zone contact, serial, and refresh timers."]
    return []


_RECORD_ANALYZERS = {
    "A": lambda records: _analyze_ip_records(records, "IPv4"),
    "AAAA": lambda records: _analyze_ip_records(records, "IPv6"),
    "MX": _analyze_mx_records,
    "NS": _analyze_ns_records,
    "TXT": _analyze_txt_records,
    "CNAME": _analyze_cname_records,
    "SOA": _analyze_soa_records,
}


def _analyze_records_by_type(record_type: str, records: list[dict[str, Any]]) -> list[str]:
    """Dispatch record-type-specific analysis for non-empty answers."""
    if not records:
        return []

    analyzer = _RECORD_ANALYZERS.get(record_type)
    return analyzer(records) if analyzer is not None else []


def _build_summary(
    *,
    status: str,
    domain: str | None,
    record_type: str,
    record_count: int,
    response_time_ms: float | None,
    min_ttl: int | None,
    ttl_category: str,
    error_code: str | None,
) -> str:
    """Create a concise one-sentence summary of the DNS lookup outcome."""
    target = domain or "unknown domain"
    timing_part = f" in {response_time_ms} ms" if response_time_ms is not None else ""

    if status == "error" or error_code:
        code_label = error_code or "DNS_ERROR"
        return f"DNS {record_type} lookup for {target} failed with {code_label}{timing_part}."

    if record_count == 0:
        return f"DNS {record_type} lookup for {target} succeeded with 0 records{timing_part}."

    noun = "record" if record_count == 1 else "records"
    ttl_part = f" (TTL {min_ttl}s, {ttl_category})" if min_ttl is not None else ""
    return f"Resolved {record_count} {record_type} {noun} for {target}{timing_part}{ttl_part}."


def analyze_dns_response(lookup_result: dict) -> dict:
    """Analyze a DNS lookup response for TTL, latency, and record insights.

    Args:
        lookup_result: Structured result dictionary from perform_dns_lookup.

    Returns:
        A JSON-serializable dictionary summarizing record count, TTL range and
        category, response time and latency category, query status, record type,
        actionable analysis notes, and a human-readable summary.

    Raises:
        ValueError: If lookup_result is not a dictionary or has invalid structure.
    """
    if not isinstance(lookup_result, dict):
        raise ValueError("lookup_result must be a dictionary.")

    records = lookup_result.get("records")
    if records is None:
        records = []
    elif not isinstance(records, list):
        raise ValueError("lookup_result['records'] must be a list.")

    valid_records = [entry for entry in records if isinstance(entry, dict)]
    ignored_record_count = len(records) - len(valid_records)

    query = lookup_result.get("query")
    if query is None:
        query = {}
    elif not isinstance(query, dict):
        raise ValueError("lookup_result['query'] must be a dictionary.")

    status = str(lookup_result.get("status", "unknown")).strip().lower() or "unknown"
    domain = _normalize_domain(query.get("domain"))
    raw_record_type = query.get("record_type")
    if not raw_record_type and valid_records:
        raw_record_type = valid_records[0].get("type")
    record_type = str(raw_record_type or "UNKNOWN").strip().upper()

    record_count = len(valid_records)
    ttls = _extract_ttls(valid_records, lookup_result.get("ttl"))
    min_ttl = min(ttls) if ttls else None
    max_ttl = max(ttls) if ttls else None
    ttl_category, ttl_note = _classify_ttl(min_ttl)

    response_time_ms, latency_category = _classify_latency(lookup_result.get("response_time_ms"))

    error_info = lookup_result.get("error")
    error_code: str | None = None
    error_message: str | None = None
    if isinstance(error_info, dict):
        raw_code = error_info.get("code")
        error_code = str(raw_code) if raw_code is not None else None
        raw_msg = error_info.get("message")
        error_message = str(raw_msg) if raw_msg is not None else None

    notes: list[str] = []
    if ignored_record_count > 0:
        noun = "entry" if ignored_record_count == 1 else "entries"
        notes.append(f"Ignored {ignored_record_count} malformed non-dictionary record {noun}.")

    if status == "error" or error_code is not None:
        guidance = _ERROR_GUIDANCE.get(error_code or "DNS_ERROR", _ERROR_GUIDANCE["DNS_ERROR"])
        notes.append(guidance)
        if error_message and error_message not in guidance:
            notes.append(f"Resolver detail: {error_message}")
    elif record_count == 0:
        notes.append(
            f"The query completed without a DNS error, but returned 0 {record_type} records."
        )
    else:
        if ttl_note:
            notes.append(ttl_note)
        if min_ttl is not None and max_ttl is not None and min_ttl != max_ttl:
            notes.append(f"Returned records have mixed TTLs ranging from {min_ttl}s to {max_ttl}s.")
        notes.extend(_analyze_records_by_type(record_type, valid_records))

    if latency_category == "slow":
        notes.append(f"Response latency is elevated ({response_time_ms} ms); the record may have required uncached recursive resolution.")
    elif latency_category == "very_slow":
        notes.append(f"Response latency is very high ({response_time_ms} ms); upstream resolver or network path may be congested.")

    summary = _build_summary(
        status=status,
        domain=domain,
        record_type=record_type,
        record_count=record_count,
        response_time_ms=response_time_ms,
        min_ttl=min_ttl,
        ttl_category=ttl_category,
        error_code=error_code,
    )

    return {
        "status": status,
        "domain": domain,
        "record_type": record_type,
        "resolver": query.get("resolver"),
        "record_count": record_count,
        "min_ttl": min_ttl,
        "max_ttl": max_ttl,
        "ttl_category": ttl_category,
        "response_time_ms": response_time_ms,
        "latency_category": latency_category,
        "error_code": error_code,
        "summary": summary,
        "notes": notes,
    }
