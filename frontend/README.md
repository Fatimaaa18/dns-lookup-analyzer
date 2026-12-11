# DNS Atlas 3.6.0 — Copper Edition

Live ALL aggregation on the uploaded integrated 3.5.0 frontend. All earlier visual and educational features are retained. This is vanilla HTML/CSS/JavaScript, SVG and Canvas; no new runtime dependencies.

## Live startup

Use the integrated project archive for Live mode. From the extracted project root (not `frontend/`), on Windows:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m backend.app
```

Open http://127.0.0.1:5000/. Flask serves this directory; `config.js` defaults to `mode: 'live'`, `apiBaseUrl: ''` (same origin), and a 10-second client request deadline. The unmodified Flask DNS timeout defaults to 5 seconds. No PowerShell venv activation is required. See the integrated root README for DB isolation and backend tests.

## Frontend-only preview

The separate frontend archive contains this directory and all its documentation/tests. From `frontend/` run either `python -m http.server 8085` or `npx.cmd --yes http-server . -p 8085 -c-1`, then open http://localhost:8085/. Select **Demonstration** using the data-environment dialog because a static server is not a Flask API. Don't open `index.html` directly as a file; ES modules require HTTP. A Live request against a static server will report an API failure, not demo records. For live operation copy this `frontend/` directory into the matching Flask project and serve via Flask.

- Live lookup and comparison default to A and support A, AAAA, MX, NS, TXT, CNAME and SOA (one type per request). Live ALL is enabled for lookup only, with at most three concurrent single-type requests. No ALL or ANY is transmitted. Demo ALL remains fully available. The combined view reports browser elapsed time, distinct per-type resolver timings, statuses, analysis metadata and history IDs. `seven.atlas.test` exercises all seven groups; `atlas.test` retains the eleven-record sample.
- Lookup response records without owners show Not reported. MX preference is not duplicated; the exact returned RDATA is preserved. SOA fields appear in record expansion and Constellation inspector. TTL analysis treats SOA minimum separately from record TTL.
- History list status and count are unavailable from the backend; opening an entry retrieves its detail. Status filters match known values only; no per-row background fetches. A Live ALL lookup can produce seven distinct history entries; there is no synthetic aggregate ID or aggregate persistence.
- Ctrl+K/Cmd+K opens Command Palette; it routes through the same application controller. Cinematic pending states follow the actual asynchronous request. Atlas Lab remains a simulation, never a live DNS cache measurement.

## Frontend tests and static build

Node 18+, from `frontend/`:

```bash
npm test
npm run build:site
```

All 104 tests passed on the uploaded 3.5.0 baseline; 123 tests passed after the update (19 new aggregation tests; the obsolete Live ALL rejection expectation updated). The optional build prepares a runtime-only `../dist/` directory, not a deployment. `python tests/verify_all_browser.py` and `python tests/verify_integration_browser.py` use Python Playwright and Chromium (set `CHROMIUM_PATH` if necessary). It probes local HTTP navigation, then uses actual-source embedded rendering with contract-shaped API doubles for reproducible browser checks. Older browser tools remain historical/regression harnesses; their fixtures can be explicitly set to demo. See VERIFICATION for actual reruns and limitations. Run historical harnesses in a disposable copy to retain prior screenshots.

[API compatibility report](API_COMPATIBILITY.md) · [Backend handoff](BACKEND_HANDOFF.md) · [Verification](VERIFICATION.md) · [Viva guide](VIVA_GUIDE.md) · [Exact changes](FILES_CHANGED.md).

The 3.4.0 and 3.5.0 documentation is preserved in the respective `references/phase-*/` directories. The previous approved design system and component architecture remain the baseline.
