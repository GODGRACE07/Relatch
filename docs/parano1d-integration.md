# Parano1d integration notes

This document defines the integration boundary. It is not a claim that a live node is already connected.

## Required node behavior

Use the official Parano1d v2.1-compatible node and documented RPC methods. Relevant methods identified during product research include:

- `paranoid_getContractProtocol`
- `paranoid_createObject`
- `paranoid_getObjectInstances`
- `paranoid_getObjectStatus`
- `paranoid_previewObjectCall`
- `paranoid_exportObjectReceipt`
- `paranoid_verifyObjectReceipt`
- `paranoid_walletListObjectReceipts`
- `paranoid_walletWatchObject`
- `paranoid_walletImportObjectReceipt`

Confirm method names, argument shapes, protocol version, and response fields against the installed node's official API before enabling production calls.

## Additional read-only bridge routes

The bridge exposes these routes in addition to the original vault recovery flow:

- `POST /api/object/restore`: calls `paranoid_walletGetObjectOpening` for an opening already retained by this local wallet. It cannot recover arbitrary unknown preimages from a contract address.
- `POST /api/object/status`: calls `paranoid_getObjectStatus` for one slot and exact opening.
- `POST /api/object/states`: pages the local wallet's known State journal with `paranoid_walletListObjectStates`.
- `POST /api/object/activity`: pages locally retained contract-call receipts with `paranoid_walletListObjectReceipts`.
- `POST /api/verify/payment-receipt`: verifies ordinary payment receipts through `paranoid_verifyReceipt`, separately from contract-call receipts. The caller must supply the expected contract address and exact μNOID amount; Relatch requires a matching authenticated output in addition to valid Merkle proof, canonical inclusion and confirmation.

The State, activity and receipt routes require `synced=true`. Cursor pagination is bounded. The UI includes local-wallet restore and ordinary payment receipt verification; State/activity journal APIs are available for the next dedicated UI workflow.

## Contract behavior

All six official ABI 3 templates are supported by the generic bounded constructor route: `timelocked_vault`, `refundable_payment`, `allowance_wallet`, `period_budget_wallet`, `recurring_payment`, and `tranche_vesting`. The UI requires all known public address and numeric terms; selected numeric fields may be supplied as explicit inclusive ranges. Each request is capped at 128 candidates, numeric constructor values use lossless u64 encoding, and only an exact official-constructor address match is accepted. Unknown fixed parameters are never guessed. The legacy dedicated vault and refundable-payment routes remain available.

## State semantics

- A valid opening/commitment does not prove a funded instance exists.
- Each deposit/instance must be displayed separately.
- A receipt is evidence of a recorded network action, not proof of external work.
- An unsynchronized node cannot provide authoritative current-state results.
- Never claim wallet compatibility until the exported file has been imported successfully by the official wallet.

## Shared contract file

The current GUI wallet source defines the v1 JSON shape as:

```json
{
  "format": "parano1d-contract",
  "version": 1,
  "name": "Example contract",
  "opening_hex": "<699-byte opening as hex>",
  "proof": null
}
```

The optional proof object is `{"kind":"call","receipt_hex":"..."}` for a contract-call receipt. Relatch validates the opening using the official custom constructor before importing it with `walletWatchObject`. For an attached call proof, Relatch checks that the receipt's original or successor opening equals the file opening, then asks the node to retain it with `walletImportObjectReceipt`. This build does not yet attach or import `kind: "funding"` proofs.

The exported file uses the official v1 field structure, but the release must still be tested by opening it in the official GUI wallet before declaring the complete F7 round-trip compatible.

## Real local-node verification

A reproducible integration probe is available:

```bash
npm run integration:node
```

Run it on the same computer/container as a fully synchronized Parano1d v2.1+ node. It connects only to a loopback RPC URL (default `http://127.0.0.1:9601`). It does not accept remote RPC URLs, mining credentials, operator credentials, private keys or seed phrases.

The probe uses the active public wallet address when the node provides one, otherwise it asks for a public `o1…` owner address. It then:

1. Reads node, network, contract ABI and sync status.
2. Creates an unfunded `timelocked_vault` definition using the official constructor.
3. Repeats the exact one-candidate search through the Relatch bridge and checks the same opening/address.
4. Validates the opening through the official `custom` constructor.
5. Queries current State for that exact opening.
6. Previews an official `parano1d-contract` v1 JSON file.
7. Offers an explicit, optional watch-only import using `walletWatchObject`.

The test uses a future unlock height and a fee ceiling only. It does not fund, call, close, or broadcast a contract. The watch-only import persists public terms to the local node and is not spending authority.

The probe writes:
- `artifacts/Relatch-live-node-contract.json`: a shared contract file for the official GUI test.
- `artifacts/Relatch-live-node-report.json`: the observed node/network/ABI/State results and check outcomes.

For a Windows machine without a running node, `scripts/setup-parano1d-core.ps1` downloads the official v2.1.0 Windows Core archive, verifies its pinned SHA-256, runs the official hardware preflight, then starts an ordinary non-mining node with RPC bound only to `127.0.0.1:9601`. It stores data under the user's LocalAppData and logs under the Relatch helper folder. Stop only the helper-managed node with `scripts/stop-parano1d-core.ps1`.

A real GUI acceptance check is still a separate step. The current official GUI source provides a Contracts section with an OPEN FILE tab. The user must inspect the file preview and choose ADD TO MY CONTRACTS & OPEN; a backend `walletWatchObject` call alone is not evidence that the GUI accepted the file.
