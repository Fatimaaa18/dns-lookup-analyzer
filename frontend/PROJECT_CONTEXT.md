# DNS Atlas project context — 3.6.0

A computer networks educational and diagnostic tool: Copper Edition frontend (HTML/CSS/JS, Canvas/SVG) and the supplied Flask/dnspython/SQLite backend. The uploaded integrated 3.5.0 snapshot is the immediate baseline. Existing runtime backend files, backend docs and tests are byte-identical.

## Application boundaries

- `config.js`: same-origin API, Live default, explicit demonstration switch.
- `api.js`: transport and normalization; endpoint-specific validated structured DNS failures; no implicit fallback; delegates live ALL to the bounded aggregation module. API response metadata retained; no synthetic missing fields.
- `all-lookup.js`: single-worker request queue, per-type normalized outcomes, aggregate status and monotonic browser elapsed time; parent AbortSignal cancels children and prevents new dispatch. No combined history write or ID.
- `record-utils.js`: MX exact RDATA and priority, formatted SOA parsing, record comparison.
- `fixtures.js`: isolated illustrative data; dedicated seven-type sample.
- `script.js`, `index.html`, `style.css`: controller, controls, semantic status/metadata, history/analysis/compare presentation. Existing routing, motion ownership and cancellation retained.
- `constellation-model.js`, `constellation.js`: logical response grouping; seven-sector geometry, keyboard-accessible nodes and inspectors. Not physical or geographic topology.
- `sphere.js`, `motion.js`, `lookup-motion.js`, `cinematic.css`, `learn.js`, `ttl-model.js`, `ttl-lab.js`, `command-model.js`, `command-palette.js` and related styles: prior feature modules preserved.
- `backend/app.py`: serves frontend plus registered API routes; existing DNS lookup, analysis, history and resolver comparison modules own actual DNS and persistence.
- `integration/`: explicit test-only DNS double, generated service contract check, optional real Flask HTTP acceptance harness, temporary databases. Not production code.

No new runtime packages or backend modifications. Live ALL aggregation is implemented under the existing single-type API contract; Live Compare remains single-type. See API_COMPATIBILITY.md. Test-only fixtures are not used at runtime. Local browser HTTP and Flask acceptance remain limited in the execution environment. Prior documentation is preserved under references/phase-3.4.0/ and references/phase-3.5.0/.
