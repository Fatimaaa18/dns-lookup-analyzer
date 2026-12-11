# DNS Lookup and Analysis Tool

A Computer Networks semester project for performing live DNS queries, analyzing DNS record behavior, comparing responses across public resolvers, and storing lookup history locally in SQLite.

> **Project Status:** Core backend services (`dns_lookup`, `dns_analysis`, `resolver_comparison`, `database`, `history`), all five Flask REST API endpoints, and automated `pytest` tests are implemented. The modular `frontend/` web interface (`DNS Atlas`) is served by Flask and includes both Demonstration mode and Live API mode.

## Implemented Features

- **DNS Record Lookup**: Queries live `A`, `AAAA`, `MX`, `NS`, `TXT`, `CNAME`, and `SOA` records using `dnspython`, supporting custom IPv4/IPv6 resolvers or the system default resolver, configurable timeouts, millisecond latency timing, and explicit handling of `NXDOMAIN`, `NoAnswer`, `NoNameservers`, `Timeout`, and other DNS exceptions.
- **DNS Response Analysis**: Summarizes record counts, minimum/maximum TTLs, TTL caching categories (`very_short`, `short`, `standard`, `long`, `very_long`, `unavailable`), latency categories (`fast`, `moderate`, `slow`, `very_slow`, `unknown`), error troubleshooting guidance, and record-type insights (multi-record load balancing, private/special-use IP detection, MX/NS redundancy, null MX, SPF/DMARC/DKIM/verification TXT detection, CNAME hops, and SOA authority details).
- **Resolver Comparison**: Concurrently queries Cloudflare (`1.1.1.1`), Google (`8.8.8.8`), and Quad9 (`9.9.9.9`)—or a custom non-empty list of IPv4/IPv6 resolvers—preserving input order, isolating per-resolver errors, checking answer consistency, and identifying the fastest successful resolver.
- **SQLite Initialization & Lookup History**: Automatically initializes the `lookup_history` SQLite table and indexes on application startup, automatically persists both successful and failed `POST /api/lookup` queries (returning `history_id`), and exposes newest-first history listing (`GET /api/history`) with `limit` and `domain` filtering plus single-entry retrieval (`GET /api/history/<id>`).
- **Web Interface**: Vanilla HTML, CSS, and ES module JavaScript frontend (`frontend/`) served by Flask with interactive lookup, resolver comparison, history, and DNS learning views.

## Tech Stack

- **Backend**: Python, Flask, `dnspython`, `python-dotenv`
- **Database**: SQLite (via Python's built-in `sqlite3` module)
- **Frontend**: HTML5, CSS3, Vanilla ES Module JavaScript
- **Testing**: `pytest` (backend) and Node.js built-in test runner (`frontend/package.json`)

## Project Structure

```text
dns-lookup-analyzer/
├── backend/
│   ├── __init__.py
│   ├── app.py
│   ├── dns_lookup.py
│   ├── dns_analysis.py
│   ├── resolver_comparison.py
│   ├── database.py
│   ├── history.py
│   └── routes/
│       ├── __init__.py
│       ├── lookup_routes.py
│       ├── analysis_routes.py
│       └── history_routes.py
├── frontend/
│   ├── index.html
│   ├── style.css
│   ├── cinematic.css
│   ├── learn.css
│   ├── config.js
│   ├── api.js
│   ├── script.js
│   ├── fixtures.js
│   ├── learn.js
│   ├── motion.js
│   ├── record-utils.js
│   ├── sphere.js
│   ├── package.json
│   ├── assets/
│   ├── references/
│   ├── screenshots/
│   ├── scripts/
│   └── tests/
├── tests/
│   ├── test_dns.py
│   ├── test_analysis.py
│   ├── test_resolver_comparison.py
│   ├── test_database.py
│   ├── test_history.py
│   └── test_api.py
├── docs/
│   ├── ARCHITECTURE.md
│   ├── API_CONTRACT.md
│   ├── NETWORKING_CONCEPTS.md
│   └── CONTRIBUTING.md
├── .gitignore
├── .env.example
├── requirements.txt
├── AGENTS.md
└── README.md
```

## Setup Instructions (Windows PowerShell)

### 1. Clone the Repository

```powershell
git clone <your-repository-url>
cd dns-lookup-analyzer
```

### 2. Create and Activate a Virtual Environment

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

If PowerShell blocks script activation, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` first, or invoke `.\.venv\Scripts\python.exe` directly without activating.

*(macOS / Linux: `python3 -m venv .venv` and `source .venv/bin/activate`)*

### 3. Install Dependencies

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

### 4. Configure Environment Variables

Copy `.env.example` to `.env` and adjust values if needed:

```powershell
Copy-Item .env.example .env
```

| Variable | Default | Description |
| --- | --- | --- |
| `FLASK_APP` | `backend.app` | Flask application module for the `flask` CLI |
| `FLASK_DEBUG` | `1` | Enables Flask debug mode when set to `1` in `python -m backend.app` |
| `HOST` | `127.0.0.1` | Host interface bound by `python -m backend.app` |
| `PORT` | `5000` | TCP port bound by `python -m backend.app` |
| `DATABASE_PATH` | `dns_history.db` | File path for the local SQLite database |
| `DNS_TIMEOUT` | `5.0` | Default DNS query timeout in seconds |

### 5. Database Initialization & Lookup Persistence

No manual migration command is required. Calling `create_app()` automatically initializes the `lookup_history` table and indexes at `DATABASE_PATH` via `init_db()` (skipping automatic initialization of the default database when `TESTING=True` and `DATABASE_PATH` is not explicitly overridden). Every `POST /api/lookup` request automatically saves both successful and failed DNS lookups to `lookup_history` and returns the created `history_id`.

### 6. Run the Development Server

```powershell
.\.venv\Scripts\python.exe -m backend.app
```

Then verify the health endpoint in your browser or PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:5000/api/health
```

### 7. Run Tests

Run the backend test suite from the project root using `python -m pytest` (so the project root is on `sys.path`):

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check |
| `POST` | `/api/lookup` | Perform a DNS lookup, analyze the response, and save to history |
| `POST` | `/api/compare` | Compare DNS responses and latency across multiple resolvers |
| `GET` | `/api/history` | List saved DNS lookup history summaries (newest first) |
| `GET` | `/api/history/<id>` | Retrieve a single saved lookup entry with full records and analysis |

See [docs/API_CONTRACT.md](docs/API_CONTRACT.md) for exact request schemas, response payloads, and HTTP status codes.

## Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [API Contract](docs/API_CONTRACT.md)
- [Networking Concepts](docs/NETWORKING_CONCEPTS.md)
- [Contributing Guide](docs/CONTRIBUTING.md)
