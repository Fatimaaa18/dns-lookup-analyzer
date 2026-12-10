# Architecture Overview

This document describes the planned modular architecture for the **DNS Lookup and Analysis Tool**.

## High-Level Flow

```text
Browser (frontend/)
   │  HTTP / JSON
   ▼
Flask App (backend/app.py + backend/routes/)
   ├──► DNS Lookup Service (backend/dns_lookup.py via dnspython)
   ├──► DNS Analysis Engine (backend/dns_analysis.py)
   ├──► Resolver Comparison (backend/resolver_comparison.py)
   └──► History & Persistence (backend/history.py + backend/database.py -> SQLite)
```

## Component Responsibilities

### 1. Frontend (`frontend/`)

- `index.html`: User interface for submitting domain queries, selecting record types, viewing resolver comparisons, and browsing history.
- `style.css`: Layout and styling without external CSS frameworks.
- `script.js`: Calls the Flask REST API via `fetch()` and renders returned JSON data.
- `assets/`: Static images, icons, or diagrams used by the UI.

### 2. Flask API Layer (`backend/app.py`, `backend/routes/`)

- `app.py`: Initializes the Flask application, loads environment variables, registers blueprints, serves the frontend, and exposes `/api/health`.
- `routes/lookup_routes.py`: Handles `POST /api/lookup`.
- `routes/analysis_routes.py`: Handles `POST /api/compare`.
- `routes/history_routes.py`: Handles `GET /api/history` and `GET /api/history/<id>`.

### 3. Core Services (`backend/`)

- `dns_lookup.py`: Uses `dnspython` (`dns.resolver`) to query live DNS records (`A`, `AAAA`, `MX`, `NS`, `TXT`, `CNAME`, `SOA`), measure response latency, and handle DNS exceptions (`NXDOMAIN`, `NoAnswer`, `Timeout`).
- `dns_analysis.py`: Evaluates TTL lengths, caching implications, record presence/structure, and basic diagnostics.
- `resolver_comparison.py`: Queries the same domain across multiple DNS resolvers (e.g., `1.1.1.1`, `8.8.8.8`, `9.9.9.9`) to compare answers and response times.

### 4. Local Storage (`backend/database.py`, `backend/history.py`)

- `database.py`: Manages SQLite connections and table initialization (`lookup_history`).
- `history.py`: Provides helper functions to insert and query lookup records safely using parameterized SQL queries.

### 5. Testing (`tests/`)

- Unit and integration tests built with `pytest` to verify DNS parsing, analysis rules, SQLite persistence, and Flask HTTP endpoints.
