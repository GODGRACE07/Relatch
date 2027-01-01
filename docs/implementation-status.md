# Implementation and verification status

This status table distinguishes source implementation, automated test coverage, and environment-backed integration.

| Capability | Current status | Evidence / remaining check |
| --- | --- | --- |
| Responsive React workspace | Implemented in source | GitHub Actions dependency audit, TypeScript, tests, production build and Windows PowerShell 5.1 script parsing pass; live app visual QA remains |
| Local timelocked-vault parameter draft | Implemented | 7 application unit tests pass |
| Canonical public-input fingerprint | Implemented | Deterministic SHA-256 over public input; explicitly not a contract commitment |
| Bounded candidate reconstruction | Implemented in source | Calls official `paranoid_createObject` constructor for each supplied candidate and matches the returned canonical address; requires live-node integration test |
| Official opening ABI validation | Implemented in source | Uses `kind: "custom"` through the node constructor; requires known-good and deliberately malformed integration vectors |
| Live funded-instance discovery | Implemented in source | Uses `paranoid_getObjectInstances` only after explicit node sync status; live node fixture still required |
| Contract receipt verification | Implemented in source | Uses `paranoid_verifyObjectReceipt`; known-valid, tampered, and non-canonical receipt fixtures still required |
| Official Parano1d shared-file v1 export | Implemented in source | Uses `format`, `version`, `name`, `opening_hex`, and optional `proof` fields matching current GUI source; actual F7 GUI round-trip remains required |
| Shared-file preview and local node import | Implemented in source | Official `custom` constructor, `walletWatchObject`, and optional call receipt retention through `walletImportObjectReceipt`; mocked bridge route tests pass |
| Funding-receipt attachment in shared files | Not supported yet | Current import accepts only `proof.kind = "call"`; funding proofs require ordinary payment receipt verification and recipient binding |
| Local RPC bridge security | Implemented in source | Loopback-only RPC, fixed local browser origins, method allowlist, request bounds, selected-chain receipt anchoring; 9 bridge tests pass (16 automated tests total including the 7 app tests) |
| Live Parano1d node integration harness | Implemented in source | `npm run integration:node` exercises a real synced local node, exact constructor search, opening validation, State, shared-file preview and optional watch-only import; it has not yet been run on the user's node |
| Official GUI wallet acceptance | Not yet independently verified | User must open the generated JSON in the official GUI Contracts > OPEN FILE flow and choose ADD TO MY CONTRACTS & OPEN |

## What this build can do

The application can prepare local public-parameter drafts, search a user-specified bounded range by invoking the official node constructor, validate an existing 699-byte opening with the official ABI, query exact matching State instances from a synced node, verify a supplied contract receipt with the official verifier anchored to the selected chain, and export/import the Parano1d shared contract JSON shape. A separate live-node command exercises these paths against the local node. The local import path uses the node's watch API and can retain a verified call receipt.

It never broadcasts, funds, calls, or mutates a wallet. It does not claim that an address match is funded, that a receipt's output remains unspent, or that the official GUI wallet accepts a file exported by Relatch.

## Important limits

- Recovery requires the target contract address and bounded parameter ranges. It is not arbitrary preimage recovery.
- The search cap is 128 candidate combinations per request.
- Live State and canonical receipt verification require a node reporting `synced: true`.
- A valid opening is public contract terms, not spending authority.
- The live-node probe creates an unfunded test definition and optionally adds its public opening to the node's watch-only contract list. It never submits a transaction.
- The shared-file shape follows the current official GUI source, but a real F7 Open File round-trip has not been run yet.
- Shared-file call receipts are supported. Shared-file funding receipts are rejected explicitly in this version.
