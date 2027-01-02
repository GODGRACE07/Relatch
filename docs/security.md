# Security requirements

- Never ask for, transmit, log, or persist wallet private keys or seed phrases.
- Treat contract openings as public contract terms, not as wallet authorization.
- Keep Parano1d node RPC on loopback or a private network. Never publish owner RPC without authentication and strict allowlisting.
- The private bridge binds to loopback, validates request size, timeouts, origin, local host and caller, and never accepts arbitrary RPC method names from the browser.
- The optional public gateway is a separate loopback service. It exposes only the explicit stateless/read-only route allowlist in `bridge/public-server.mjs`; it does not expose the private bridge, node RPC, wallet-local methods, node administration, transaction submission, funding or contract calls.
- The public gateway is intentionally unauthenticated because its exposed actions are public-term construction, current-chain reads and proof verification. It must retain strict route allowlisting, body limits, timeouts, global request/concurrency caps and wildcard CORS only for these public routes. Do not add wallet or mutation endpoints to this gateway.
- Do not treat CORS as authentication. The public API can be called by any internet client; resource limits and the route allowlist are mandatory.
- Never expose ports `8787` or `9601` through Tailscale Funnel, a reverse proxy, router port-forward, or firewall. Only the separate gateway port `8790` may be exposed.
- Validate all user input on the server as well as the client.
- Do not log secrets, full sensitive payloads, or authentication headers.
- Do not trust browser-provided claims of synchronization or verification.
- Distinguish cryptographic commitment checks from live chain state and receipt verification.
- Any export must be versioned and must exclude authorization secrets.
