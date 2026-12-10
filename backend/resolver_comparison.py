"""Multi-resolver comparison logic."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import ipaddress
from typing import Any

from backend.dns_lookup import (
    _validate_domain,
    _validate_record_type,
    _validate_timeout,
    perform_dns_lookup,
)


DEFAULT_RESOLVERS = (
    {"name": "Cloudflare", "ip": "1.1.1.1"},
    {"name": "Google", "ip": "8.8.8.8"},
    {"name": "Quad9", "ip": "9.9.9.9"},
)

_DEFAULT_RESOLVER_NAMES: dict[str, str] = {
    entry["ip"]: entry["name"] for entry in DEFAULT_RESOLVERS
}


def _resolve_target_resolvers(resolvers: list[str] | None) -> list[dict[str, str]]:
    """Validate and normalize the resolver list into {name, ip} entries."""
    if resolvers is None:
        return [dict(entry) for entry in DEFAULT_RESOLVERS]

    if not isinstance(resolvers, list) or len(resolvers) == 0:
        raise ValueError("Resolvers must be a non-empty list of IP addresses when provided.")

    normalized_targets: list[dict[str, str]] = []
    for entry in resolvers:
        if not isinstance(entry, str) or not entry.strip():
            raise ValueError(f"Invalid resolver IP address: {entry!r}.")
        try:
            normalized_ip = str(ipaddress.ip_address(entry.strip()))
        except ValueError as exc:
            raise ValueError(f"Invalid resolver IP address: {entry!r}.") from exc

        name = _DEFAULT_RESOLVER_NAMES.get(normalized_ip, f"Custom ({normalized_ip})")
        normalized_targets.append({"name": name, "ip": normalized_ip})

    return normalized_targets


def _query_single_resolver(
    target: dict[str, str],
    domain: str,
    record_type: str,
    timeout: float,
) -> dict[str, Any]:
    """Query a single resolver via perform_dns_lookup and format its comparison entry."""
    resolver_name = target["name"]
    resolver_ip = target["ip"]

    try:
        lookup_result = perform_dns_lookup(
            domain,
            record_type=record_type,
            resolver_ip=resolver_ip,
            timeout=timeout,
        )
    except Exception as exc:
        return {
            "name": resolver_name,
            "resolver": resolver_ip,
            "status": "error",
            "response_time_ms": None,
            "ttl": None,
            "record_count": 0,
            "records": [],
            "error": {
                "code": "DNS_ERROR",
                "message": f"Resolver query failed unexpectedly: {exc}",
            },
        }

    records = lookup_result.get("records", [])
    return {
        "name": resolver_name,
        "resolver": resolver_ip,
        "status": lookup_result.get("status", "error"),
        "response_time_ms": lookup_result.get("response_time_ms"),
        "ttl": lookup_result.get("ttl"),
        "record_count": lookup_result.get("record_count", len(records)),
        "records": records,
        "error": lookup_result.get("error"),
    }


def _build_summary(results: list[dict[str, Any]]) -> dict[str, Any]:
    """Summarize consistency and fastest resolver across comparison results.

    ``consistent_answers`` is True only when all resolvers succeed and return
    the same record values. It is False if any resolver fails (because
    consistency cannot be confirmed) or if successful resolvers return
    different answers.
    """
    successful = [item for item in results if item.get("status") == "success"]
    failed_count = len(results) - len(successful)

    timed_successes = [
        item
        for item in successful
        if isinstance(item.get("response_time_ms"), (int, float))
        and not isinstance(item.get("response_time_ms"), bool)
    ]
    fastest_resolver = (
        min(timed_successes, key=lambda item: item["response_time_ms"])["resolver"]
        if timed_successes
        else None
    )

    if len(successful) == 0 or failed_count > 0:
        consistent_answers = False
    else:
        answer_sets = {
            tuple(sorted(str(rec.get("value", "")) for rec in item.get("records", [])))
            for item in successful
        }
        consistent_answers = len(answer_sets) <= 1

    return {
        "total_resolvers": len(results),
        "successful_resolvers": len(successful),
        "failed_resolvers": failed_count,
        "consistent_answers": consistent_answers,
        "fastest_resolver": fastest_resolver,
    }


def compare_resolvers(
    domain: str,
    record_type: str = "A",
    resolvers: list[str] | None = None,
    timeout: float = 5.0,
) -> dict[str, Any]:
    """Compare DNS query results and timings across multiple resolvers.

    Args:
        domain: Domain name to query.
        record_type: DNS record type to query.
        resolvers: Optional list of resolver IP addresses.
        timeout: Per-resolver query timeout in seconds.

    Returns:
        A structured dictionary containing the query metadata, ordered per-resolver
        lookup results, and a comparison summary (consistency and fastest resolver).

    Raises:
        ValueError: If domain, record_type, resolvers, or timeout is invalid.
    """
    normalized_domain = _validate_domain(domain)
    normalized_type = _validate_record_type(record_type)
    target_resolvers = _resolve_target_resolvers(resolvers)
    validated_timeout = _validate_timeout(timeout)

    if len(target_resolvers) == 1:
        results = [
            _query_single_resolver(
                target_resolvers[0], normalized_domain, normalized_type, validated_timeout
            )
        ]
    else:
        with ThreadPoolExecutor(max_workers=min(len(target_resolvers), 10)) as executor:
            results = list(
                executor.map(
                    lambda target: _query_single_resolver(
                        target, normalized_domain, normalized_type, validated_timeout
                    ),
                    target_resolvers,
                )
            )

    summary = _build_summary(results)
    overall_status = "success" if summary["successful_resolvers"] > 0 else "error"

    return {
        "status": overall_status,
        "query": {
            "domain": normalized_domain,
            "record_type": normalized_type,
            "resolvers": [target["ip"] for target in target_resolvers],
            "timeout": validated_timeout,
        },
        "results": results,
        "summary": summary,
    }
