# Networking Concepts

This document summarizes the core Computer Networks concepts explored in the **DNS Lookup and Analysis Tool**.

## 1. Domain Name System (DNS)

The Domain Name System translates human-readable domain names (such as `example.com`) into machine-routable IP addresses and service metadata.

### Resolution Flow

1. **Stub Resolver**: The client application sends a recursive query to a configured recursive resolver (e.g., ISP resolver, `1.1.1.1`, `8.8.8.8`, or `9.9.9.9`).
2. **Recursive Resolver**: Checks its local cache; on a cache miss, iteratively queries:
   - **Root Name Servers (`.`)** -> returns TLD server referrals
   - **Top-Level Domain (TLD) Servers (e.g., `.com`)** -> returns authoritative name servers
   - **Authoritative Name Servers** -> returns the requested DNS resource records
3. **Transport**: DNS typically uses UDP port `53` for standard queries and falls back to TCP port `53` for larger responses or zone transfers.

## 2. Common DNS Resource Record Types

| Record Type | Purpose |
| --- | --- |
| `A` | Maps a hostname to a 32-bit IPv4 address |
| `AAAA` | Maps a hostname to a 128-bit IPv6 address |
| `CNAME` | Canonical Name alias pointing one domain name to another |
| `MX` | Mail Exchange servers responsible for receiving email, with priority values |
| `NS` | Authoritative Name Servers for the DNS zone |
| `TXT` | Arbitrary text metadata (commonly SPF, DKIM, DMARC, domain verification) |
| `SOA` | Start of Authority containing primary NS, admin contact, serial, and refresh/retry/expiry timers |

## 3. Time-To-Live (TTL) and Caching

- Every DNS resource record includes a **TTL** (in seconds) specifying how long resolvers may cache the response.
- **Short TTL** (e.g., `60s`–`300s`): Faster propagation during IP changes or failover, at the cost of higher query volume and more frequent cache misses.
- **Long TTL** (e.g., `3600s`–`86400s`): Better caching efficiency and lower latency, but slower updates when records change.

## 4. Resolver Comparison & Latency

Querying multiple public resolvers helps observe:
- **Cache hit vs. cache miss latency** (cold vs. warm resolver cache)
- **Propagation differences** when records have recently changed
- **Geo-routing / CDN differences**, where resolvers return different IP addresses based on Anycast location or EDNS Client Subnet support

## 5. Common DNS Response Codes (RCODEs)

- `NOERROR`: Query succeeded (note: a domain can return `NOERROR` with zero records of the requested type, i.e., `NoAnswer`).
- `NXDOMAIN`: Non-Existent Domain; the queried domain name does not exist.
- `SERVFAIL`: Server failure; the resolver could not complete the query (e.g., upstream timeout or DNSSEC validation failure).
- `REFUSED`: The DNS server refused to answer the query due to policy.
