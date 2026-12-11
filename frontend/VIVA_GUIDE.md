# DNS Atlas 3.6.0 — Student viva guide

## How the full stack communicates

**Q: What happens after pressing Analyze?** The JavaScript controller validates the domain and selected type. `api.js` sends a JSON POST to `/api/lookup` using `fetch` and an AbortController. Flask validates input, calls dnspython to query the resolver, analyzes the result, stores it in SQLite and returns JSON. The frontend normalizes that JSON and renders the table, TTL analysis and logical constellation. The pending animation corresponds to the asynchronous request, not an observed DNS packet trace.

**Q: Why same origin?** Flask serves both `frontend/index.html` and `/api/...` from the same scheme, hostname and port. An empty `apiBaseUrl` uses relative API paths, eliminating a separate frontend server and cross-origin integration requirement.

**Q: What is API normalization?** It is a translation layer that maps backend field names and shapes into a stable UI model. For example, `query.domain` becomes the UI domain, `response_time_ms` becomes duration, `history_id` remains the persisted identifier. `query.resolver_source` indicates system or custom. An omitted field stays unknown. We do not assume that the queried name is the record owner.

**Q: Why does HTTP 422 not mean the application crashed?** For this backend, a valid structured NO_ANSWER response is a DNS outcome, with an error code, query metadata, analysis and a stored ID. The UI displays no records. HTTP 404 NXDOMAIN, 502 DNS_ERROR/NO_NAMESERVERS and 504 TIMEOUT have similarly specific DNS meanings only when the actual lookup response envelope matches. HTTP 400 validation errors, HTTP 500 database errors, invalid JSON, connection failure and client timeout remain distinct. A failed live query never becomes sample data.

**Q: What does SOA mean?** Start of Authority identifies zone authority information including the primary nameserver and responsible mailbox (encoded as a DNS name), serial, refresh, retry, expire and minimum. SOA minimum is not the ordinary returned record TTL; modern negative caching uses the smaller of the SOA TTL and minimum under normal RFC 2308 semantics. The UI only displays returned values.

**Q: What does MX preference mean?** Lower numeric preference is generally preferred for mail delivery. Backend values such as `10 mail.example.com` are split once; the exact returned string is preserved for copying. The priority is not counted twice.

**Q: How does Live ALL work without changing Flask?** The frontend creates a queue for A, AAAA, MX, NS, CNAME, TXT and SOA. Three asynchronous workers each await one single-type POST before taking the next item. This rolling pool limits the number of active client requests to three, even when responses complete in a different order. The existing adapter normalizes each response and the aggregation module combines actual returned records in stable type order. DNS ANY is never sent: ALL is a user-interface action for the seven supported types, not every possible DNS type.

**Q: How is the overall outcome calculated?** All successful/empty outcomes produce success if any records exist, otherwise no records. A mixture of usable answers or legitimate empty outcomes and failures produces partial response. Seven NXDOMAIN outcomes produce NXDOMAIN; seven timeout outcomes produce timeout; other total-failure mixtures produce an error. NO_ANSWER is an empty DNS outcome, not proof that the domain does not exist. A transport failure has no confirmed DNS result or confirmed history ID. The per-type rows retain structured errors.

**Q: Why is the elapsed time different from the sum of the resolver times?** Workers overlap; each backend response has its own resolver duration, while the browser measures elapsed wall-clock time across the batch with performance.now(), including queueing, HTTP and processing. It is not valid to add the individual DNS durations and call that elapsed time. Missing individual durations stay unknown.

**Q: What happens on cancel?** One parent AbortController owns the aggregate lookup. Aborting immediately clears pending UI, aborts active client requests, prevents queued requests from launching and guards against stale results. Flask might still finish a request already delivered and persist it; browser cancellation does not roll back backend activity.

**Q: Why do several history entries appear?** The unchanged Flask API persists each lookup separately. The aggregate stores only the real IDs returned in each response and has a null aggregate ID. A missing ID does not prove nothing was saved. Demo ALL remains offline; Live Compare remains one selected record type.

**Q: How does comparison work?** The backend queries the selected resolvers and reports their results, duration and summary. Only successful timed responses qualify for fastest. A failed resolver cannot confirm consistent answers, and missing timing is not zero.

**Q: Why is history status unknown?** The list endpoint returns only ID, domain, type, resolver, duration and created_at. Opening a row retrieves the full stored result; the frontend does not fetch each detail automatically or infer success.

**Q: How are earlier features integrated?** Constellation groups returned records by type with SVG links and native buttons. Seven angular sectors replace the previous six; these are logical groupings, not real network topology. The Command Palette uses existing routing and conditional availability. Cinematic motion follows one owned lookup session, including a batch; aborting and stale guards prevent late results from replacing a newer view. Atlas Lab uses an independent simulated elapsed-time clock and cache; it does not query or persist real DNS.

## Suggested demonstration

1. Start Flask; show the health response. Explain health only confirms service availability.
2. Live: lookup A, MX and SOA for a domain that returns them; explain any real DNS error rather than assuming success. Expand the record, show the actual RDATA and TTL. Compare the same type across resolvers. Open the history summary and one detail.
3. Switch explicitly to Demo, `seven.atlas.test`, All Records. Open Constellation and select SOA. Explain why this is sample data. Then switch back to Live, select ALL, expand individual outcomes and compare browser elapsed with reported per-type durations; note separate history entries.
4. Ctrl+K, type `ttl cache`, enter Atlas Lab. Simulate a miss at TTL 60, advance 20 seconds, hit with 40 seconds remaining, advance to expiry, query again. The cache hit does not renew TTL.
5. Explain the separation of browser, API, DNS resolver and database; describe unit tests, mocked DNS tests, HTTP integration tests and why they are not interchangeable with successful external DNS tests.

## What has actually been verified

The 3.6.0 verification environment lacked Flask. 123 frontend tests, 199 non-Flask backend tests, 18 service-generated checks and 97 mocked browser checks passed; the real DNS attempt timed out. Run the pending real Flask HTTP acceptance on your machine before claiming full-stack live verification. Earlier detailed viva guides remain in references/phase-3.4.0/ and previous phase folders.
