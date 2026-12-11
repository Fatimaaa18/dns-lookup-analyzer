# API Contract

Base URL (local development): `http://127.0.0.1:5000`

All API endpoints accept and return JSON (`Content-Type: application/json`).

---

## 1. Health Check

### `GET /api/health`

Verifies that the Flask backend is running.

**Status:** Implemented.

**Success Response (`200 OK`):**

```json
{
  "status": "ok",
  "service": "dns-lookup-analyzer"
}
```

---

## 2. DNS Lookup

### `POST /api/lookup`

Performs a live DNS lookup for a domain name and record type, analyzes the response, stores the lookup (both successful and failed DNS queries) in local SQLite history, and returns the combined payload with `history_id`.

**Status:** Implemented.

**Request Body:**

```json
{
  "domain": "example.com",
  "record_type": "A",
  "resolver": "8.8.8.8",
  "timeout": 5.0
}
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `domain` | `string` | Yes | Domain name to query (e.g., `example.com`). |
| `record_type` | `string` | No | DNS record type (`A`, `AAAA`, `MX`, `NS`, `TXT`, `CNAME`, `SOA`). Defaults to `"A"` when omitted or `null`. |
| `resolver` | `string` | No | Optional IPv4/IPv6 address of a custom DNS resolver. Uses the system resolver when omitted, `null`, or blank. |
| `timeout` | `number` | No | Positive query timeout in seconds. Defaults to the app's `DNS_TIMEOUT` configuration (`5.0` by default). |

**Success Response (`200 OK`):**

```json
{
  "status": "success",
  "query": {
    "domain": "example.com",
    "record_type": "A",
    "resolver": "8.8.8.8",
    "resolver_source": "custom",
    "nameservers": ["8.8.8.8"],
    "timeout": 5.0
  },
  "response_time_ms": 24.5,
  "ttl": 3600,
  "record_count": 1,
  "records": [
    {
      "type": "A",
      "value": "93.184.216.34",
      "ttl": 3600
    }
  ],
  "analysis": {
    "status": "success",
    "domain": "example.com",
    "record_type": "A",
    "resolver": "8.8.8.8",
    "record_count": 1,
    "min_ttl": 3600,
    "max_ttl": 3600,
    "ttl_category": "standard",
    "response_time_ms": 24.5,
    "latency_category": "fast",
    "error_code": null,
    "summary": "Resolved 1 A record for example.com in 24.5 ms (TTL 3600s, standard).",
    "notes": [
      "Standard TTL (301s-3600s): balances DNS cache efficiency and update agility."
    ]
  },
  "history_id": 1
}
```

**DNS Error Response (`404`, `422`, `504`, `502`):**

DNS failures are analyzed, persisted to `lookup_history`, and returned with structured details and `history_id`:

- `404 Not Found`: `NXDOMAIN` (domain does not exist)
- `422 Unprocessable Entity`: `NO_ANSWER` (domain exists, no records of the requested type)
- `504 Gateway Timeout`: `TIMEOUT` (resolver query timed out)
- `502 Bad Gateway`: `NO_NAMESERVERS` or `DNS_ERROR` (upstream resolver or configuration failure)

```json
{
  "status": "error",
  "message": "Domain 'missing.example' does not exist (NXDOMAIN).",
  "error": {
    "code": "NXDOMAIN",
    "message": "Domain 'missing.example' does not exist (NXDOMAIN)."
  },
  "query": {
    "domain": "missing.example",
    "record_type": "A",
    "resolver": "8.8.8.8",
    "resolver_source": "custom",
    "nameservers": ["8.8.8.8"],
    "timeout": 5.0
  },
  "response_time_ms": 18.2,
  "records": [],
  "analysis": {
    "status": "error",
    "domain": "missing.example",
    "record_type": "A",
    "resolver": "8.8.8.8",
    "record_count": 0,
    "min_ttl": null,
    "max_ttl": null,
    "ttl_category": "unavailable",
    "response_time_ms": 18.2,
    "latency_category": "fast",
    "error_code": "NXDOMAIN",
    "summary": "DNS A lookup for missing.example failed with NXDOMAIN in 18.2 ms.",
    "notes": [
      "Domain name does not exist in DNS (NXDOMAIN); check spelling or DNS zone delegation.",
      "Resolver detail: Domain 'missing.example' does not exist (NXDOMAIN)."
    ]
  },
  "history_id": 2
}
```

**Request & Storage Error Responses:**

- `400 Bad Request`: Malformed/non-object JSON body, missing `domain`, or invalid `domain`, `record_type`, `resolver`, or `timeout`.
- `500 Internal Server Error`: Unexpected SQLite persistence failure (`{"status": "error", "message": "Failed to save DNS lookup history."}`).

---

## 3. Resolver Comparison

### `POST /api/compare`

Queries multiple DNS resolvers concurrently for the same domain and record type, returning ordered per-resolver results, latency, error details, and an answer-consistency summary.

**Status:** Implemented.

**Request Body:**

```json
{
  "domain": "example.com",
  "record_type": "A",
  "resolvers": ["1.1.1.1", "8.8.8.8", "9.9.9.9"],
  "timeout": 5.0
}
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `domain` | `string` | Yes | Domain name to query. |
| `record_type` | `string` | No | DNS record type (`A`, `AAAA`, `MX`, `NS`, `TXT`, `CNAME`, `SOA`). Defaults to `"A"` when omitted or `null`. |
| `resolvers` | `string[]` | No | Non-empty list of IPv4/IPv6 resolver addresses. Defaults to Cloudflare (`1.1.1.1`), Google (`8.8.8.8`), and Quad9 (`9.9.9.9`) when omitted or `null`. |
| `timeout` | `number` | No | Positive per-resolver timeout in seconds. Defaults to `DNS_TIMEOUT` (`5.0` by default). |

**Success / Comparison Response (`200 OK`):**

```json
{
  "status": "success",
  "query": {
    "domain": "example.com",
    "record_type": "A",
    "resolvers": ["1.1.1.1", "8.8.8.8", "9.9.9.9"],
    "timeout": 5.0
  },
  "results": [
    {
      "name": "Cloudflare",
      "resolver": "1.1.1.1",
      "status": "success",
      "response_time_ms": 14.2,
      "ttl": 3600,
      "record_count": 1,
      "records": [
        {
          "type": "A",
          "value": "93.184.216.34",
          "ttl": 3600
        }
      ],
      "error": null
    },
    {
      "name": "Google",
      "resolver": "8.8.8.8",
      "status": "success",
      "response_time_ms": 21.8,
      "ttl": 3600,
      "record_count": 1,
      "records": [
        {
          "type": "A",
          "value": "93.184.216.34",
          "ttl": 3600
        }
      ],
      "error": null
    },
    {
      "name": "Quad9",
      "resolver": "9.9.9.9",
      "status": "success",
      "response_time_ms": 18.4,
      "ttl": 3600,
      "record_count": 1,
      "records": [
        {
          "type": "A",
          "value": "93.184.216.34",
          "ttl": 3600
        }
      ],
      "error": null
    }
  ],
  "summary": {
    "total_resolvers": 3,
    "successful_resolvers": 3,
    "failed_resolvers": 0,
    "consistent_answers": true,
    "fastest_resolver": "1.1.1.1"
  }
}
```

**Notes on Comparison Outcome Behavior:**

- **Partial failure**: If some resolvers succeed and others fail (`status: "error"` with `error: {"code", "message"}` inside `results[]`), the endpoint returns `200 OK` with top-level `"status": "success"`, `consistent_answers: false`, and `fastest_resolver` chosen from successful resolvers.
- **All resolvers failing**: If all resolvers fail DNS resolution (e.g., `NXDOMAIN` or `TIMEOUT` across all resolvers), the endpoint still returns `200 OK` with top-level `"status": "error"`, `successful_resolvers: 0`, `consistent_answers: false`, and `fastest_resolver: null`, because a DNS failure is a valid comparison outcome rather than an invalid client request.
- **`consistent_answers`**: `true` only when all resolvers succeed and return the same set of record values.

**Error Responses:**

- `400 Bad Request`: Malformed/non-object JSON body, missing `domain`, or invalid `domain`, `record_type`, `resolvers`, or `timeout`.

---

## 4. Lookup History List

### `GET /api/history`

Retrieves previously saved DNS lookups from local SQLite storage, ordered newest first (`created_at DESC, id DESC`).

**Status:** Implemented.

**Optional Query Parameters:**

- `limit` (`integer`, default `50`): Positive integer specifying the maximum number of entries to return.
- `domain` (`string`): Non-empty domain name used to filter matching history entries.

**Success Response (`200 OK`):**

```json
{
  "status": "success",
  "count": 1,
  "items": [
    {
      "id": 1,
      "domain": "example.com",
      "record_type": "A",
      "resolver": "8.8.8.8",
      "response_time_ms": 24.5,
      "created_at": "2026-12-09T17:00:00Z"
    }
  ]
}
```

**Error Responses:**

- `400 Bad Request`: Non-integer or non-positive `limit` (e.g., `0`, `-1`, `"abc"`), or empty/whitespace `domain` query parameter.

---

## 5. Single History Entry

### `GET /api/history/<int:entry_id>`

Retrieves the full stored payload for a specific DNS lookup by its positive integer ID, including decoded `records`, `analysis`, and `error`.

**Status:** Implemented.

**Path Parameter:**

- `entry_id` (`integer`): Primary key of the lookup history record (positive integer).

**Success Response (`200 OK`):**

```json
{
  "status": "success",
  "item": {
    "id": 1,
    "domain": "example.com",
    "record_type": "A",
    "resolver": "8.8.8.8",
    "status": "success",
    "response_time_ms": 24.5,
    "record_count": 1,
    "records": [
      {
        "type": "A",
        "value": "93.184.216.34",
        "ttl": 3600
      }
    ],
    "analysis": {
      "status": "success",
      "domain": "example.com",
      "record_type": "A",
      "resolver": "8.8.8.8",
      "record_count": 1,
      "min_ttl": 3600,
      "max_ttl": 3600,
      "ttl_category": "standard",
      "response_time_ms": 24.5,
      "latency_category": "fast",
      "error_code": null,
      "summary": "Resolved 1 A record for example.com in 24.5 ms (TTL 3600s, standard).",
      "notes": [
        "Standard TTL (301s-3600s): balances DNS cache efficiency and update agility."
      ]
    },
    "error": null,
    "created_at": "2026-12-09T17:00:00Z"
  }
}
```

**Error Responses:**

- `400 Bad Request`: `entry_id <= 0` (e.g., `/api/history/0`).
- `404 Not Found`: No history entry exists with the requested ID, or non-integer/negative path segment rejected by Flask's `<int:entry_id>` URL converter.

---

## Standard Error Format

JSON error responses returned by API handlers follow a consistent structure:

```json
{
  "status": "error",
  "message": "Human-readable explanation of the error."
}
```
