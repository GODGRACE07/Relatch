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

## Contract behavior

The first supported template is `timelocked_vault`. Its public opening parameters include owner, unlock height, and maximum fee. The official constructor must be the source of truth for encoding and commitment verification.

`refundable_payment` is a later constrained path. Do not infer or silently fill unknown payer, payee, expiry, or fee values.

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
