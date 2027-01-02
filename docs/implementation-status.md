# Implementation and verification status

This document separates implemented source, automated test evidence, and tests that still require the user's local Parano1d node or browser.

| Capability | Current status | Evidence / remaining check |
| --- | --- | --- |
| Responsive React workspace | Implemented | CI verifies TypeScript, tests and production build. Actual desktop/mobile visual QA remains. |
| Timelocked-vault and refundable-payment recovery | Implemented | Dedicated bounded API/UI paths; the original timelocked-vault path passed the user's mainnet integration. |
| All six official ABI 3 template recovery | Implemented in API and UI | Generic bounded constructor route supports timelocked_vault, refundable_payment, allowance_wallet, period_budget_wallet, recurring_payment, and tranche_vesting. Mocked constructor tests for all six passed in CI #127 and #128. Extended live-node checks are in the integration harness but have not yet been run by the user. |
| Lossless u64 reconstruction | Implemented | Constructor numeric fields are passed as lossless integers. Automated tests cover values above JavaScript's safe integer range. |
| Opening ABI validation | Implemented; original live path passed | Official local constructor accepted the exact 699-byte opening and returned the same canonical address. |
| Live funded-instance discovery | Implemented; funded fixture pending | Live State lookup passed for the original deliberately unfunded test opening and returned zero slots as expected. A funded fixture has not been verified. |
| Individual slot status | Implemented in UI and bridge API | Activity workspace calls paranoid_getObjectStatus; extended live-node probe checks the route. The new probe has not yet been run by the user. |
| Locally known State journal | Implemented in UI and bridge API | Activity workspace displays bounded pages from paranoid_walletListObjectStates. New live-node check is pending. |
| Locally retained contract activity | Implemented in UI and bridge API | Activity workspace displays bounded pages from paranoid_walletListObjectReceipts, including canonicality evidence. New live-node check is pending. |
| Local-wallet opening restore | Implemented in Proof UI and bridge API | Uses paranoid_walletGetObjectOpening for terms already retained by the local wallet. It cannot recover arbitrary unknown preimages from an address. |
| Contract-call receipt verification | Implemented in Proof UI and bridge API | Uses paranoid_verifyObjectReceipt and anchors verification to the selected chain tip with reorg detection. A positive live call-receipt fixture is still pending. |
| Ordinary payment receipt verification | Implemented in Proof UI and bridge API | Uses paranoid_verifyReceipt; requires Merkle validity, canonical inclusion, confirmation, and an exact authenticated output match for the supplied contract address and amount. A positive live funded-payment fixture is still pending. |
| Shared-file v1 export, preview and watch-only import | Implemented; live preview/import passed | The user confirmed that the official F7 GUI accepted the exported v1 file and listed it under MY CONTRACTS on 2027-01-01. This remains user-confirmed evidence. |
| Shared-file attached contract-call receipt | Implemented in source | Receipt must verify and bind the exact original or successor opening. A positive attached-call-receipt fixture remains pending. |
| Shared-file funding receipt attachment | Not supported | Ordinary funding receipts are verified through the separate payment-receipt workflow. The shared file currently accepts contract-call receipts only. |
| Local RPC bridge security | Implemented in source | Node RPC is loopback-only; bridge host binding and allowed origins are constrained; request bodies, methods, ranges and receipt sizes are bounded. Private-network CORS preflight support is covered by CI. |
| Restricted public API gateway | Implemented and unit-tested | `bridge/public-server.mjs` exposes only an allowlist for bounded recovery, current State/slot reads, opening and receipt verification, and shared-file preview. It has global request/concurrency limits and forwards only to the private loopback bridge. It does not expose wallet imports, journals, funding, spending, contract calls, arbitrary RPC or node administration. |
| Public judge UI mode | Implemented in source | The frontend detects a non-loopback HTTPS API, labels the shared node correctly, and disables private-wallet restore/import and local wallet journals instead of presenting them as shared features. |
| Render frontend configuration | Ready to configure, not deployed | The Vite app can be built as a free Render Static Site with `dist` output. No Render service or public website has been created yet. |
| Tailscale Funnel public API route | Launcher and instructions implemented; not activated | The Windows PowerShell launcher starts the private bridge and public gateway, checks for a synced ABI 3 node, then exposes only the API gateway over Funnel HTTPS. Funnel and Render still require the user's account/device setup and a real external browser test. The node computer must remain powered on and online. |

## What Relatch currently does

Relatch prepares public-parameter drafts; reconstructs candidate openings for all six official ABI 3 templates through the official Parano1d constructor; accepts only exact address matches; validates 699-byte openings; queries current State and individual slots; reads locally retained State and activity journals; restores openings already retained by the local wallet; verifies contract-call and ordinary payment receipts separately; and exports, previews and imports the official shared contract v1 format.

The six-template search accepts fixed public parameters and explicit numeric ranges, with a maximum of 128 candidate combinations per request. Unknown fixed terms are not guessed. All u64 constructor values are preserved losslessly.

Relatch does not broadcast transactions, fund contracts, call or close contracts, mutate wallet balances, collect private keys, or request seed phrases. A matching opening is not proof of a funded instance. A receipt is not proof that an output remains unspent.

## Previously completed real-node milestone

On 2027-01-01, the user's Windows machine passed the original eight-check integration against a synchronized Parano1d MAINNET node using ABI 3 at height 447989. The original checks covered node health, official timelocked-vault construction, exact bounded reconstruction, opening validation, live State query, shared-file preview, local watch-only import and user-confirmed official GUI acceptance.

That original test contract was deliberately unfunded. Its zero-slot State result was expected. The test did not prove recovery of a funded contract or a real deposit.

The live-node integration harness has since been extended to test all six template constructors, exact bounded reconstruction, individual slot status and local State/activity journals. Those new checks are automated in the script but still require one new run against the user's local node. The original eight-check milestone remains complete and is not being reset.

## Latest automated verification

GitHub Actions run #188 passed for commit 48918bf52c4db6c36ca3590ef5838afe6b577825. It completed the production dependency audit, TypeScript check, application and bridge unit tests (including the new public gateway tests), production build, source and deploy-ready ZIP packaging, and Windows PowerShell 5.1 helper parsing. The public-mode frontend and one-command launcher were typechecked/built and parsed. The later Tailscale public-port correction and documentation updates are subsequent commits and must pass their own CI run before release.

## Remaining release checks

1. Keep CI green for any subsequent code changes.
2. Run the extended npm run integration:node once against the synchronized local node. This tests the new constructor and local-journal paths without funding or spending.
3. Complete real browser visual QA on desktop and mobile.
4. If using Cloudflare Pages, deploy the static frontend and test whether the browser permits the hosted origin to reach the local loopback bridge. The fully local npm run start workflow remains the reference path.
5. A positive funded-instance and payment-receipt fixture would strengthen evidence, but it must use a deliberately funded test contract and must not risk the user's funds.
