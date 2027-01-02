# Public judge access

Relatch can expose its shared, read-only judge workflow without exposing the Parano1d node RPC. This zero-cost setup is intended for a hackathon demonstration, not as an always-on production service.

## Architecture

- Render Static Site serves the React frontend.
- The user's synchronized Parano1d node remains on `127.0.0.1:9601`.
- `npm run public:api` starts the existing private bridge on `127.0.0.1:8787` and a separate public API gateway on `127.0.0.1:8790`.
- Tailscale Funnel listens publicly on HTTPS port `443` and forwards to `http://127.0.0.1:8790`. The gateway remains loopback-only; the node RPC and private bridge are not exposed.
- The Render frontend calls the HTTPS Funnel URL using `VITE_RELATCH_BRIDGE_URL`.

The public gateway forwards only an explicit allowlist of stateless constructor, current-chain read, opening-validation, and receipt-verification routes. It has global request limits (120 requests/minute), recovery-search limits (12 searches/minute), a one-search concurrency limit, and an eight-request concurrency limit.

## Create the Render site from this repository

The repository includes a root-level `render.yaml` Blueprint for the frontend. In the Render Dashboard:

1. Choose **New > Blueprint** and connect `https://github.com/GODGRACE07/Relatch` on branch `main`.
2. Review the proposed `relatch` Static Site. The Blueprint uses `npm ci && npm run build`, publishes `dist`, enables automatic deploys and pull-request previews, and rewrites client-side routes to `/index.html`.
3. Approve **Deploy Blueprint**. Render will build and publish the frontend and provide its `onrender.com` URL.
4. Once the Tailscale Funnel URL exists, open the Static Site's **Environment** settings and add `VITE_RELATCH_BRIDGE_URL` with the exact public HTTPS gateway URL. This is a build-time Vite variable, so save it and trigger a new deploy.
5. Verify the gateway separately at `https://<actual-funnel-hostname>/api/health`, then verify the Render site from a second device.

The Blueprint intentionally does not invent or hardcode a gateway hostname. Until `VITE_RELATCH_BRIDGE_URL` is set to the live Funnel URL and the frontend is rebuilt, the site can load but live node-backed features will not connect. The Render Static Site hosts only the frontend; it does not host the Parano1d node or public API gateway.

## Start the public API on Windows

Requirements: a synchronized Parano1d node, Node.js 20+, and the Tailscale client signed into a Personal tailnet where Funnel is enabled.

In PowerShell from the Relatch repository, the one-command launcher is:

```powershell
.\scripts\start-public-demo.ps1
```

It checks that Node.js and the Tailscale CLI are installed, starts the private bridge and restricted gateway, confirms that the local node reports synced, then starts Tailscale Funnel. It prints the public HTTPS URL. Press Ctrl+C to stop the tunnel and the gateway. The Parano1d node itself is not stopped.

For manual startup, use:

```powershell
npm install
$env:PARANO1D_RPC_URL = "http://127.0.0.1:9601"
npm run public:api
```

Keep that terminal open. It starts both the private bridge and the public API gateway. The service binds to loopback only.

In a second PowerShell terminal:

```powershell
tailscale funnel --https=443 http://127.0.0.1:8790
```

Complete any approval step shown by Tailscale. Funnel's public listener must use HTTPS port `443`, `8443`, or `10000`; this setup uses `443` and forwards privately to the gateway on `8790`. Copy the HTTPS URL printed by Funnel, such as `https://relatch-api.example-tailnet.ts.net`. The actual hostname is assigned by the user's tailnet and must not be guessed.

## Connect the Render frontend

In Render, open the Relatch Static Site's Environment settings and set:

```text
VITE_RELATCH_BRIDGE_URL=https://<actual-funnel-hostname>
```

Trigger a new deploy after changing the environment variable. Open the Render site and confirm the node status reads connected, ABI 3, MAINNET (or the actual configured network), and synced.

The judge opens only the Render website. Judges do not need a Tailscale account or a local Parano1d installation to use the public API routes.

## Public and local-only capabilities

Public API routes:

- Node/protocol health.
- Bounded recovery for all six official ABI 3 templates.
- Current State instance lookup and individual slot status.
- Opening validation and contract-call/payment receipt verification.
- Shared contract file preview.

Local-wallet routes intentionally remain private:

- Restore of an opening already retained in a local wallet.
- Locally retained State and activity journals.
- Importing a shared contract into a local wallet.

Those operations are personal to a user's node wallet. They are not proxied to the shared service's wallet and the public gateway does not offer spending, funding, contract-call, transaction submission, arbitrary RPC, or node administration methods.

## Important operating limits

- The laptop hosting the node, bridge, gateway and Funnel must remain powered, connected to the internet, and running the synced node and both processes. If it sleeps, disconnects, or shuts down, public live functions become unavailable.
- Tailscale Funnel is a free public HTTPS tunnel, but it is documented as beta and has non-configurable bandwidth limits. The gateway also enforces shared quotas, so heavy public use can receive HTTP 429 responses.
- This does not provide a 24/7 hosted node or a production availability guarantee. A permanently available service needs a continuously running node host with sufficient CPU, memory and persistent storage.
- Never expose ports `8787` or `9601` through Tailscale Funnel, a reverse proxy, router port-forward, or firewall. Tailscale's public HTTPS listener is `443`; it forwards to the loopback gateway at `8790`.
- Never add wallet secrets, seed phrases, private keys, or operator credentials to Render environment variables or browser configuration.

## Verify the setup

1. Open the Funnel URL with `/api/health` appended. Confirm the JSON reports `connected: true`, ABI version 3, and `synced: true`.
2. Open the Render site in a private/incognito browser or on another device and confirm it reaches the same live API.
3. Test one bounded search against a deliberately unfunded test contract before allowing judges to use the live node.
4. Confirm attempts to call `/api/carry/import`, `/api/object/activity`, or arbitrary RPC paths return 404.
