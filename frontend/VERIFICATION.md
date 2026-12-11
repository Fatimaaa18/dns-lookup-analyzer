# DNS Atlas — Final polish verification

## Maintenance verification — 2.0.2 · 10 December 2026

The repeated final-polish request was checked against the already completed 2.0.1 release. A bounded audit found one remaining CSS specificity issue: the fine-pointer Analyze hover selector included `:not(:disabled)`, while the reduced-motion override did not. The override now uses the same selector specificity and appears later in the stylesheet, so it correctly suppresses arrow displacement when reduced motion is requested. An adjacent comment documents this cascade requirement.

This is the only runtime change from 2.0.1. The approved sphere, atmospheric treatment, typography, metrics, resolver highlighting, educational visualization, application JavaScript, API adapters, fixtures and test files are unchanged. No backend, feature or dependency was added.

The 35 existing automated tests pass. Fresh Chromium checks observed normal hover (2px/-2px arrow transform), bounded magnetic content (2.587px), a 2px keyboard focus outline with 4px offset, settled headline/result reveals, record expansion, data-driven comparison, history retrieval and educational controls. The sphere reported running/offscreen states. The final console read contained no application-origin warnings/errors.

Populated `atlas.test` records (11) and comparison again measured no horizontal page overflow at nominal widths 320/390/768/1024/1440px (client and scroll widths 308/378/756/1012/1428px). The 1024×768 laptop frame kept Analyze at y=495.58px and the full form at y=629.16px within its 1012×766 client area. The 320px Learn view measured 308/308px with the authoritative stage selected.

The reduced-motion selector correction was verified by source cascade review. No OS-level reduced-motion visual run or browser media emulation was performed; the existing lifecycle tests cover the JavaScript reduced-motion behavior. This distinction is deliberate. The earlier broad acceptance evidence below remains dated 9 December rather than being presented as newly repeated checks.

Eight screenshots are included: the seven 2.0.1 captures and [08-analyze-verification.jpg](./screenshots/08-analyze-verification.jpg), taken during the 10 December hover/focus verification. Publication status is recorded separately in RELEASE.json and PROGRESS.

## Retained 2.0.1 acceptance record

Verified on **9 December 2026**, using cloud Chromium and Node 24. This is a targeted refinement of the approved Phase 02 frontend. The approved reference remains in [references/approved-mockup.webp](./references/approved-mockup.webp). No backend, database, DNS engine, dependency or new feature was added.

## Automated checks

```bash
node --test frontend/tests/*.test.mjs
```

**35 passed, 0 failed:** 13 API tests, six record-value tests, seven shared-motion tests, five sphere tests and four educational-visualization tests. The 34 existing tests remain in place. The added sphere regression verifies zero-size pause and positive-size resumption when IntersectionObserver is unavailable. JavaScript syntax and Git whitespace checks pass.

The API/data modules (`api.js`, `config.js`, `fixtures.js`, `record-utils.js`), application controller (`script.js`), shared motion module (`motion.js`), base stylesheet and semantic shell are unchanged from the approved foundation. Focused lifecycle tests use browser API doubles; they do not certify pixels, assistive-technology output or physical-device performance.

## Current browser acceptance

Checks used actual controls in the managed static preview of the publication runtime.

| Area | Observed result |
| --- | --- |
| Homepage and sphere | Existing composition retained; controlled silver rim, finer contours and depth-aware particles inspected. Masked typography settles correctly, pointer response and continuous rotation remain active, Pause/resume works and result navigation suspends the sphere offscreen |
| Analyze and keyboard | 2px visible focus outline with 4px offset. Pointer hover moves the arrow; magnetic content measured 2.534px translation while the hit target stays fixed. ArrowRight selects and focuses the analysis tab |
| Results and analysis | All nine standard sample records render; metric and row reveal opacity settles to 1. Expanded records expose their complete value/TTL context. The atlas sample returns 11 records and includes long TXT content. Availability, TTL range and query context remain data-based |
| Clipboard | Actual copy was verified by pasting into the domain input: `10 mx1.example.net.`. The copy button also showed its acknowledgement state |
| Resolver comparison | Matching example answers and the deliberate atlas answer difference both render. Cloudflare's returned 18.7ms successful sample is highlighted against 28.4ms and 36.2ms; bars follow the returned values. Three timeouts show no fastest label and no invented duration |
| History | Domain filtering and saved atlas TXT retrieval work. The sample/session-memory disclaimer remains visible. Phone typography and row layout remain contained |
| Educational view | Authoritative-stage selection, restart, playback and pause work. Active-stage light is visible; the moving packet has a tangent-aligned streak and endpoint fading. The five-stage mobile projection remains selectable and explicitly educational |
| Failure scenarios | `empty.test`, `missing.test`, `timeout.test` and `failure.test` retain distinct no-records, NXDOMAIN, timeout and query-failure presentations |
| Console | No application-origin warning/error in the final 103-entry read. Browser-extension metadata errors were excluded |

## Responsive measurements

The development harness creates independent iframe CSS viewports. Borders and scrollbars reduce usable document width.

| Nominal width | Client width | Populated records scroll width | Populated comparison scroll width |
| ---: | ---: | ---: | ---: |
| 320 | 308 | 308 | 308 |
| 390 | 378 | 378 | 378 |
| 768 | 756 | 756 | 756 |
| 1024 | 1012 | 1012 | 1012 |
| 1440 | 1428 | 1428 | 1428 |

Both populated views used `atlas.test` with All records; a TXT entry was expanded. Record values measure 13px on phones and 14px at the wider frames. No horizontal page overflow was observed. History and Learn also measured 308px client/scroll width in the nominal 320px frame, with the authoritative stage readable and selectable.

In the nominal **1024×768 laptop frame**, the client area was **1012×766**. Analyze ended at **y=495.58px** and the complete form at **y=629.16px**, inside the viewport. The nominal 390×1200 homepage capture measured 388px client/scroll width without a vertical scrollbar.

A concrete tablet regression from the larger fastest label was corrected: all three comparison value areas now measure **60px**, and the bars share **y=619.45px** in the populated 768px check. The stacked phone layout retains a 53px value area.

## Motion and performance

The sphere keeps its existing geometry: **1,560 particles, 121 contour/connection paths and three orbits**. It uses cached directional shading, reusable projection buffers, a **30fps paint cap** and **1.75 DPR cap**. The new material treatment introduces no additional animation loop. Educational packet direction/fading runs within the existing capped loop and preserves route timing.

One current rolling Canvas diagnostic measured **1.15ms per draw at DPR 1** in cloud Chromium. This is a local draw-cost sample, not a sustained frame-rate, battery or mobile-device benchmark. Sphere pause/resume and offscreen suspension were observed in the browser. Hidden-tab, system reduced-motion, unavailable animation APIs and failed-Canvas behavior were verified through focused tests; those browser/OS conditions were not separately forced through UI controls.

The new zero-size fallback test specifically verifies that hiding a Canvas cancels RAF scheduling when IntersectionObserver is unavailable, and that a positive resize resumes it. No artificial response delay or fake progress was added. Immediate demonstration responses may complete before the existing lookup loading animation becomes visible.

## Retained baseline coverage

The Phase 02 acceptance record in [PROGRESS.md](./PROGRESS.md) additionally covers empty/invalid input, MX-only Enter submission, CNAME absence, history status filters/refresh/empty-filter reset, skip navigation and explicit live-mode API failure. Those underlying modules are unchanged and their automated regression tests were rerun. They are recorded as baseline evidence rather than described as newly repeated browser checks.

The prior absent-backend browser check observed health HTTP 404 and lookup POST HTTP 405 while Live API remained selected, with no fabricated response. This final polish pass adds no backend and does not claim new real endpoint verification.

## Visual review and captures

The approved mockup informed the oceanic graphite atmosphere, directional silver light, dimensional sculpture, integrated Analyze control and illuminated educational nodes. This pass preserves the approved Phase 02 composition and strengthens its material/readability details. Unsupported health scores, geography, fabricated performance deltas and observed root/TLD execution are still excluded.

Seven current browser JPEGs replace the previous captures in [screenshots/](./screenshots/): homepage, populated records, populated comparison, history, Learn, phone homepage and phone Learn. Desktop images are full-page with varying heights. Phone captures are 388×1198px crops of the nominal 390px frame; the Learn capture is scrolled to the diagram and explanation. The final tablet-only alignment correction does not alter the desktop or phone captures.

## Verification limits and publication

Firefox, Safari, screen-reader acceptance and physical-device performance were not exercised. Fonts have local fallbacks, but a dedicated blocked-font run was not performed. Reduced motion has focused lifecycle coverage, not an OS-level visual acceptance run. Real DNS responses, latency, durable history, authentication and the final Flask schema require the separate backend.

Publication status and the exact runtime commit are recorded in [RELEASE.json](./RELEASE.json) and [PROGRESS.md](./PROGRESS.md). The existing owner-private audience is preserved. Local browser acceptance must not be described as authenticated production-browser verification.
