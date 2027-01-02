# Independent connections

Relatch separates the website from the Parano1d node it uses. Each browser can choose its own Relatch API endpoint in Settings. The selected origin is saved in that browser's local storage and does not alter the website build or other visitors' settings.

## Connection types

| Type | URL | Requirement |
| --- | --- | --- |
| Local Companion | `http://127.0.0.1:8787` | User runs Relatch bridge beside a local Parano1d node; browser grants local-network access |
| Remote operator | `https://operator.example` | Operator runs the restricted Relatch API with TLS and appropriate access controls |
| Public shared endpoint | `https://relatch-api.example` | Independently hosted synchronized Parano1d node and restricted public gateway |

The Connection Manager tests `GET /api/health` before saving an endpoint. It requires a connected Parano1d node reporting contract ABI 3. A node can be connected but not synchronized; current State and canonical receipt operations must remain unavailable until its own health response reports `synced=true`.

## URL safety

The browser accepts only:
- HTTPS origins for remote hosts.
- HTTP origins for loopback hosts only.

It rejects URL credentials, query strings, fragments, and non-root paths. Do not pass secrets in endpoint URLs.

A private remote operator endpoint can use optional bearer-token authentication. The Connection Manager sends the token in an `Authorization: Bearer` header only to the selected HTTPS origin. It stores the token in this browser tab's `sessionStorage`, not `localStorage`, the URL or the Vite build. Closing the tab clears the stored token. Leave it blank for an intentionally public endpoint. This shared token is an access gate, not per-user identity or a substitute for rate limiting and monitoring.

Enable the server-side gate by setting `RELATCH_PUBLIC_API_TOKEN` on the API host to a random value of 32–512 characters. Never prefix it with `VITE_` or commit a real secret. The gateway compares token digests using a constant-time comparison and permits the Authorization header in CORS preflight.

## Browser storage and privacy

The selected endpoint is stored in this browser's `localStorage`. It is not uploaded to Relatch or synchronized with other devices. Selecting a different endpoint changes where subsequent API requests are sent. Do not connect to endpoints operated by people you do not trust with the public contract information you submit.

## Current release limitation

The Connection Manager and endpoint validation are implemented, but a centrally hosted public Parano1d endpoint is not yet deployed. Visitors without a node need an operator-provided HTTPS endpoint to run live node-backed actions. The static website can load without that endpoint, but its live workflows will not silently use mock results.
