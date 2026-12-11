# Progress — DNS Atlas 3.6.0

- 3.0.0 Copper Edition: approved visual direction.
- 3.1.0 DNS Constellation: logical record visualization.
- 3.2.0 Cinematic Search: asynchronous ownership and animation.
- 3.3.0 Atlas Lab: isolated TTL/caching education.
- 3.4.0 Command Palette: keyboard navigation.
- 3.5.0 API Compatibility: SOA, actual lookup/history/compare contracts, structured DNS errors, missing metadata, seven-group layout.
- 3.6.0 Live ALL: implemented seven single-type requests, three concurrent client workers, aggregate status and elapsed timing, individual outcome metadata, real history IDs and shared cancellation. Live Compare remains single-type and Demo is preserved. Backend files, tests and database/API contracts unchanged. No publication or Git operations.

Verification: 104/104 baseline Node tests, 123/123 final Node tests, 199/199 non-Flask backend tests, 18 backend-generated service/SQLite-to-frontend checks with mocked DNS, 47/47 new and 50/50 prior integration browser checks, 27/27 runtime HTTP file byte checks. Flask-dependent full pytest and actual HTTP endpoint acceptance remain blocked (Flask missing; install failed); browser localhost navigation blocked. Direct real DNS A probe timed out. Details and reproducible commands in VERIFICATION.md.

Next: run full unchanged backend suite, the updated Flask HTTP integration harness, and actual external DNS acceptance on the target machine. Check multiple history entries, including cancellation and backend timeout behavior. No unapproved API or schema changes.
