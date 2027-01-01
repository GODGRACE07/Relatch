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
