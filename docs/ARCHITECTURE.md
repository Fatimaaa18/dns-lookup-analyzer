# Architecture Overview

This document describes the implemented modular architecture for the **DNS Lookup and Analysis Tool**.

## High-Level Flow

```text
Browser (frontend/: Demonstration mode [default] via fixtures.js | Live API mode via api.js)
   │  Live API mode only: HTTP / JSON (configured apiBaseUrl, or same-origin when empty)
   ▼
Flask App Factory (backend/app.py -> create_app())
   ├──► GET / and static files (frontend/)
   ├──► GET /api/health
   └──► Blueprints (backend/routes/)
          ├── POST /api/lookup (lookup_routes.py)
          │      ├──► perform_dns_lookup() (dns_lookup.py via dnspython)
          │      ├──► analyze_dns_response() (dns_analysis.py)
          │      └──► save_lookup() (history.py -> database.py -> SQLite)
          ├── POST /api/compare (analysis_routes.py)
          │      └──► compare_resolvers() (resolver_comparison.py -> perform_dns_lookup)
          └── GET /api/history & GET /api/history/<id> (history_routes.py)
                 └──► get_history() / get_history_by_id() (history.py -> database.py -> SQLite)
```

## Component Responsibilities

### 1. Frontend (`frontend/`)

- `index.html`, `style.css`, `cinematic.css`, `learn.css`: Multi-view interface (`Lookup`, `Compare`, `History`, `Learn`) served statically by Flask.
- `config.js`: Configures frontend `mode` (`demo` or `live`), `apiBaseUrl`, and `requestTimeoutMs`.
- `api.js` & `fixtures.js`: Handles validation, API requests, response normalization, and Demonstration mode sample fixtures.
- `script.js`, `record-utils.js`, `learn.js`, `motion.js`, `sphere.js`: Manages UI state, DOM rendering, educational content, and interactive sphere visuals.
- `assets/`, `references/`, `screenshots/`, `scripts/`, `tests/`, `package.json`: Static SVG assets, design references, build script, and Node-based frontend tests.

### 2. Flask Application & Initialization (`backend/app.py`, `backend/routes/`)

- `app.py`:
  - Loads `.env` via `load_dotenv()` and defines the `create_app(test_config=None)` factory.
  - Configures `DATABASE_PATH` (default `dns_history.db`) and `DNS_TIMEOUT` (default `5.0`), applying `test_config` overrides.
  - Automatically initializes the SQLite schema by calling `init_db(app.config["DATABASE_PATH"])` on app creation. When `TESTING=True` and `DATABASE_PATH` is not explicitly provided in `test_config`, schema initialization is skipped so tests do not accidentally create `dns_history.db` in the project root.
  - Avoids creating a module-level global `app = create_app()` at import time; creates `app = create_app()` inside `if __name__ == "__main__":` so `python -m backend.app` runs cleanly while test imports remain side-effect-free.
  - Registers blueprints (`lookup_bp`, `analysis_bp`, `history_bp`), serves `/` (`frontend/index.html`), and exposes `GET /api/health`.
- `routes/lookup_routes.py`: Validates JSON input for `POST /api/lookup`, invokes `perform_dns_lookup()` once, passes the result to `analyze_dns_response()`, persists both successful and failed lookups via `save_lookup()`, and returns JSON with `history_id` and appropriate HTTP status codes (`200`, `400`, `404`, `422`, `502`, `504`, or `500` on storage failure).
- `routes/analysis_routes.py`: Validates JSON input for `POST /api/compare`, calls `compare_resolvers()` once, and returns HTTP `200` with the full comparison result (or `400` on invalid request inputs).
- `routes/history_routes.py`: Parses query/path parameters for `GET /api/history` and `GET /api/history/<int:entry_id>`, delegating to `get_history()` and `get_history_by_id()`.

### 3. Core Services (`backend/`)

- `dns_lookup.py`: Validates domain names, record types (`A`, `AAAA`, `MX`, `NS`, `TXT`, `CNAME`, `SOA`), custom resolver IPs, and timeouts; queries DNS via `dnspython` (`dns.resolver.Resolver`); measures response time in milliseconds; formats returned records; and maps `NXDOMAIN`, `NoAnswer`, `NoNameservers`, `Timeout`, and `DNSException` into consistent dictionaries.
- `dns_analysis.py`: Purely analyzes the dictionary returned by `perform_dns_lookup()` without making extra DNS queries—computing TTL bounds/categories, latency categories, error guidance, and record-type insights.
- `resolver_comparison.py`: Validates inputs upfront, runs `perform_dns_lookup()` concurrently across `DEFAULT_RESOLVERS` (`1.1.1.1`, `8.8.8.8`, `9.9.9.9`) or a custom IP list using `ThreadPoolExecutor`, preserves resolver ordering, isolates per-resolver failures, and summarizes answer consistency and fastest resolver.

### 4. Local Storage (`backend/database.py`, `backend/history.py`)

- `database.py`:
  - `get_connection(db_path)` validates file/`:memory:` paths, creates missing parent directories for file paths, enables `sqlite3.Row`, and opens a `sqlite3.Connection`.
  - `init_db(db_path)` atomically creates the `lookup_history` table and two indexes (`idx_lookup_history_created_at_id` and `idx_lookup_history_domain_created_at_id`) inside an explicit `BEGIN` transaction.
- `history.py`:
  - `save_lookup()` validates fields, generates a UTC ISO-8601 `Z` timestamp when omitted, serializes `records`, `analysis`, and optional `error` as JSON, and inserts rows with parameterized SQL.
  - `get_history()` returns summary entries ordered by `created_at DESC, id DESC` with SQL `LIMIT` and optional `domain` filtering.
  - `get_history_by_id()` retrieves a single entry by `id` and deserializes `records`, `analysis`, and `error`.

### 5. Testing (`tests/`)

- `pytest` unit and integration tests in `tests/` (`test_dns.py`, `test_analysis.py`, `test_resolver_comparison.py`, `test_database.py`, `test_history.py`, `test_api.py`) using `unittest.mock` for offline DNS testing and `tmp_path` for isolated SQLite databases.
