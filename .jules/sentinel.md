## 2026-01-19 - [Overly Permissive CORS Default]
**Vulnerability:** The `flask-cors` extension's `CORS(app)` call without arguments defaults to allowing all origins (`*`) for regular HTTP endpoints, even if the SocketIO server is restricted.
**Learning:** Checking documentation defaults is critical. We assumed `CORS(app)` would inherit or be harmless, but it exposes the API to Cross-Origin XHR/Fetch from malicious sites running in the user's browser.
**Prevention:** Always explicitly pass `origins=...` or `resources=...` to `CORS()`. Added `tests/test_server_security.py` to verify CORS headers are restrictive in production.
