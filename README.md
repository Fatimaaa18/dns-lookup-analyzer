# DNS Lookup and Analysis Tool

A Computer Networks semester project for performing live DNS queries, analyzing DNS record behavior, comparing responses across public resolvers, and storing lookup history locally.

> **Project Status:** Initial project skeleton and setup. Core DNS lookup, analysis, resolver comparison, and SQLite history features are planned for upcoming milestones.

## Planned Features

- **DNS Record Lookup**: Query `A`, `AAAA`, `MX`, `NS`, `TXT`, `CNAME`, and `SOA` records using `dnspython`.
- **DNS Response Analysis**: Inspect TTL values, response latency, authoritative vs. non-authoritative answers, and common misconfigurations.
- **Resolver Comparison**: Compare responses and query timings across resolvers (e.g., system default, `1.1.1.1`, `8.8.8.8`, `9.9.9.9`).
- **Lookup History**: Persist and retrieve past lookups using local SQLite storage.
- **Web Interface**: Lightweight HTML/CSS/JS frontend connected to the Flask REST API.

## Tech Stack

- **Backend**: Python, Flask, `dnspython`, `python-dotenv`
- **Database**: SQLite (via Python's built-in `sqlite3` module)
- **Frontend**: HTML5, CSS3, Vanilla JavaScript
- **Testing**: `pytest`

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
│   ├── script.js
│   └── assets/
├── tests/
│   ├── test_dns.py
│   ├── test_analysis.py
│   ├── test_api.py
│   └── test_database.py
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

## Setup Instructions

### 1. Clone the Repository

```bash
git clone <your-repository-url>
cd dns-lookup-analyzer
```

### 2. Create and Activate a Virtual Environment

**Windows (PowerShell):**

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

**macOS / Linux:**

```bash
python3 -m venv .venv
source .venv/bin/activate
```

### 3. Install Dependencies

```bash
pip install -r requirements.txt
```

### 4. Configure Environment Variables

Copy `.env.example` to `.env` and adjust values if needed:

```bash
cp .env.example .env
```

### 5. Run the Development Server

```bash
python -m backend.app
```

Then check the health endpoint in your browser or with `curl`:

```text
GET http://127.0.0.1:5000/api/health
```

### 6. Run Tests

```bash
pytest
```

## Planned API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check (implemented in starter) |
| `POST` | `/api/lookup` | Perform a DNS lookup for a domain and record type |
| `POST` | `/api/compare` | Compare DNS responses across multiple resolvers |
| `GET` | `/api/history` | List saved DNS lookup history entries |
| `GET` | `/api/history/<id>` | Retrieve a single saved lookup entry by ID |

See [docs/API_CONTRACT.md](docs/API_CONTRACT.md) for detailed request and response formats.

## Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [API Contract](docs/API_CONTRACT.md)
- [Networking Concepts](docs/NETWORKING_CONCEPTS.md)
- [Contributing Guide](docs/CONTRIBUTING.md)
