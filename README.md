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

## Deployment

Relatch has two deliberately separate parts:

- The React frontend can be published as a static Cloudflare Pages site.
- The Parano1d JSON-RPC bridge must remain on the user's own computer and binds only to `127.0.0.1:8787`. It connects to the local node at `127.0.0.1:9601`. Do not deploy the bridge or expose the node RPC publicly.

For the most reliable first deployment, connect the public GitHub repository to Cloudflare Pages in the Cloudflare dashboard and set:

- Build command: `npm run build`
- Build output directory: `dist`
- Build environment variable: `VITE_RELATCH_BRIDGE_URL=http://127.0.0.1:8787`

Alternatively, authenticate Wrangler with your Cloudflare account and run:

```powershell
$env:VITE_RELATCH_BRIDGE_URL = "http://127.0.0.1:8787"
npm run deploy:pages
```

Wrangler's current native Windows support requires Windows 11. If this laptop is on Windows 10, use the Cloudflare dashboard/GitHub integration or deploy from a Linux GitHub Actions runner instead.

After the first Pages deployment, copy its exact HTTPS origin (for example, `https://relatch.pages.dev`). On the computer running the local bridge, set that origin in the private environment before starting the bridge:

```powershell
$env:RELATCH_ALLOWED_ORIGINS = "https://relatch.pages.dev"
npm run bridge
```

Keep the bridge and Parano1d node running locally. The hosted frontend must be allowed by the browser to access loopback services; browser local-network permissions and mixed-content policies can vary. If the browser blocks that connection, use the fully local workflow instead:

```powershell
npm install
npm run start
```

Then open `http://127.0.0.1:5173`. This local workflow is the reference deployment and does not depend on browser cross-origin loopback access. Cloudflare Pages publishes only the frontend; it does not make your local node available to other people.
