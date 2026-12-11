# Verification report — DNS Atlas 3.6.0

**Scope:** Extend the uploaded 3.5.0 integrated source with Live ALL lookup without changing backend files or API/database contracts. Implementation and mocked verification completed; actual Flask HTTP and successful external DNS acceptance remain unverified. No Git operations or deployment.

## Observed checks

| Layer | Observed result | Reproduce / evidence (under `screenshots/live-all/`) |
| --- | --- | --- |
| Uploaded baseline frontend | 104 passed, 0 failed | `npm test` on the unmodified upload; `baseline-node.log` |
| Updated frontend | 123 passed, 0 failed, 0 skipped | `cd frontend; npm test`; `frontend-regression.log` |
| Added tests | 19 cases; old Live ALL rejection expectation updated | `tests/all-lookup.test.mjs`, `tests/flask-contract.test.mjs` |
| Full backend suite | Blocked during collection: Flask missing | `python -m pytest -q`; `backend-full.log`, `flask-install.log` |
| Backend non-Flask subset | 199 passed, 0 failed | `python -m pytest -q --ignore=tests/test_api.py`; `backend-subset.log` |
| Backend service + SQLite + frontend adapter | 18 checks passed using mocked DNS and temporary DB | `python integration/verify_service_contract.py`; `service-contract.log` |
| Real Flask HTTP integration | Blocked on missing Flask import | `python integration/verify_flask_http.py`; `flask-http-attempt.log` |
| Genuine external DNS probe | example.com A: TIMEOUT, 0 records, 2107.82 ms | `perform_dns_lookup('example.com','A',timeout=2.0)`; `external-dns-probe.json` |
| New Live ALL browser checks | 47/47 assertions passed, zero console errors/page exceptions | `python frontend/tests/verify_all_browser.py`; `browser-verification.json`, `browser-run.log` |
| Previous integration browser checks | 50/50 assertions passed, zero console errors/page exceptions | `python frontend/tests/verify_integration_browser.py`; `previous-regression/` |
| Static build and local HTTP transport | Build passed; 27/27 HTTP 200 and byte-identical files | `cd frontend; npm run build:site`; `http-static.json` |
| Backend/source preservation | See exact manifest, per-file hashes and archive verification | `source-integrity.json`, `FILES_CHANGED.md` |

The full backend suite was attempted without excluding anything, but collection failed at `tests/test_api.py`, which imports Flask. Installing Flask failed in this environment. The 199-test subset excludes only that module; its assertions are unchanged. The 18 service checks use genuine backend DNS lookup/analysis/history/compare modules, actual SQLite persistence to a temporary DB, explicitly mocked resolver DNS, and the actual frontend normalization/aggregation functions. They do not prove HTTP or successful live DNS.

## Coverage

Node: seven supported POST types and preserved full response provenance; rolling pool peaks at three, refills on settle and retains type order; mixed DNS and transport failures; NO_ANSWER; all NXDOMAIN, all timeout and all errors; unknown values and history IDs; mismatched or demo responses rejected; client versus resolver timeout; early/mid-flight cancellation and no queued dispatch after abort; independent overall monotonic elapsed timing; combined seven-group geometry and partial groups; Demo stays offline, Live Compare/ANY/invalid input rejection. Existing API, command, motion, Learn, Constellation, record utilities, sphere and Atlas Lab test suites rerun. The obsolete assertion that Live lookup ALL rejects before fetch was updated; compare ALL rejection remains tested.

Browser: Chromium 144.0.7559.96 denied navigation to localhost (`ERR_BLOCKED_BY_ADMINISTRATOR`). Both scripts used actual-source embedded rendering with explicit fetch doubles for UI assertions and reduced-motion emulation. ALL coverage includes actual request types/peak count, combined values and timing, individual disclosures, IDs, resolver metadata, analysis, escaped TXT, partial/empty/total failure, no fallback, compare restriction, pending/cancellation/retry/stale guard, Demo ALL and geometry. The rerun of the 3.5 integration browser checks covers seven single-type lookups, structured DNS and transport errors, compare, history, prior feature interactions and explicit mode switching. All 97 assertions passed, zero console errors/page exceptions. Not every historical browser suite was rerun.

| Width (px) | Live home | ALL results | Expanded metadata | Seven-group constellation |
| --- | --- | --- | --- | --- |
| 320 | Fits | Fits | Fits | No overlaps / clipping |
| 390 | Fits | Fits | Fits | No overlaps / clipping |
| 768 | Fits | Fits | Fits | No overlaps / clipping |
| 1024 | Fits | Fits | Fits | No overlaps / clipping |
| 1440 | Fits | Fits | Fits | No overlaps / clipping |

Six new screenshots in `screenshots/live-all/` and nine regression screenshots in `previous-regression/` are captured from actual rendered application with mocked API replies or labeled Demo. **The Live API label in these screenshots denotes selected application mode, not live DNS evidence.** Earlier screenshots and logs are retained as historical evidence. The local HTTP client separately retrieved all 27 generated static runtime files with byte identity; this was not Flask or browser-native ES module navigation.

## Remaining limitations / manual acceptance

- Install existing dependencies and run `python -m pytest -q`. Run `python integration/verify_flask_http.py`: real Flask HTTP with mocked DNS and temporary SQLite; updated harness asserts seven ALL types, per-type real IDs, empty/NXDOMAIN cases and multiple history entries. It is supplied but not verified here.
- Start Flask normally, check `/api/health`, choose Live ALL for a known domain, confirm returned outcomes/timing and history; try a domain with missing types and abort a batch. Repeat on an available real DNS network. Direct A resolution timed out here; do not claim successful real DNS or Flask health.
- The three-worker cap controls client requests for a batch, not server work after timeout/abort; cancelled HTTP requests already received may still persist. No synthetic aggregate history ID, retries, caching or combined-history server route was added. No load test or simultaneous multi-user server capacity claim is made.
- Native browser HTTP module loading, actual browser-to-Flask communication, real DNS across seven types, external fonts, native clipboard permissions, Firefox/Safari, screen-reader testing, physical devices and rendering performance are not verified. Offline browser tests use fallback fonts. The original Copper visual system is preserved with a targeted per-type outcome disclosure.
