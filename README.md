# Relatch

**Recover · Prove · Carry**

Relatch is a local-first companion for reconstructing constrained Parano1d contract openings, validating them through the official constructor, inspecting live contract State, verifying receipts, and carrying official shared contract files between tools.

> Relatch does not recover wallet private keys, bypass contract constraints, or guarantee recovery when required opening parameters are unknown. A verified opening is not proof that a contract instance is funded or spendable.

## Product scope

- **Recover:** bounded candidate generation for all six official ABI 3 templates using the official constructor and a 128-candidate cap per search. Numeric parameters may be searched as explicit ranges; all other public terms must be supplied.
- **Prove:** validate a 699-byte opening with the official Parano1d ABI, inspect matching live State instances on a synced node, and verify contract receipts separately.
- **Carry:** export and import the official `parano1d-contract` v1 JSON shape. Public terms are exported without secrets; a matching verified contract-call receipt can optionally travel with them. Funding-receipt attachments are not yet supported.

## Development status

The repository includes a responsive client, a loopback-only Node bridge, bounded constructor search across all six official templates, ABI validation, live State paging and slot status, local-wallet opening restore, locally retained State/activity journals, separate contract-call and ordinary payment receipt verification, and official shared-file preview/import routes. GitHub Actions verifies TypeScript, tests and the production build. A repeatable live-node probe is included as `npm run integration:node`. It tests against a synced local v2.1+ node. The official GUI wallet file acceptance was user-confirmed on 2027-01-01; new changes still require a fresh end-to-end visual review.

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
npm run start
```

Run checks:

```bash
npm run typecheck
npm run test
npm run build
npm run integration:node
```

For the live-node and official GUI wallet check, follow [docs/live-node-verification.md](docs/live-node-verification.md). See [docs/architecture.md](docs/architecture.md), [docs/security.md](docs/security.md), and [docs/parano1d-integration.md](docs/parano1d-integration.md).

## Deployment and public judge access

Relatch has two operating modes:

- **Public judge mode:** The React frontend is hosted as a free Render Static Site and calls a restricted HTTPS API gateway backed by a synchronized Parano1d node.
- **Local wallet mode:** A user runs Relatch and the private bridge on the same computer as their own Parano1d node to access wallet-local restore, journals and shared-file import.

The node RPC stays on `127.0.0.1:9601`, and the private bridge stays on `127.0.0.1:8787`. Do not expose either port publicly. The public gateway on `127.0.0.1:8790` forwards only allow-listed stateless construction, current-chain read, opening-validation and receipt-verification routes. It explicitly excludes wallet imports, local wallet history, spending, funding, transaction submission and node administration.

For the zero-cost judge setup, see [docs/public-access.md](docs/public-access.md). In summary:

1. Publish the frontend as a Render Static Site with build command `npm run build` and publish directory `dist`.
2. On the computer running the synchronized Parano1d node, start `npm run public:api`.
3. Expose only the gateway with `tailscale funnel --https=443 http://127.0.0.1:8790`. Tailscale's public HTTPS listener is port 443; it forwards to the private loopback gateway on 8790.
4. Set Render's `VITE_RELATCH_BRIDGE_URL` to the HTTPS Funnel URL and redeploy.

The public gateway has global request limits and a recovery-search concurrency limit. Tailscale Funnel is free but beta, and the node computer must remain powered on, connected and synchronized. This makes a shareable hackathon judge environment, not a guaranteed 24/7 production service. Wallet-local actions remain available through each user's own local installation.

For fully local development, run:

```powershell
npm install
npm run start
```

Then open `http://127.0.0.1:5173`. See [docs/security.md](docs/security.md), [docs/parano1d-integration.md](docs/parano1d-integration.md), and [docs/live-node-verification.md](docs/live-node-verification.md) for protocol and verification details.
