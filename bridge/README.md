# Relatch local Parano1d bridge

The bridge is a deliberately narrow local adapter. It binds only to `127.0.0.1:8787` and only sends RPC to a loopback Parano1d endpoint. Never publish port 8787 or the Parano1d RPC port.

## Start

Run the bridge on the same machine/container as the Parano1d node:

```bash
npm run start
```

Optional configuration:

```bash
PARANO1D_RPC_URL=http://127.0.0.1:9601
RELATCH_ALLOWED_ORIGIN=http://127.0.0.1:5173
```

The bridge has no generic RPC proxy. It allows only:
- `paranoid_getContractProtocol` and `paranoid_getChainInfo` for health.
- `paranoid_createObject` for bounded timelocked-vault reconstruction.
- `paranoid_getObjectInstances` for a supplied opening.
- `paranoid_verifyObjectReceipt` for an imported contract receipt.

## Recovery semantics

A search requires the exact known owner and target contract address, plus bounded decimal-string ranges for unlock height and maximum fee. Every candidate is produced by the official node constructor. The bridge compares the returned address with the target and returns an opening only for an exact match. It never broadcasts or funds an object.

The search limit is 128 candidates and is enforced server-side. A no-match result means only that no candidate matched inside the supplied ranges.

## Safety

- Node RPC remains on loopback and is never exposed by this bridge.
- Browser origin is checked against a small allowlist.
- The bridge binds to loopback and rejects non-loopback RPC URLs.
- Startup uses the single `npm run start` command to launch both the bridge and Vite UI.
- Current State queries and contract-receipt verification are blocked by the bridge unless `paranoid_getNodeStatus` reports `synced: true`.
- Constructor-based opening search and ABI validation do not require chain sync; they require the local contract API.
- Browser input is never allowed to choose arbitrary RPC methods.
- Heights and micronoid values remain decimal strings and are range-checked as u64.
- Private keys, seed phrases, wallet funding, contract calls, and wallet mutation methods are not proxied.

## Shared contract files

- `POST /api/carry/inspect` accepts the official `parano1d-contract` v1 JSON structure, validates the opening via the installed node's custom constructor, and checks an optional contract-call receipt against the same opening.
- `POST /api/carry/import` performs the explicit local import. It calls `walletImportObjectReceipt` for an attached, verified call receipt and `walletWatchObject` to save the opening in the local node's watched contract library.
- The current build accepts `proof.kind = "call"` only. Funding payment receipts require a different verification path and are not silently accepted.
- This is local-node import. It is not a cloud wallet or private-key recovery service.
