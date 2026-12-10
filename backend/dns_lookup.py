"""DNS lookup service built around dnspython."""

from __future__ import annotations

import ipaddress
import math
import re
import time
from typing import Any

import dns.exception
import dns.resolver


SUPPORTED_RECORD_TYPES = ("A", "AAAA", "MX", "NS", "TXT", "CNAME", "SOA")

_DOMAIN_LABEL_RE = re.compile(r"^[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?$")

_DNS_ERROR_MAP: tuple[tuple[type[dns.exception.DNSException], str, str], ...] = (
    (dns.resolver.NXDOMAIN, "NXDOMAIN", "Domain '{domain}' does not exist (NXDOMAIN)."),
    (dns.resolver.NoAnswer, "NO_ANSWER", "No {record_type} records found for '{domain}' (NoAnswer)."),
    (
        dns.resolver.NoNameservers,
        "NO_NAMESERVERS",
        "All nameservers failed to answer the {record_type} query for '{domain}'.",
    ),
    (
        dns.exception.Timeout,
        "TIMEOUT",
        "DNS query for '{domain}' ({record_type}) timed out after {timeout}s.",
    ),
)


def _validate_domain(domain: str) -> str:
    """Validate and normalize a domain name for DNS lookup."""
    if not isinstance(domain, str):
        raise ValueError("Domain name must be a string.")

    cleaned = domain.strip()
    if not cleaned:
        raise ValueError("Domain name must not be empty.")

    if any(char.isspace() for char in cleaned) or "://" in cleaned or "/" in cleaned:
        raise ValueError(f"Invalid domain name: {domain!r}.")

    # Allow a single trailing dot for FQDNs (e.g. "example.com.")
    if cleaned.endswith("."):
        cleaned = cleaned[:-1]

    if not cleaned:
        raise ValueError(f"Invalid domain name: {domain!r}.")

    try:
        ascii_domain = cleaned.lower().encode("idna").decode("ascii")
    except UnicodeError as exc:
        raise ValueError(f"Invalid domain name: {domain!r}.") from exc

    if len(ascii_domain) > 253:
        raise ValueError("Domain name exceeds maximum length of 253 characters.")

    labels = ascii_domain.split(".")
    if len(labels) < 2 or any(not _DOMAIN_LABEL_RE.match(label) for label in labels):
        raise ValueError(f"Invalid domain name: {domain!r}.")

    return ascii_domain


def _validate_record_type(record_type: str) -> str:
    """Validate and normalize a DNS record type."""
    if not isinstance(record_type, str):
        raise ValueError("Record type must be a string.")

    normalized = record_type.strip().upper()
    if normalized not in SUPPORTED_RECORD_TYPES:
        supported = ", ".join(SUPPORTED_RECORD_TYPES)
        raise ValueError(
            f"Unsupported record type: {record_type!r}. Supported types: {supported}."
        )
    return normalized


def _validate_timeout(timeout: float) -> float:
    """Validate that timeout is a positive finite number."""
    if isinstance(timeout, bool) or not isinstance(timeout, (int, float)):
        raise ValueError("Timeout must be a positive number.")

    timeout_value = float(timeout)
    if not math.isfinite(timeout_value) or timeout_value <= 0:
        raise ValueError("Timeout must be greater than zero.")

    return timeout_value


def _validate_resolver_ip(resolver_ip: str | None) -> str | None:
    """Validate an optional custom DNS resolver IPv4 or IPv6 address."""
    if resolver_ip is None:
        return None

    if not isinstance(resolver_ip, str):
        raise ValueError("Resolver IP must be a string or None.")

    cleaned = resolver_ip.strip()
    if not cleaned:
        return None

    try:
        return str(ipaddress.ip_address(cleaned))
    except ValueError as exc:
        raise ValueError(f"Invalid resolver IP address: {resolver_ip!r}.") from exc


def _build_resolver(custom_resolver_ip: str | None, timeout: float) -> dns.resolver.Resolver:
    """Create a configured dnspython Resolver instance."""
    if custom_resolver_ip is not None:
        resolver = dns.resolver.Resolver(configure=False)
        resolver.nameservers = [custom_resolver_ip]
    else:
        resolver = dns.resolver.Resolver()

    resolver.timeout = timeout
    resolver.lifetime = timeout
    return resolver


def _format_txt_rdata(rdata: Any) -> str:
    """Decode TXT record byte chunks into a single readable string."""
    strings = getattr(rdata, "strings", None)
    if strings is None:
        return str(rdata)

    decoded_chunks = [
        chunk.decode("utf-8", errors="replace") if isinstance(chunk, bytes) else str(chunk)
        for chunk in strings
    ]
    return "".join(decoded_chunks)


def _format_soa_rdata(rdata: Any) -> str:
    """Format SOA record fields into a readable string."""
    required_attrs = ("mname", "rname", "serial", "refresh", "retry", "expire", "minimum")
    if not all(hasattr(rdata, attr) for attr in required_attrs):
        return str(rdata)

    mname = str(rdata.mname).rstrip(".")
    rname = str(rdata.rname).rstrip(".")
    return (
        f"{mname} {rname} "
        f"(serial={rdata.serial}, refresh={rdata.refresh}, "
        f"retry={rdata.retry}, expire={rdata.expire}, minimum={rdata.minimum})"
    )


def _format_rdata(rdata: Any, record_type: str) -> str:
    """Convert a dnspython record object into a clean, readable string."""
    if record_type in ("A", "AAAA"):
        return str(getattr(rdata, "address", rdata))

    if record_type == "MX":
        if hasattr(rdata, "preference") and hasattr(rdata, "exchange"):
            exchange = str(rdata.exchange).rstrip(".")
            return f"{rdata.preference} {exchange}"
        return str(rdata)

    if record_type in ("NS", "CNAME"):
        target = getattr(rdata, "target", rdata)
        return str(target).rstrip(".")

    if record_type == "TXT":
        return _format_txt_rdata(rdata)

    if record_type == "SOA":
        return _format_soa_rdata(rdata)

    return str(rdata)


def _extract_ttl(answer: Any) -> int | None:
    """Extract the TTL value in seconds from a dnspython Answer object."""
    rrset = getattr(answer, "rrset", None)
    if rrset is not None and getattr(rrset, "ttl", None) is not None:
        return int(rrset.ttl)

    ttl = getattr(answer, "ttl", None)
    return int(ttl) if ttl is not None else None


def _classify_dns_error(
    exc: dns.exception.DNSException,
    domain: str,
    record_type: str,
    timeout: float,
) -> tuple[str, str]:
    """Map a dnspython exception to a structured error code and message."""
    for exc_type, error_code, template in _DNS_ERROR_MAP:
        if isinstance(exc, exc_type):
            return error_code, template.format(
                domain=domain, record_type=record_type, timeout=timeout
            )

    return "DNS_ERROR", f"DNS lookup failed for '{domain}' ({record_type}): {exc}"


def _build_result(
    *,
    status: str,
    domain: str,
    record_type: str,
    resolver_used: str,
    resolver_source: str,
    nameservers: list[str],
    timeout: float,
    response_time_ms: float,
    ttl: int | None,
    records: list[dict[str, Any]],
    error: dict[str, str] | None,
) -> dict[str, Any]:
    """Build a consistent structured response dictionary for all query outcomes."""
    return {
        "status": status,
        "query": {
            "domain": domain,
            "record_type": record_type,
            "resolver": resolver_used,
            "resolver_source": resolver_source,
            "nameservers": nameservers,
            "timeout": timeout,
        },
        "response_time_ms": response_time_ms,
        "ttl": ttl,
        "record_count": len(records),
        "records": records,
        "error": error,
    }


def perform_dns_lookup(domain: str, record_type: str = "A", resolver_ip: str | None = None, timeout: float = 5.0):
    """Perform a DNS lookup for a domain and record type.

    Args:
        domain: Domain name to query (e.g., "example.com").
        record_type: DNS record type (e.g., "A", "AAAA", "MX").
        resolver_ip: Optional custom DNS resolver IP address.
        timeout: Query timeout in seconds.

    Returns:
        A dictionary containing query metadata, response latency in milliseconds,
        extracted TTL, record count, formatted records, and structured error details
        when the DNS query fails.

    Raises:
        ValueError: If domain, record_type, resolver_ip, or timeout is invalid.
    """
    normalized_domain = _validate_domain(domain)
    normalized_type = _validate_record_type(record_type)
    validated_resolver_ip = _validate_resolver_ip(resolver_ip)
    validated_timeout = _validate_timeout(timeout)

    resolver_source = "custom" if validated_resolver_ip is not None else "system"
    nameservers: list[str] = [validated_resolver_ip] if validated_resolver_ip is not None else []
    resolver_used = validated_resolver_ip if validated_resolver_ip is not None else "system"

    start_time = time.perf_counter()
    try:
        resolver = _build_resolver(validated_resolver_ip, validated_timeout)
        nameservers = [str(ns) for ns in resolver.nameservers]
        if validated_resolver_ip is None:
            resolver_used = nameservers[0] if nameservers else "system"

        answer = resolver.resolve(normalized_domain, normalized_type)
        elapsed_ms = round((time.perf_counter() - start_time) * 1000, 2)

        answering_server = getattr(answer, "nameserver", None)
        if answering_server:
            resolver_used = str(answering_server)

        ttl = _extract_ttl(answer)
        records = [
            {
                "type": normalized_type,
                "value": _format_rdata(rdata, normalized_type),
                "ttl": ttl,
            }
            for rdata in answer
        ]

        return _build_result(
            status="success",
            domain=normalized_domain,
            record_type=normalized_type,
            resolver_used=resolver_used,
            resolver_source=resolver_source,
            nameservers=nameservers,
            timeout=validated_timeout,
            response_time_ms=elapsed_ms,
            ttl=ttl,
            records=records,
            error=None,
        )

    except dns.exception.DNSException as exc:
        elapsed_ms = round((time.perf_counter() - start_time) * 1000, 2)
        error_code, error_message = _classify_dns_error(
            exc, normalized_domain, normalized_type, validated_timeout
        )
        return _build_result(
            status="error",
            domain=normalized_domain,
            record_type=normalized_type,
            resolver_used=resolver_used,
            resolver_source=resolver_source,
            nameservers=nameservers,
            timeout=validated_timeout,
            response_time_ms=elapsed_ms,
            ttl=None,
            records=[],
            error={"code": error_code, "message": error_message},
        )
