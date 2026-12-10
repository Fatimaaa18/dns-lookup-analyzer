"""Multi-resolver comparison logic (planned implementation)."""


DEFAULT_RESOLVERS = (
    {"name": "Cloudflare", "ip": "1.1.1.1"},
    {"name": "Google", "ip": "8.8.8.8"},
    {"name": "Quad9", "ip": "9.9.9.9"},
)


def compare_resolvers(domain: str, record_type: str = "A", resolvers: list[str] | None = None, timeout: float = 5.0):
    """Compare DNS query results and timings across multiple resolvers.

    Args:
        domain: Domain name to query.
        record_type: DNS record type to query.
        resolvers: Optional list of resolver IP addresses.
        timeout: Per-resolver query timeout in seconds.

    Raises:
        NotImplementedError: Resolver comparison logic is not implemented yet.
    """
    raise NotImplementedError("Resolver comparison logic is not implemented yet.")
