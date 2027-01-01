# Security requirements

- Never ask for, transmit, log, or persist wallet private keys or seed phrases.
- Treat contract openings as public contract terms, not as wallet authorization.
- Keep Parano1d node RPC on loopback or a private network. Never publish owner RPC without authentication and strict allowlisting.
- The bridge must enforce request size limits, timeouts, origin policy, authentication, rate limits, and method allowlists.
- Do not pass arbitrary RPC method names from the browser.
- Validate all user input on the server as well as the client.
- Do not log secrets, full sensitive payloads, or authentication headers.
- Do not trust browser-provided claims of synchronization or verification.
- Distinguish cryptographic commitment checks from live chain state and receipt verification.
- Any export must be versioned and must exclude authorization secrets.
