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

For a hosted site using your own local node, run `npm install` once, then start the cross-platform Companion with `npm run companion -- --origin=https://<your-relatch-pages-domain>`. On Windows PowerShell, `scripts/start-companion.ps1` is also available.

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

## Deployment and node connections

Relatch is a static React application with a runtime connection manager. The frontend can be hosted on Cloudflare Pages, while each browser can select a Relatch API endpoint without rebuilding the site.

Connection modes:

- **Local Companion:** A user runs the restricted Relatch bridge beside their own Parano1d node. The node RPC remains on `127.0.0.1:9601`; the bridge listens only on `127.0.0.1:8787`. The hosted website calls the local bridge after the browser grants local-network access.
- **Remote operator endpoint:** A user selects an HTTPS Relatch API operated by themselves or a trusted node operator. Optional bearer-token authentication is supported; the token is kept in the current browser tab and sent only to that HTTPS origin. Do not point the browser at raw Parano1d RPC.
- **Public shared service:** A public Relatch endpoint backed by an independently hosted synchronized node can be configured as the deployment default. No independent shared-node endpoint is currently deployed, so the public no-install experience is not yet complete.

See [docs/independent-connections.md](docs/independent-connections.md), [docs/public-access.md](docs/public-access.md), and [docs/hosting-evaluation.md](docs/hosting-evaluation.md).

Do not expose the node RPC port `9601` or the private bridge port `8787` to the internet. If running the restricted public gateway, expose only its separate allow-listed listener on `8790`. The gateway excludes wallet imports, local wallet history, spending, funding, contract calls, transaction submission and node administration.

Cloudflare Pages can host the static frontend on its free plan. A continuously available public Parano1d node is a separate compute-and-storage requirement. The currently documented free VM allowances have not yet been qualified against Parano1d's production hardware and receiver-capacity guidance. Do not describe the complete public service as $0 or always-on until a real host has passed the official hardware preflight, synchronization, storage and load tests.

For fully local development, run:

```powershell
npm install
npm run start
```

Then open `http://127.0.0.1:5173`. See [docs/security.md](docs/security.md), [docs/parano1d-integration.md](docs/parano1d-integration.md), and [docs/live-node-verification.md](docs/live-node-verification.md) for protocol and verification details.


For a qualified, independently hosted public Parano1d node and restricted Relatch API, see [the public-node deployment guide](docs/public-node-deployment.md). This deployment is separate from Cloudflare Pages and must pass the host preflight and live synchronization checks before being advertised as public.
