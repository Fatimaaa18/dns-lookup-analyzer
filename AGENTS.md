# AGENTS.md

Guidelines for coding agents and contributors working in **DNS Lookup and Analysis Tool**.

## Project Overview

- **Backend**: Python + Flask (`backend/`), `dnspython` for DNS resolution, SQLite for local lookup history.
- **Frontend**: Plain HTML, CSS, and JavaScript (`frontend/`) served alongside or consuming the Flask API.
- **Tests**: `pytest` suite under `tests/`.
- **Docs**: Architecture, API contract, networking concepts, and contribution guidelines under `docs/`.

## Architecture & Conventions

- Keep modules focused and beginner-friendly:
  - `backend/app.py`: Flask app factory, configuration loading, blueprint registration, and `/api/health`.
  - `backend/routes/`: HTTP route handlers only; delegate business logic to backend service modules.
  - `backend/dns_lookup.py`: Core `dnspython` query logic.
  - `backend/dns_analysis.py`: TTL, record, and networking analysis helpers.
  - `backend/resolver_comparison.py`: Multi-resolver comparison logic.
  - `backend/database.py` & `backend/history.py`: SQLite connection/schema setup and history persistence.
- Follow [docs/API_CONTRACT.md](docs/API_CONTRACT.md) for all API request and response schemas.
- Do not add paid external APIs or unnecessary third-party dependencies.
- Never return mock/fake DNS results in production endpoints; handle resolver errors and timeouts explicitly.

## Verification

- Run tests with `.\.venv\Scripts\python.exe -m pytest -v` from the project root.
- Verify the Flask server starts and `GET /api/health` returns HTTP 200 before completing backend changes.
