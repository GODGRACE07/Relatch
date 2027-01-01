# Implementation and verification status

This status table distinguishes source implementation, automated test coverage, and environment-backed integration.

| Capability | Current status | Evidence / remaining check |
| --- | --- | --- |
| Responsive React workspace | Implemented in source | GitHub Actions dependency audit, TypeScript, tests, production build and Windows PowerShell 5.1 script parsing pass; live app visual QA remains |
| Local timelocked-vault parameter draft | Implemented | 7 application unit tests pass |
| Canonical public-input fingerprint | Implemented | Deterministic SHA-256 over public input; explicitly not a contract commitment |
| Bounded candidate reconstruction | Implemented for `timelocked_vault` and `refundable_payment` | The timelocked-vault path passed on the user's synced MAINNET node. Refundable-payment recovery now has bounded API/UI and lossless-u64 test coverage; a live-node fixture is still pending |
| Official opening ABI validation | Implemented; live-node path passed | The local node accepted the exact 699-byte opening and returned the same canonical address; malformed-opening live vectors remain useful additional coverage |
| Live funded-instance discovery | Implemented; live State path passed, funded fixture pending | The synced MAINNET node queried the test opening at height 447989 and returned zero slots, as expected for the deliberately unfunded test definition; actual funded-deposit enumeration remains unverified |
| Contract receipt verification | Implemented in source | Uses `paranoid_verifyObjectReceipt`; contract-call receipt fixture coverage remains required |
| Ordinary payment receipt verification | Implemented in bridge API | Uses `paranoid_verifyReceipt` and requires `merkle_valid`, `canonical`, and `confirmed` to all be true; output ownership and amount must still be checked by the caller |
| Locally retained opening restore | Implemented in bridge API | Uses `paranoid_walletGetObjectOpening`; deliberately does not claim arbitrary address-to-preimage recovery |
| Individual slot status | Implemented in bridge API | Uses `paranoid_getObjectStatus` against a synced node and exact opening/slot |
| Locally known State journal | Implemented in bridge API | Uses `paranoid_walletListObjectStates`, exclusive root cursor and bounded pagination |
| Locally retained contract activity | Implemented in bridge API | Uses `paranoid_walletListObjectReceipts`, exclusive cursor and canonicality field |
| Protocol capability discovery | Implemented in health response | Exposes activation metadata, runtime, ABI, instruction/register counts and contract classes returned by the installed node |
| Official Parano1d shared-file v1 export | Implemented; GUI acceptance user-confirmed | Shared-file v1 preview passed against the local node; the user confirmed the official F7 GUI accepted the exported file and listed it under MY CONTRACTS on 2027-01-01 |
| Shared-file preview and local node import | Implemented; live watch-only import passed | Official `custom` constructor and `paranoid_walletWatchObject` succeeded against the user's local MAINNET node; optional call-receipt retention remains unexercised by this no-receipt fixture |
| Funding-receipt attachment in shared files | Not supported yet | Current import accepts only `proof.kind = "call"`; funding proofs require ordinary payment receipt verification and recipient binding |
| Local RPC bridge security | Implemented in source | Loopback-only RPC, fixed local browser origins, method allowlist, request bounds, selected-chain receipt anchoring; 9 bridge tests pass before the latest API expansion; the expanded bridge test suite is pending CI (16 previously verified automated tests total) |
| Live Parano1d node integration harness | Passed on user's Windows machine | `npm run integration:node` passed against a synced ABI 3 MAINNET node at height 447989: constructor, exact bounded reconstruction, opening validation, State query, shared-file preview and watch-only import all passed |
| Official GUI wallet acceptance | User-confirmed pass | User reported that the official GUI accepted the generated JSON and listed it under MY CONTRACTS; this is user-confirmed rather than independently screen-recorded evidence |

## What this build can do

The application can prepare local public-parameter drafts, search a user-specified bounded timelocked-vault and refundable-payment ranges by invoking the official node constructor, validate an existing 699-byte opening with the official ABI, query exact matching State instances and individual slots from a synced node, restore openings retained by the local wallet, read locally retained contract State/activity journals, verify contract-call receipts anchored to the selected chain, verify ordinary payment receipts with separate canonical/confirmation checks and exact expected-output binding, and export/import the Parano1d shared contract JSON shape. A separate live-node command exercises these paths against the local node. The local import path uses the node's watch API and can retain a verified call receipt.

It never broadcasts, funds, calls, or mutates a wallet. It does not claim that an address match is funded, that a receipt's output remains unspent, or that the official GUI wallet accepts a file exported by Relatch.

## Important limits

- Recovery requires the target contract address and bounded parameter ranges. It is not arbitrary preimage recovery.
- The search cap is 128 candidate combinations per request.
- Live State and canonical receipt verification require a node reporting `synced: true`.
- A valid opening is public contract terms, not spending authority.
- The live-node probe was run successfully on the user's Windows machine on 2027-01-01 against MAINNET, ABI 3, synced at height 447989. It created an unfunded test definition, queried State (zero slots expected), previewed the official shared file, and successfully added the public opening to the local watch-only list. It never submitted a transaction.
- The shared-file shape was accepted in the official F7 GUI according to the user's confirmation; retain this as user-confirmed acceptance evidence.
- Shared-file call receipts are supported. Shared-file funding receipts are rejected explicitly in this version.


## API expansion (2027-01-01)

The local bridge now also exposes bounded `refundable_payment` constructor search alongside the original `timelocked_vault` search. It also exposes read-only routes for `walletGetObjectOpening`, `getObjectStatus`, `walletListObjectStates`, `walletListObjectReceipts` and ordinary payment `verifyReceipt`. All State and receipt routes require `synced=true`; receipt verification preserves the protocol's distinct ordinary-payment and contract-call formats. The health response now exposes installed protocol activation metadata and class limits. These additions are API-level capabilities; the current UI still needs dedicated restore, per-slot, local journal and ordinary-payment receipt screens before they should be considered end-user workflows.


## Latest GitHub verification

- Workflow: [Relatch CI run #125](https://github.com/GODGRACE07/Relatch/actions/runs/53179442942)
- Commit: `a7fb3d9e605bb2096a0b144d5121882adf65285d`
- Linux: production dependency audit, TypeScript, 7 app tests, 9 bridge tests, production build, source archive packaging and upload all passed.
- Windows: PowerShell 5.1 helper parsing passed.
- Source artifact SHA-256: `760eefc1f071e12f0f6075ae4ac11ca314c600dda4e9dd2e807c8ec73b2fed56`.
