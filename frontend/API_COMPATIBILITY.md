# API compatibility report — 3.6.0

Authoritative sources: the supplied `backend/routes/lookup_routes.py`, `analysis_routes.py`, `history_routes.py`, `backend/dns_lookup.py`, `resolver_comparison.py`, `dns_analysis.py`, `history.py`, `app.py` and backend test suite. These are preserved in the integrated archive. This report documents adapter changes; it is not a claim that Flask HTTP acceptance has completed.

| Issue / actual backend contract | Current correction | Evidence |
| --- | --- | --- |
| Single-type lookup/comparison; supported A, AAAA, MX, NS, TXT, CNAME, SOA | Shared record type list, live A default, seven controls/filter/availability/explanations, Live ALL lookup fans out only supported types (max three active requests); Live ALL comparison and ANY rejected. | 7 contract cases, ALL tests, browser mode checks |
| Lookup metadata nested in `query` | `normalizeLookup` retains original `query`, domain/type, resolver IP or `system` sentinel, resolver source and reported nameservers. Missing values remain unavailable. | Generated service results, Node and browser checks |
| Lookup timing, TTL, count, analysis, persisted ID | Preserve reported duration/TTL/count, full analysis object, `historyId` and string UI `id`, original backend status and HTTP status. No synthetic live timestamp. | Contract tests |
| Record owner omitted by standard response | Record `name:null` unless an actual owner is supplied. Inspector/copy display “Not reported”. Domain remains query context, not owner attribution. | All seven tests and browser MX |
| HTTP 404 NXDOMAIN | Accept only POST `/api/lookup` with matching DNS error envelope/code/status/domain/type, empty records, analysis and persisted positive history ID. UI `nxdomain`; retain error. | Node and mocked browser |
| HTTP 422 NO_ANSWER | Same envelope gate; UI `no_records` while backend status `error`, raw error, HTTP 422 and history ID remain available. | Node and mocked browser |
| HTTP 502 NO_NAMESERVERS / DNS_ERROR, HTTP 504 TIMEOUT | Same gate; UI error/timeout with original metadata. HTTP 400, unrelated 404, 500/database, malformed JSON, network failure and client deadline remain transport/validation errors. | Node structured-outcome tests, browser DNS failures/500 |
| History list `{status,count,items}` only summaries | Map real ID, domain/type/resolver/duration/created_at; status `unknown`, recordCount `null`. Filter without inventing status or making N+1 detail calls. | Genuine temp SQLite history, browser |
| History detail `{status,item}` | Unwrap item, confirm requested ID, normalize stored status, records, analysis, errors and creation timestamp. Stored original HTTP status and resolver_source/nameservers are not returned, so remain unavailable. | Genuine SQLite detail, Node and browser |
| Compare `query` and `results` | Preserve domain/type/query, returned resolver name and address (`resolver` string), status/error/duration/records, original summary. HTTP 200 with all errors is rendered as failures. | Generated backend compare scenarios and browser |
| Fastest and answer consistency | Rank timed successful responses only (including ties when timings equal); failed NO_ANSWER not a successful empty answer. Missing durations excluded. Preserve and display `consistent_answers` semantics: failures prevent confirmation. | Partial/total failure cases, mock partial chart |
| MX value combines preference + exchange | Parse backend formatting once into priority/value, retain exact `rawRdata`, use it for table/copy/inspector; compare normalized exchange and preference. Backend empty root target `0 ` remains intact. | Node, service-generated MX, browser |
| SOA RDATA formatted by `_format_soa_rdata` | Parse primary, mailbox DNS name, serial, refresh, retry, expire, minimum only when format matches. Retain raw value; do not use minimum as record TTL. Seven groups use 360/7 spacing and bounded leaf angles; compact group selection retained. | Node geometry, actual service SOA, five browser widths |
| Same-origin deployment | `config.js` defaults live with empty base URL; Flask static directory remains `frontend`. Existing controller owns AbortController; API checks cancellation/deadline after parse. No demo fallback. | Node and browser cancellation; Flask HTTP not run |

## Live ALL aggregation — implemented in 3.6.0

No backend route, API contract, database schema or persistence behavior changes. The seven single-type queries reuse the existing normalizer and `POST /api/lookup`, each with its own normal request deadline. `all-lookup.js` starts at most three workers and dispatches the next type only when an active client request settles. This is a rolling queue, not seven simultaneous requests. No `ALL` or `ANY` is sent. All means the seven supported types, not all DNS types in existence.

| Overall outcome | Rule |
| --- | --- |
| Successful | All outcomes are completed (success or no-records), at least one record returned |
| No records | All outcomes completed, no records returned |
| Partial | At least one completed outcome or returned record coexists with failed or incomplete outcomes (also a reported partial response) |
| NXDOMAIN | All seven report NXDOMAIN |
| Timeout | All seven time out (per-type metadata distinguishes DNS TIMEOUT from client request timeout) |
| Error | Other total-failure combinations |
| Cancelled | Reject with AbortError; do not publish an aggregate result |

Every per-type result retains the existing normalized records, TTL, resolver, query, analysis, original error and HTTP status, reported durations and confirmed history ID. Transport failures retain separate request-error metadata; unavailable fields remain null. Mismatched domains/types, invalid responses and server-labeled demo samples cannot contaminate the live aggregate. The combined record array retains source order and individual values; availability and constellation use the per-type states, not guesses based on missing records.

`elapsedMs` is measured with the browser monotonic clock; `durationMs` and combined `historyId` are null. `historyIds` collects only returned individual IDs; `aggregation.outcomes` preserves the association. There is no database write from the frontend. A request that fails at transport level may have reached Flask but cannot confirm persistence. Live ALL can produce seven distinct history entries; history still displays each real entry and its known fields. A server may finish requests after the browser cancels or times out; the three-request cap controls frontend in-flight requests, not server-side work that cannot be rolled back. Live Compare rejects ALL and stays single-type; entering Compare from an aggregate opens the form without silently comparing A. Demo ALL is unchanged and performs no network calls.

## Remaining acceptance

Current tests include 19 new Node cases, mocked browser response tests and actual Python DNS service + SQLite contract results with DNS doubles. Flask-dependent tests and real Flask HTTP remain blocked by unavailable Flask in this environment. Install requirements and run the full suite plus `integration/verify_flask_http.py` locally; the latter checks Live ALL and distinct persisted IDs. The real DNS A probe timed out; successful external DNS has not been established. No automatic combined-history retrieval or server-side aggregation is implemented or implied.
