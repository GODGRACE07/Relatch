# Architecture

## System boundary

The browser application is an interface and local workflow coordinator. It must not receive node owner credentials or wallet private keys. A separately deployed bridge performs authenticated, allowlisted RPC requests to a Parano1d node.

```text
Browser UI
  | authenticated, narrow API
  v
Relatch bridge
  | loopback/private RPC only
  v
Parano1d node
```

## Core workflows

### Recover

1. User selects a supported contract template.
2. User supplies the known public constraints.
3. Client validates the input and constructs a bounded candidate set.
4. Candidate results are explicitly marked as candidates, not recovered funds.
5. Official constructor/commitment verification is required before a candidate is marked verified.

### Prove

1. Verify the opening against the official contract protocol.
2. Query a synchronized node for matching instances.
3. Display every matching instance independently with opening identity, slot, creation identifier, amount, and status only when returned by the node.
4. Commitment verification and live instance state remain separate result types.

### Carry

Export only a versioned public contract-opening document. Include receipts only when actually available. Do not include private keys, seed phrases, node credentials, or hidden application secrets.

## Supported templates

- Initial: `timelocked_vault`.
- Next candidate: `refundable_payment`, only after payer, payee, expiry constraints, and fee ceiling are sufficiently constrained.
- Other standard templates remain out of the primary recovery path until their parameter spaces and official constructor behavior are tested.

## Reliability

The UI must represent offline, unsynchronized, unsupported, invalid, empty, and partial responses explicitly. Never turn a timeout into a negative proof or a fabricated zero balance.
