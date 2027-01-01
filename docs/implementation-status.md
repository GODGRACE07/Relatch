# Implementation and verification status

This status table distinguishes source implementation, automated test coverage, and environment-backed integration.

| Capability | Current status | Evidence / remaining check |
| --- | --- | --- |
| Responsive React workspace | Implemented in source | GitHub Actions TypeScript check and production build pass; device/browser visual QA remains |
| Local timelocked-vault parameter draft | Implemented | 7 application unit tests pass |
| Canonical public-input fingerprint | Implemented | Deterministic SHA-256 over public input; explicitly not a contract commitment |
| Bounded candidate reconstruction | Implemented in source | Calls official `paranoid_createObject` constructor for each supplied candidate and matches the returned canonical address; requires live-node integration test |
| Official opening ABI validation | Implemented in source | Uses `kind: "custom"` through the node constructor; requires known-good and deliberately malformed integration vectors |
| Live funded-instance discovery | Implemented in source | Uses `paranoid_getObjectInstances` only after explicit node sync status; live node fixture still required |
| Contract receipt verification | Implemented in source | Uses `paranoid_verifyObjectReceipt`; known-valid, tampered, and non-canonical receipt fixtures still required |
| Official wallet shared-file import | Not implemented | Exact official file import/export compatibility requires GUI wallet end-to-end test |
| Local RPC bridge security | Implemented in source | Loopback-only server, RPC host restriction, allowlisted methods, CORS allowlist, request bounds; 5 bridge unit tests pass |
| Live Parano1d node integration | Not yet independently verified | Requires the bridge and a v2.1+ node on the same runtime with owner-scope local RPC |

## What this build can do

The application can prepare local public-parameter drafts, search a user-specified bounded range by invoking the official node constructor, validate an existing 699-byte opening with the official ABI, query exact matching State instances from a synced node, and verify a supplied contract receipt with the official verifier.

It never broadcasts, funds, calls, or mutates a wallet. It does not claim that an address match is funded, that a receipt's output remains unspent, or that the official GUI wallet accepts a file exported by Relatch.

## Important limits

- Recovery requires the target contract address and bounded parameter ranges. It is not arbitrary preimage recovery.
- The search cap is 128 candidate combinations per request.
- Live State and canonical receipt verification require a node reporting `synced: true`.
- A valid opening is public contract terms, not spending authority.
- Official wallet file compatibility remains unverified until tested in the official wallet.
