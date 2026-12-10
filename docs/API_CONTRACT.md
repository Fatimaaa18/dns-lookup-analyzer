# API Contract

Base URL (local development): `http://127.0.0.1:5000`

All endpoints accept and return JSON (`Content-Type: application/json`).

---

## 1. Health Check

### `GET /api/health`

Verifies that the Flask backend is running.

**Status:** Implemented in initial setup.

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

Performs a live DNS lookup for a given domain name and record type, optionally analyzes the response, and stores the query in local SQLite history.

**Status:** Planned (currently returns `501 Not Implemented`).

**Request Body:**

```json
{
  "domain": "example.com",
  "record_type": "A",
  "resolver": "8.8.8.8"
}
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `domain` | `string` | Yes | Domain name to query (e.g., `example.com`). |
| `record_type` | `string` | No | DNS record type (`A`, `AAAA`, `MX`, `NS`, `TXT`, `CNAME`, `SOA`). Defaults to `A`. |
| `resolver` | `string` | No | Optional IPv4/IPv6 address of a custom DNS resolver. Uses system resolver when omitted. |

**Planned Success Response (`200 OK`):**

```json
{
  "status": "success",
  "query": {
    "domain": "example.com",
    "record_type": "A",
    "resolver": "8.8.8.8"
  },
  "response_time_ms": 24.5,
  "records": [
    {
      "type": "A",
      "value": "93.184.216.34",
      "ttl": 3600
    }
  ],
  "analysis": {
    "record_count": 1,
    "min_ttl": 3600,
    "max_ttl": 3600,
    "ttl_category": "standard",
    "notes": []
  },
  "history_id": 1
}
```

**Planned Error Responses:**

- `400 Bad Request`: Missing/invalid domain name or unsupported record type.
- `404 Not Found` / `422 Unprocessable Entity`: DNS `NXDOMAIN` or `NoAnswer` with structured DNS error code.
- `504 Gateway Timeout`: DNS resolver query timed out.

---

## 3. Resolver Comparison

### `POST /api/compare`

Queries multiple DNS resolvers for the same domain and record type, returning per-resolver answers, latency, and consistency comparison.

**Status:** Planned (currently returns `501 Not Implemented`).

**Request Body:**

```json
{
  "domain": "example.com",
  "record_type": "A",
  "resolvers": ["1.1.1.1", "8.8.8.8", "9.9.9.9"]
}
```

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `domain` | `string` | Yes | Domain name to query. |
| `record_type` | `string` | No | DNS record type. Defaults to `A`. |
| `resolvers` | `string[]` | No | List of resolver IP addresses. Defaults to configured public resolvers when omitted. |

**Planned Success Response (`200 OK`):**

```json
{
  "status": "success",
  "query": {
    "domain": "example.com",
    "record_type": "A"
  },
  "results": [
    {
      "resolver": "1.1.1.1",
      "status": "success",
      "response_time_ms": 14.2,
      "records": [
        {
          "value": "93.184.216.34",
          "ttl": 3600
        }
      ]
    }
  ],
  "summary": {
    "consistent_answers": true,
    "fastest_resolver": "1.1.1.1"
  }
}
```

**Planned Error Responses:**

- `400 Bad Request`: Invalid domain, record type, or resolver IP format.

---

## 4. Lookup History List

### `GET /api/history`

Retrieves previously saved DNS lookups from local SQLite storage, ordered from newest to oldest.

**Status:** Planned (currently returns `501 Not Implemented`).

**Optional Query Parameters:**

- `limit` (`integer`, default `50`): Maximum number of entries to return.
- `domain` (`string`): Filter history by domain name.

**Planned Success Response (`200 OK`):**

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

---

## 5. Single History Entry

### `GET /api/history/<id>`

Retrieves the full stored payload for a specific DNS lookup by its integer ID.

**Status:** Planned (currently returns `501 Not Implemented`).

**Path Parameter:**

- `id` (`integer`): Primary key of the lookup history record.

**Planned Success Response (`200 OK`):**

```json
{
  "status": "success",
  "item": {
    "id": 1,
    "domain": "example.com",
    "record_type": "A",
    "resolver": "8.8.8.8",
    "response_time_ms": 24.5,
    "records": [
      {
        "type": "A",
        "value": "93.184.216.34",
        "ttl": 3600
      }
    ],
    "analysis": {
      "record_count": 1,
      "min_ttl": 3600,
      "max_ttl": 3600,
      "ttl_category": "standard",
      "notes": []
    },
    "created_at": "2026-12-09T17:00:00Z"
  }
}
```

**Planned Error Responses:**

- `404 Not Found`: No history entry exists with the requested `id`.

---

## Standard Error Format

All error responses follow a consistent structure:

```json
{
  "status": "error",
  "message": "Human-readable explanation of the error."
}
```
