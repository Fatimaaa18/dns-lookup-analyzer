# Contributing Guide

Thank you for contributing to the **DNS Lookup and Analysis Tool**.

## Development Workflow

1. Create a local virtual environment and install dependencies from `requirements.txt`.
2. Create a feature branch for your work (for example, `feature/dns-lookup` or `feature/history-db`).
3. Keep changes focused on a single module or feature.
4. Follow the schemas in [API_CONTRACT.md](API_CONTRACT.md) so backend and frontend stay aligned.
5. Add or update unit tests in `tests/` and run `.\.venv\Scripts\python.exe -m pytest -v` before opening a pull request.

## Code Style Guidelines

- **Python**: Follow PEP 8 naming and formatting conventions, add clear docstrings to functions, and keep functions concise.
- **JavaScript / HTML / CSS**: Keep code vanilla, readable, and modular without adding heavy frameworks.
- **No Fake Data**: Never hardcode fake DNS responses in production modules. Use `unittest.mock` inside `tests/` when testing offline behavior.
- **Configuration**: Store local overrides in `.env` (never commit `.env` or `.db` files).

## Running Checks Locally

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
