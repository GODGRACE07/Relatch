# Relatch

**Recover · Prove · Carry**

Relatch is a local-first companion for reconstructing constrained Parano1d contract openings, verifying them against the contract commitment, and carrying compatible opening files and receipts between tools.

> Relatch does not recover wallet private keys, bypass contract constraints, or guarantee recovery when required opening parameters are unknown. A verified opening is not proof that a contract instance is funded or spendable.

## Product scope

- **Recover:** bounded candidate generation for supported standard contracts, beginning with `timelocked_vault`.
- **Prove:** validate a 699-byte opening with the official Parano1d ABI, inspect matching live State instances on a synced node, and verify contract receipts separately.
- **Carry:** export a wallet-compatible contract opening and available receipts. Receipt verification is distinct from live-state verification.

## Development status

This repository is the clean implementation workspace. Features are marked as implemented only after their behavior has been tested. Live Parano1d node integration and official wallet import require environment-backed integration tests; a frontend build alone does not establish those capabilities.

## Stack

- React + TypeScript + Vite
- Local-first browser UI
- A local Node.js bridge for loopback node RPC access
- Official Parano1d node RPC and contract APIs

## Safety principles

- Never request or store wallet private keys or seed phrases.
- Never expose an unauthenticated Parano1d RPC endpoint publicly.
- Do not fabricate balances, instances, receipts, or recovery results.
- Clearly distinguish candidate generation, commitment verification, and live funded state.
- Keep node credentials and sensitive configuration out of the browser bundle.

## Getting started

Requirements: Node.js 20 or newer.

```bash
npm install
npm run bridge
# In another terminal:
npm run dev
```

Run checks:

```bash
npm run typecheck
npm run test
npm run build
```

See [docs/architecture.md](docs/architecture.md), [docs/security.md](docs/security.md), and [docs/parano1d-integration.md](docs/parano1d-integration.md).
