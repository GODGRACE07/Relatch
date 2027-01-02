# Architecture

Relatch is a Parano1d contract-recovery and verification application. The public website is a static React/Vite frontend; live node-backed workflows use a separate restricted Relatch API.

## Deployment boundary

```text
Relatch website (Cloudflare Pages)
       |
       | HTTPS to a selected Relatch API
       v
Restricted Relatch bridge / public gateway
       |
       | loopback-only JSON-RPC
       v
Parano1d Core node (ABI 3)
```

Each browser selects its own endpoint in Settings. Supported connection choices are a local Companion beside the user's node, a trusted HTTPS remote operator endpoint, or an independently hosted public shared endpoint. The shared public endpoint is a deployment requirement and must not be represented as live until a real synchronized node is hosted separately from the project owner's laptop.

Parano1d JSON-RPC stays on `127.0.0.1:9601`. The local bridge listens on `127.0.0.1:8787`; the optional restricted public gateway listens on loopback port `8790`. Only the restricted gateway may be published through a TLS/authenticated edge. Never expose raw Parano1d RPC, local wallet history, seed phrases, private keys, spending or transaction submission through the public service.

Remote operator endpoints may require an optional bearer token. The browser sends it only to the selected HTTPS origin and stores it in tab-scoped session storage. API operators remain responsible for TLS, limits, monitoring and stronger user authentication where needed.

## Core workflows

### Recover

Bounded candidate reconstruction supports all six official ABI 3 templates:

- `timelocked_vault`
- `refundable_payment`
- `allowance_wallet`
- `period_budget_wallet`
- `recurring_payment`
- `tranche_vesting`

Users supply all fixed public terms and explicit numeric search ranges. A request is limited to at most 128 candidates. The official Parano1d constructor derives each candidate, and Relatch accepts only an exact match to the target address. A bounded search with no match does not prove that no valid opening exists outside the supplied bounds.

### Prove

Relatch validates a 699-byte opening using the official contract protocol. It then queries a synchronized node for current State and slot information. Contract-call receipts and ordinary payment receipts use separate verification paths. Contract-call receipt checks are anchored to a selected chain tip and detect a tip change during verification.

A valid opening is not proof that an instance is funded. A receipt proves historical evidence, not that an output remains unspent. Current State is reported separately and only when returned by a synchronized node.

### Carry

Relatch exports and previews the official `parano1d-contract` v1 JSON format. A compatible public opening can be carried between tools. The public API may inspect files but does not import data into a user's private wallet. Local watch-only import remains local to the user's own node. Funding/payment receipt attachments are verified separately and are not yet supported as an attachment in the shared-file format.

## Data boundaries

The browser must never receive node owner credentials or wallet private keys. Endpoint selection is browser-local. Local wallet State/activity journals are node-local records, not a global archive. The public gateway exposes only allow-listed recovery, verification, health and current State/slot reads. It does not expose wallet restore/import, activity journals, local State journals, spending, funding, contract calls, transaction submission or node administration.

## Reliability

Represent offline, unsynchronized, unsupported, invalid, empty, timed-out and partial responses explicitly. Never turn a timeout into a negative proof or fabricate balances, instances, receipts or recovery results.
