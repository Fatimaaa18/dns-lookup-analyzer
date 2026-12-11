# DNS ATLAS — Project context

## Purpose and current phase

DNS Atlas is a professional frontend for DNS lookup, returned-record analysis, resolver comparison, search history and an educational explanation of resolution. The product name is **DNS ATLAS**, the tagline is **Beyond the Domain.**, and its visual concept is the invisible architecture of the internet.

Phase 01 established the functional frontend. Phase 02 modifies that application in place: a sculptural Canvas sphere, oceanic lighting, refined search and data surfaces, compact comparison/history views and state-aware motion. Preserve the existing semantic HTML, CSS, vanilla ES modules, SVG and Canvas architecture. There is no framework, bundler or external animation dependency.

The **2.0.1 final polish** established the current visual foundation. It strengthens text hierarchy, directional lighting, the sphere's material detail, Analyze feedback and the educational packet. It preserves the Phase 02 composition and functional foundation. `script.js`, `motion.js`, `api.js`, `config.js`, `fixtures.js` and `record-utils.js` are unchanged by that pass; no API contract, response value, ranking calculation or backend capability was added.

On **10 December 2026**, **2.0.2** ships one runtime maintenance fix in `cinematic.css`: the reduced-motion Analyze arrow selector now matches `.analyze-button:hover:not(:disabled) .button-arrow`, allowing the later override to win the cascade. The 2.0.1 polish remains intact, with no redesign, new feature, test, dependency or backend change. Publication succeeded; the exact deployment and runtime revision are recorded in RELEASE.json and PROGRESS.

The [approved composite mockup](./references/approved-mockup.webp) supplied during Phase 02 has been inspected and used in the visual review. It informs atmosphere and composition. The written functional brief remains the authority for supported data and behavior. Several elements in the mockup are intentionally excluded because the application has no supporting backend feature: a health score, geography, performance-change percentages, fixed resolver rankings and a live multi-server resolution trace. Preserve the reference with the source so future visual work has the same starting point.

Read [README.md](./README.md) for setup and the proposed API contract, [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) for visual decisions, and [PROGRESS.md](./PROGRESS.md) and [VERIFICATION.md](./VERIFICATION.md) for observed Phase 02 results, screenshot links, limits and publication status.

## Execution and publication

The maintained source is `frontend/`. Serve it over HTTP with `python3 -m http.server 8080 --directory frontend` from the repository root. Opening `index.html` directly is unsuitable for the ES-module imports. No dependency installation is required to run the site. Node.js 18+ runs its automated tests.

The existing Sites project publishes `dist/` at the repository root. It is a delivery copy of the frontend, not a second maintained implementation. Refresh it after source changes, inspect that copy and then publish through the existing deployment. Copying files, updating a preview and verifying the public deployment are distinct operations. Preserve any unrelated team files outside the frontend and its publication copy.

## Module ownership

| Concern | Owned files | Boundary to preserve |
| --- | --- | --- |
| Shell and navigation | `index.html` | Semantic landmarks, accessible forms, top navigation, icons, environment dialog and source labels |
| Base interface | `style.css` | Base tokens, functional layouts, tables, form states, focus and responsive behavior |
| Phase 02 art direction | `cinematic.css`, `assets/grain.svg` | Atmospheric lighting, editorial proportions, refined surfaces and presentation overrides |
| Application state and rendering | `script.js` | Hash routing, input handling, requests, results, analysis, comparison and history |
| Shared interface motion | `motion.js` | Cancellable presentation and interaction feedback; never owns response values or request completion |
| Service boundary | `config.js`, `api.js` | Mode/origin/timeout configuration, validation, fetch, cancellation, errors and isolated response normalization |
| DNS value handling | `record-utils.js` | Copy RDATA and canonicalize answers only when comparing them |
| Demonstration data | `fixtures.js` | Explicit illustrative responses and temporary tab-memory history |
| Signature artwork | `sphere.js`, `assets/network-fallback.svg` | Projected sculpture, rotation, cursor inertia, packets and lifecycle; no DNS data dependency |
| Educational lesson | `learn.js`, `learn.css` | Conceptual stages, SVG projection, accurate referral routes, playback and scoped styles |
| Regression coverage | `tests/*.test.mjs` | Service/data invariants and focused motion/lifecycle contracts |
| Browser layout harness | `tests/responsive.html` | Independent test viewports; not a navigation item or product feature |

CSS loads in this order: `style.css`, `learn.css`, `cinematic.css`. Phase 02 intentionally adds a final visual layer instead of regenerating the working base stylesheet. Keep lesson-specific artwork and controls in `learn.css`; use shared variables where practical. Before adding an override, inspect the existing selector and breakpoint cascade.

## Application flow

`config.js` defines `window.DNS_ATLAS_CONFIG` before the module entry point loads. `script.js` imports the central API service and initializes the sphere, lesson and shared motion. The API service selects explicit demonstration fixtures or live fetch. Normalized response objects reach the renderer; presentation modules do not normalize responses or manufacture metrics.

| Browser route | View and behavior |
| --- | --- |
| `#lookup` | Domain search; successful or failed DNS responses remain within this view |
| `#compare` | Domain/type comparison across returned resolver results |
| `#history` | Fetch current history, filter the returned entries and retrieve a saved response |
| `#learn` | Independent educational lesson; no lookup request is initiated |

Results use an internal accessible tablist for records and analysis. They are not separate hash routes. The skip link targets main content without changing the chosen product view. Navigation emits `dnsatlas:viewchange`; the sphere and motion infrastructure use view/visibility state to stop unnecessary work.

The `motion.js` API is `initMotion()` returning `viewChanged(viewNode)`, `refresh(root)`, `toggleDisclosure(row, button)`, `acknowledgeCopy(button)` and `destroy()`. Render actual data and semantic state first, then invoke presentation. `refresh()` deliberately leaves hidden panels eligible for a reveal when they become visible. Disclosure reversal must cancel stale completion callbacks so a reopened record cannot be hidden by an earlier close.

`initSphere(canvas, { toggleButton })` returns `pause()`, `resume()` and `destroy()`. `initLearn(container)` returns `destroy()`. Preserve these contracts and their event/observer cleanup. The app initializes a single lesson; keep its SVG IDs and accessible control relationships intact.

## Targeted polish decisions — 2.0.1

- `cinematic.css` adds `--text-strong: #E0E7E1`, raises secondary text to `#B6C5C7`, and increases key form, table, status and metadata sizes. Desktop record values are 14px and mobile values 13px. The existing Oceanic Graphite base palette remains intact.
- Stationary lighting gains a restrained diagonal highlight and deeper edge separation. The sphere uses finer contours/orbits, stronger directional rim light and depth-aware particle size/brightness. Geometry, particle count, 30fps paint cap, DPR cap of 1.75, cursor inertia and cached-surface architecture remain unchanged.
- Analyze gains interpolated surface feedback, a visible focus outline and a small arrow response for precise pointers. Mobile controls and data text are larger. Fastest-response emphasis styles the existing computed `.is-fastest` class; the successful-response/tie rules remain in `script.js`.
- The educational packet's short trail follows the tangent of its existing quadratic route and fades at segment endpoints. Stage timing, referral routes, controls, reduced-motion behavior and the existing 30fps loop remain unchanged.
- A zero-size Canvas now stops scheduling and skips surface-cache work, including when `IntersectionObserver` is unavailable. Resize reconciliation resumes motion when a usable size returns. This narrow lifecycle fix has a dedicated regression test.

Comparison value groups reserve room for wrapped fastest labels at tablet/mobile widths. Keep that spacing aligned across resolvers when changing typography; it does not alter the measured chart widths. Detailed tokens and sizes are in DESIGN_SYSTEM.

## Data and truthfulness invariants

1. The default environment is explicitly labeled demonstration mode. Fixture responses resolve immediately; there is no minimum animation delay. Arbitrary valid domains receive illustrative data only in that chosen mode.
2. A live failure remains a live failure. Network errors, request timeouts, HTTP errors and unsupported JSON do not switch modes or substitute fixtures.
3. A successful query with no matching records differs from NXDOMAIN, timeout and SERVFAIL. Preserve type-level status, partial failures and unavailable metadata.
4. Missing timings, TTLs and counts stay unavailable. Zero is a valid returned value. Never fill gaps with invented metrics.
5. Resolver bars use returned durations. Fastest labels consider only successful responses with a reported duration in the current comparison, including ties. Resolver identity marks are presentation aids, not ranking rules.
6. Displayed and copied RDATA retain their content. MX copying includes preference; comparison may normalize names and equivalent IPv6 notation. TXT case and whitespace remain meaningful. TTL differences are separate from answer-value equality.
7. Demonstration history contains seed data plus this tab's memory, capped at 100 entries. Reloading resets it. Live history comes from Flask; local storage is not a replacement database.
8. The sphere is abstract network artwork. Request-loading graphics indicate waiting only. The lesson is explicitly a simplified cold-cache example, with root/TLD referrals returning to the recursive resolver. It is not a query trace.
9. TTL charts describe returned values and caching. Service health describes API availability. Neither is a DNS health score or proof of cache hits.
10. Escape dynamic DNS text before HTML rendering, retain abort/stale-response handling and preserve accessible labels while adding feedback.

## Backend boundary

The planned service uses Python Flask, dnspython and SQLite, developed separately. The frontend proposes:

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/lookup` | Body with `domain` and `record_type` |
| POST | `/api/compare` | Same domain/type fields for resolver comparison |
| GET | `/api/history` | History listing |
| GET | `/api/history/{id}` | Complete saved response |
| GET | `/api/health` | API service availability |

The final wire schema is **unconfirmed**. `normalizeLookup`, `normalizeCompare`, `normalizeHistory` and `normalizeHealth` in `api.js` are the adaptation boundary. Keep backend naming or shape changes there; avoid making every renderer understand multiple wire formats. README contains example JSON, normalized UI fields, CORS/credential details and unresolved coordination decisions.

`ALL` requests the six supported types: A, AAAA, MX, NS, CNAME and TXT. It does not mean DNS `ANY`. The service currently sends JSON and uses same-origin credentials. Backend ownership must confirm timing semantics, record status, TXT chunk serialization, resolver identity, history pagination/ownership, authentication and error formats before live acceptance.

## Continue without losing working behavior

Start by reading these documents and the modules you will change. Inspect the actual working tree; another teammate may have updates. Make the smallest coherent changes in the owned area rather than rebuilding functioning views or adapters.

Run `node --test frontend/tests/*.test.mjs` from the repository root. At the 2.0.2 maintenance checkpoint, the **35 existing tests pass**: 13 API, six record-value, seven motion, five sphere and four lesson tests. The sphere test added in 2.0.1 verifies zero-size suspension and positive-size resumption without `IntersectionObserver`. Mocks establish cancellation, state and rendering budgets; browser layout and real-device performance require separate observation.

For a visual change, inspect the relevant desktop and mobile view with real content. Include long TXT/IPv6 values, missing-record and query-failure states, filtering, copy/expand actions, keyboard use and reduced motion. Use the existing demonstration scenarios listed in README. Do not add artificial waits to make loading animations easier to capture.

The Phase 02 Chromium acceptance pass covered desktop widths around 1353/1365px and independent 320/390/768/1024/1440px frames. Populated `atlas.test` All-records results and comparisons showed no horizontal page overflow at those frame widths. The laptop search form remained visible; the 320px lesson retained its readable/selectable authoritative stage. Successful/failure fixtures, actual MX paste verification, result-tab keyboard movement, history flows and explicit live failure without demo fallback were exercised. Full observations and the seven-screen manifest are in PROGRESS.

The targeted polish pass revisited the controls across Lookup, populated results, Compare, History and Learn. Populated 11-record `atlas.test` results and comparisons again showed no horizontal page overflow at 320/390/768/1024/1440px. Treat this as the checked layout/interaction scope, not a new cross-browser or assistive-technology acceptance claim. Final screenshot and release records remain in the release documents.

The 2.0.2 browser checks passed for normal hover/focus behavior, repeated populated records/comparisons at all five widths without horizontal overflow, and selected the authoritative Learn stage at 320px. Source cascade review verifies the CSS correction and the existing motion tests cover JavaScript preference handling; OS/browser reduced-media emulation was unavailable and was not performed.

No known functional regression remained in those exercised scenarios. Firefox, Safari, assistive-technology acceptance and real-device performance are untested. Offscreen sphere suspension was observed in Chromium; hidden-tab, system reduced-motion and unavailable-Canvas conditions are covered by targeted unit tests rather than browser UI/OS testing. A measured `data-render-ms` sample is local diagnostic evidence, not a portable performance guarantee.

The current final polish 2.0.2 owner-private deployment succeeded; the exact runtime commit, deployment receipt and archive details are recorded in RELEASE.json and PROGRESS. The published URL opened its expected ChatGPT sign-in gate, so authenticated production interaction is not claimed. The receipt also preserves the previous Phase 02 deployment. Future changes still need an appropriate regression and visual pass; do not extend this acceptance record to unobserved browsers, devices or backend behavior.
