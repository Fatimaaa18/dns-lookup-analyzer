# DNS ATLAS — Phase 02 · Final polish 2.0.2

**Beyond the Domain.** A buildless, framework-free frontend for DNS lookup, analysis, resolver comparison, history and an educational resolution diagram. Uses semantic HTML, CSS, ES modules, SVG and Canvas. No DNS engine, Flask application or database is included.

Phase 02 refines the existing Phase 01 application in place. The [approved composite mockup](./references/approved-mockup.webp) was inspected and informs the oceanic lighting, sculptural sphere, integrated search surface, denser technical interfaces and illuminated learning diagram. Existing API adapters, explicit demonstration mode and functional flows remain the foundation. The frontend has **35 passing automated tests** and a completed Chromium acceptance pass, including independent 320/390/768/1024/1440px viewport checks. Findings, screenshot links and publication status are recorded in [PROGRESS.md](./PROGRESS.md) and [VERIFICATION.md](./VERIFICATION.md).

## Maintenance update 2.0.2

The approved 2.0.1 visual treatment is retained. A CSS specificity correction ensures the Analyze arrow stays still under reduced motion, including on precise-pointer devices. This is the only runtime edit in 2.0.2; the application JavaScript, API adapters and 35 existing tests are unchanged. Regression tests and populated responsive checks were rerun on 10 December 2026. See VERIFICATION.md for evidence and the distinction between browser checks and reduced-motion source/unit coverage.

## Final polish 2.0.1

This focused refinement preserves the approved Phase 02 composition and working modules. It adds a more defined silver rim, finer contours and depth-sensitive particles to the existing sphere; slightly stronger directional lighting; clearer technical text and metric hierarchy; precise Analyze focus/hover feedback; a restrained accent on the computed fastest successful resolver; and tangent-aligned educational packets that fade at node boundaries. No new runtime dependency or feature was added.

The Canvas lifecycle now also stops scheduling frames for zero-size canvases when IntersectionObserver is unavailable and resumes after a positive resize. A focused regression test covers that transition. Sphere geometry, 30fps paint limits and the 1.75 DPR cap remain unchanged. The API service, configuration, fixtures, record utilities, main application controller and shared motion module are unchanged from the approved foundation.

## Run locally

From the project root:

```bash
python3 -m http.server 8080 --directory frontend
```

Open **http://localhost:8080** in a modern browser. Serve over HTTP rather than opening `index.html` as a file, because JavaScript uses ES modules. No package installation or build step is required. Manrope, Inter and JetBrains Mono load through Google Fonts; local system fallbacks remain usable when fonts are unavailable.

### Sites publication copy

`frontend/` is the maintained source. The existing Sites deployment publishes the repository's `dist/` directory. Refresh that directory from the frontend before previewing or deploying; changes to the source do not update a previous publication automatically.

```bash
node frontend/scripts/build-site.mjs
python3 -m http.server 8081 --directory dist
```

Open **http://localhost:8081** to inspect the publication copy. The dependency-free helper refreshes the generated `dist/` directory with runtime files and assets only; tests, screenshots, the reference and documents stay in the source archive. Keep source edits in `frontend/`. Publishing through the existing Sites project is a separate step; preparing files does not establish that a new deployment is live. You can also run `npm run build:site` from `frontend/`.

## Files

| File | Responsibility |
| --- | --- |
| `index.html` | Semantic shell, navigation, lookup form, environment dialog and SVG icons |
| `style.css` | Retained base tokens, semantic states, form behavior and responsive table layouts |
| `cinematic.css` | Phase 02 visual layer: directional atmosphere, composition, surfaces, typography and responsive refinements |
| `scripts/build-site.mjs` | Dependency-free preparation of the existing Sites publication directory |
| `script.js` | View routing, input handling, results, analysis, comparison and history rendering |
| `motion.js` | Cancellable view/data reveals, navigation indicator, disclosure transitions, copy feedback and precise-pointer magnetism |
| `config.js` | API origin, initial mode and request timeout |
| `api.js` | Validation, HTTP requests, cancellation, errors and isolated response adapters |
| `record-utils.js` | Preserves MX priority when copying; compares DNS answers with canonical names/IPv6, excluding TTL differences |
| `fixtures.js` | Explicit sample responses and temporary demonstration history |
| `sphere.js` | Shaded Canvas sculpture, projected contours/particles, orbit occlusion, inertial cursor response and lifecycle management |
| `learn.js`, `learn.css` | Illuminated educational SVG, responsive node projection, stage controls and conceptual playback |
| `assets/` | Identity artwork, small grain tile and dimensional static network fallback |
| `tests/*.test.mjs` | 35 Node tests for API/data boundaries and focused motion, sphere and lesson lifecycle contracts |
| `tests/responsive.html` | Development harness with independent 320/390/768/1024/1440 px iframe viewports |
| `PROJECT_CONTEXT.md` | Architecture, invariants, module ownership and continuation guidance |
| `DESIGN_SYSTEM.md` | Visual reference decisions, palette, components and motion conventions |
| `PROGRESS.md`, `VERIFICATION.md` | Implementation status, observed browser results, screenshot links and publication status |
| `screenshots/`, `references/` | Phase 02 interface captures and the approved visual reference |

Styles load in the order `style.css` → `learn.css` → `cinematic.css`. The final visual layer deliberately leaves API normalization and query state handling in their existing modules.

## Demonstration mode

The default mode is **demo**. Every DNS record, resolver time and history entry in this mode is illustrative. No DNS requests are sent. Fixtures return immediately; there is no artificial lookup delay. Any other valid domain receives a clearly labeled sample response, never a claim about that domain’s real records.

| Enter this domain | Scenario |
| --- | --- |
| `example.com` | Nine records with **All** selected; CNAME has no records |
| `example.org` | Alternate IPv4/IPv6 sample values |
| `atlas.test` | Eleven records with **All** selected, including CNAME and a long TXT value; A/All comparisons include a deliberate Quad9 response difference |
| `empty.test` | Completed query with no matching records |
| `missing.test` | Domain does not exist: NXDOMAIN |
| `timeout.test` | DNS resolver timeout; no fabricated duration |
| `failure.test` | DNS resolver failure: SERVFAIL |

Demo history starts with five sample entries, then adds lookups in this tab’s memory, up to 100 entries. Reloading restores the seed history. It uses no browser database or persistent local storage. Live history comes from Flask endpoints.

## Controls

- **Lookup:** enter a domain only, choose A/AAAA/MX/NS/CNAME/TXT/All, then Analyze. Inputs accept normalized internationalized names and an optional trailing dot; URLs, ports, IP literals and invalid labels are rejected.
- **Results:** filter record types, expand record details, copy values, switch to Analysis, compare resolvers or begin a new lookup. Long TXT and IPv6 values wrap.
- **Compare:** run the same domain/type against the three returned resolver responses. Durations and record differences come from returned data. Fastest labels only consider successful responses with reported timings.
- **History:** search by domain, filter by status, refresh and retrieve an existing response. Dates use the browser’s local timezone.
- **Learn:** select a stage, advance, play/pause or restart the conceptual resolution path. This is an educational simulation, not an observed lookup trace.
- **Environment:** the header’s mode control switches explicitly between demonstration and live API modes; Test connection calls the configured health endpoint.

Keyboard controls, visible focus, form labels and reduced-motion support are provided. The sphere pauses offscreen and in hidden tabs, caps device pixel ratio, and has a static SVG fallback. Learn playback pauses when hidden. No external animation library is required.

The network sphere and its moving packets are abstract artwork. The actual request-loading graphic indicates that a response is awaited; it does not display or infer activity at root, TLD or authoritative servers. Learn is the separately labeled educational sequence. Reduced motion keeps the sphere still and removes travelling lesson packets while retaining all controls.

## Development checks

From the project root, with Node.js 18 or newer:

```bash
node --test frontend/tests/*.test.mjs
```

Alternatively run `npm test` from `frontend/`; no package installation is needed. At the final polish 2.0.1 checkpoint the full suite reports **35 passed, 0 failed**. The seven motion tests, five sphere tests and four lesson tests exercise cancellation, lifecycle, reduced motion and truthful routing with browser API fakes. They do not establish pixel accuracy, real-device frame rates or browser accessibility conformance.

Open **http://localhost:8080/tests/responsive.html** with the local server running to inspect layouts and interactions at fixed CSS viewport widths. The harness is development tooling, not a product view. The Phase 02 and final polish Chromium passes verified no horizontal page overflow for the populated `atlas.test` All-records dashboard and All-records comparison at all five widths. The nominal 1024×768 laptop frame kept the full search form within its measured 1012×766 content viewport. At 320px, Learn's five-stage projection settled to equal client and scroll widths of 308px, with its authoritative stage readable and selectable.

Browser checks also covered invalid/empty input, successful and failed demonstrations, record expansion and actual MX copying verified by pasting into the UI, result-tab keyboard navigation, resolver differences/ranking, history filtering/retrieval and explicit live API failures. [PROGRESS.md](./PROGRESS.md) records the measured details and screenshot manifest. Firefox, Safari, screen-reader/assistive-technology and physical-device performance testing were not performed. Hidden-tab, system reduced-motion and failed-Canvas behavior have targeted unit coverage; those operating-system/browser conditions were not exercised through the browser UI.

## Flask integration

Edit `config.js`, or define `window.DNS_ATLAS_CONFIG` before it loads:

```js
window.DNS_ATLAS_CONFIG = {
  mode: 'live',             // 'demo' is the default
  apiBaseUrl: '',            // same origin; alternatively 'http://127.0.0.1:5000'
  requestTimeoutMs: 10000
};
```

The origin is configured in source, not entered by the user. Request configuration is centralized in `api.js`. Explicit mode changes never cause an automatic fallback: a live network, timeout, HTTP or schema failure remains an error.

| Endpoint | Request | Expected content |
| --- | --- | --- |
| `POST /api/lookup` | `{"domain":"example.com","record_type":"ALL"}` | Lookup response |
| `POST /api/compare` | Same fields; type defaults to `A` | `results` array containing resolver responses |
| `GET /api/history` | No query parameters currently | History array or `{ "history": [...] }` |
| `GET /api/history/{id}` | URL-encoded history ID | Complete saved lookup response |
| `GET /api/health` | No body | String `status`, e.g. `{"status":"ok"}`, or boolean `healthy` |

`ALL` denotes the six supported record types, not an assumption that the backend uses DNS `ANY`. Requests send `Accept: application/json`; POST requests also send `Content-Type: application/json`.

### Proposed wire format

These are integration examples, not a confirmed backend contract. Adapt `normalizeLookup`, `normalizeCompare`, `normalizeHistory` and `normalizeHealth` in `api.js` when the schema is finalized.

```json
{
  "id": "lookup-123",
  "domain": "example.com",
  "record_type": "A",
  "status": "success",
  "duration_ms": 24.6,
  "resolver": { "name": "Cloudflare DNS", "address": "1.1.1.1" },
  "queried_at": "2026-12-09T09:24:00Z",
  "records": [
    { "id": "rr-1", "type": "A", "name": "example.com", "value": "192.0.2.10", "ttl": 300, "priority": null }
  ],
  "record_status": { "A": { "status": "success" } }
}
```

A comparison wraps the same per-resolver `status`, `duration_ms` and `records` fields inside `results`, with each entry carrying `id`, `name` and `address`; the outer object carries `domain`, `record_type` and `queried_at`. History entries need `id`, `domain`, `record_type`, `queried_at`, `status`, and optional `record_count`/`duration_ms`. History details return the full lookup shape above.

### Normalized UI contract

- Lookup: `{ id, domain, recordType, status, durationMs, resolver, queriedAt, records, recordStatus, isDemo, message }`.
- Record: `{ id, type, name, value, ttl, priority }`; unavailable numeric metadata remains `null`.
- Comparison: `{ domain, recordType, queriedAt, isDemo, results }`; each result contains resolver identity, status, duration, records and message.
- History: array of `{ id, domain, recordType, queriedAt, status, recordCount, durationMs, isDemo }`.
- API health: an object retaining backend metadata and a `status` string; `healthy` booleans normalize to `healthy`/`unhealthy`. It describes service availability, not domain health.
- Query statuses: `success`, `partial`, `no_records`, `nxdomain`, `timeout`, `error`. Type-level states additionally support `not_queried` and `unknown`.
- Local fixtures always carry `isDemo: true`. Explicit backend markers `isDemo: true`, `is_demo: true` or `data_source: 'demo'` preserve the demonstration label even in live mode. Unsupported response formats raise `invalid_response`.

Missing records are distinguished from failed queries. Unknown TTLs and durations remain unavailable, never zero. TTL charts summarize returned values, without judging them as healthy or unhealthy. Timings describe a single query, not overall reliability. The interface infers no cache hits, actual resolution path or DNS health score. API service health is separate from domain health.

### Origins and credentials

Prefer serving the frontend and `/api` from the same origin, or use a reverse proxy. Fetch currently uses `credentials: 'same-origin'`: same-origin cookies are included, cross-origin cookies are not. A separate Flask origin must allow the frontend’s origin, JSON POST preflights and required methods through CORS. HTTPS pages need an HTTPS API to avoid mixed-content blocking. If cross-origin cookie authentication is required, coordinate credentials, explicit origins, cookie attributes and CSRF protection before changing the service. Do not put API secrets in frontend configuration.

## Backend decisions to confirm

1. Final JSON schema, HTTP error format and DNS status mapping, including partial failures. Non-2xx HTTP responses currently raise API errors before normalization.
2. Whether durations measure DNS work only or the complete server request; measurement units, missing values and resolver timeout semantics.
3. Stable resolver identifiers/addresses and which server actually answered each lookup or comparison.
4. Per-type status reporting for All, absent records versus failed types, TTL units, CNAME chains and TXT chunk serialization.
5. Persistent history IDs, ownership, timestamp timezone, pagination, server-side filters, retention and deletion policy. Current frontend filtering covers the returned history page only.
6. `/api/health` status vocabulary and what availability it checks; a future DNS health feature would need its own specified contract.
7. Authentication, CORS, cookies/CSRF, rate limits, server-side validation and safe error messages. Client validation is not a backend security boundary.

## Scope

Phase 02 supplies an in-place visual and motion refinement of the frontend module. The approved mockup has now been inspected; unsupported mockup elements such as a DNS health score, geography, fixed resolver rankings or an observed multi-server lookup trace are not implemented. Backend DNS execution, durable SQLite history and the final JSON contract remain separate integration work.

**Final polish 2.0.2 published successfully:** the existing private [DNS Atlas site](https://dns-atlas-beyond-domain.abubakar-sha-1198.chatgpt.site/) has been updated. Exact publication evidence is recorded in [PROGRESS.md](./PROGRESS.md) and [RELEASE.json](./RELEASE.json). The updated source archive includes the approved reference and eight browser captures (seven from the polish release and one maintenance verification). The existing site keeps its owner-private audience and ChatGPT sign-in gate; authenticated production interaction is not claimed.
