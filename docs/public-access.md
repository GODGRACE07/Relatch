# Public access and independent node connections

Relatch's website is a static React application. Live contract recovery, node-backed opening validation, current State queries and receipt verification require a live Parano1d node through the restricted Relatch API. The website and the node are separate services.

## Current architecture status

- Cloudflare Pages can serve the static frontend.
- The browser now has a Connection Manager. It lets each visitor choose and test a Relatch API endpoint, then stores that choice in that browser.
- A user's own Parano1d node can be used through the local Relatch bridge/Companion.
- A remote node can be used only through an HTTPS Relatch API endpoint protected by its operator.
- **An independent public shared-node endpoint has not yet been deployed.** Until one exists, a visitor without a node cannot run live node-backed workflows merely by opening the website. Do not imply that the public shared experience is ready.

## Deploy the static frontend to Cloudflare Pages

The repository is configured as a static Vite site. In Cloudflare Dashboard:

1. Open **Workers & Pages**, choose **Create application**, then select **Pages** / **Import an existing Git repository**.
2. Connect GitHub and select `GODGRACE07/Relatch`.
3. Set production branch to `main`.
4. Set the root directory to `/`.
5. Set build command to `npm install && npm run build`.
6. Set build output directory to `dist`.
7. Leave `VITE_RELATCH_BRIDGE_URL` unset until an independently hosted public Relatch API is available. The runtime Connection Manager will let each visitor choose a local Companion or a trusted HTTPS Relatch API in Settings.
8. Deploy. Cloudflare Pages will provide the public `pages.dev` URL and automatically deploy later pushes to `main`.

The static site uses Cloudflare Pages Free static asset hosting. Do not add Pages Functions or Workers for the Parano1d node: the full node needs persistent native compute and storage, which Pages does not provide.

## Local Companion: use your own node

Requirements: Parano1d Core v2.1+ (ABI 3), Node.js 20+, the Relatch repository and a synchronized local node.

1. Start the Parano1d node locally. Keep its RPC bound to `127.0.0.1:9601`.
2. Clone the Relatch repository on the same machine and install dependencies with `npm install`.
3. Start the cross-platform Companion with the exact HTTPS origin of the hosted website (no path or trailing slash):

```bash
npm run companion -- --origin=https://<your-relatch-pages-domain>
```

The Companion checks the local node's ABI 3 protocol and synchronization status, binds the bridge only to loopback, and allows only the exact supplied HTTPS website origin. It does not start or expose the node itself. This command works on Windows, macOS and Linux with Node.js 20 or newer.

For Windows PowerShell 5.1, the convenience helper remains available:

```powershell
.\scripts\start-companion.ps1 -WebsiteOrigin "https://<your-relatch-pages-domain>"
```

For a manual launch, use:

```powershell
$env:PARANO1D_RPC_URL = "http://127.0.0.1:9601"
$env:RELATCH_ALLOWED_ORIGINS = "https://<your-relatch-pages-domain>"
npm install
npm run bridge
```

4. Keep the terminal and Parano1d node running. Do not expose ports 8787 or 9601 through a router or public tunnel.
5. Open the hosted Relatch website, go to Settings, enter `http://127.0.0.1:8787`, and select **Test & save endpoint**.
6. If the browser asks for permission to access local devices or the local network, allow it for the Relatch site. Browser support and permission prompts vary; validate the target browser before relying on this path.

On macOS/Linux, the equivalent launch is:

```sh
PARANO1D_RPC_URL=http://127.0.0.1:9601 \
RELATCH_ALLOWED_ORIGINS=https://<your-relatch-pages-domain> \
npm run bridge
```

The bridge checks the exact browser Origin, accepts only loopback callers and connects only to loopback RPC. It includes the Private Network Access preflight response. It does not expose wallet credentials to the website.

For local development on the same machine, use `npm run start` and open `http://127.0.0.1:5173`.

## Remote node endpoint

The Connection Manager accepts:
- HTTPS endpoint URLs, for remote or hosted Relatch APIs.
- HTTP only for loopback addresses (`localhost`, `127.0.0.1`, `[::1]`).

A remote endpoint must run the Relatch API, not raw Parano1d JSON-RPC. Its operator must:
- keep Parano1d RPC private;
- expose only allow-listed Relatch routes;
- authenticate administrative/private routes;
- use TLS and rate limits;
- disclose whether requests use a shared node and how request data is retained.

Do not put API keys, passwords, seed phrases or private keys in endpoint URLs. Do not send wallet secrets to a shared endpoint.

## Public shared service: deployment requirement

For visitors with no local node to test real workflows, Relatch needs an independently operated public API backed by a synchronized Parano1d node. This service must not run on the project owner's laptop.

The existing `bridge/public-server.mjs` provides a restricted public gateway on loopback port 8790. It permits only:
- node/protocol health;
- bounded constructor recovery for the supported ABI 3 templates;
- current State/slot reads;
- opening validation;
- contract-call and ordinary payment receipt verification;
- shared contract-file inspection.

It does not expose raw RPC, wallet imports, private wallet journals, spending, funding, contract calls, transaction submission or node administration. It has process-local rate and concurrency limits; this is a single-node demonstration gateway, not a multi-tenant production API.

A hosted deployment must run `bridge/public-server.mjs` beside a synchronized node and expose only port 8790 through a TLS/authenticated reverse proxy or equivalent. Never expose ports 8787 or 9601.

The public endpoint URL can then be set as the Pages build variable `VITE_RELATCH_BRIDGE_URL`, which becomes the default connection. The runtime Connection Manager still lets visitors switch to their own node endpoint.

For a private remote operator endpoint, set `RELATCH_PUBLIC_API_TOKEN` only in the API server environment. Use a random value of at least 32 characters. In Relatch Settings, paste it into the optional Operator Access Token field. The browser sends it only as an Authorization header to the selected HTTPS origin and stores it in the current tab's session storage. Do not publish this token or put it in any `VITE_` variable. Leave the server token unset for an intentionally public judge endpoint; apply host-level protections, usage limits and monitoring as appropriate.

## Hosting and the $0 constraint

Cloudflare Pages is suitable for the static frontend. It does not run a persistent Parano1d node.

Parano1d's current production hardware guidance requires SSE4.1 + PCLMULQDQ on x86-64 or NEON + PMULL on ARM64. Its receiver qualification used four CPU cores and 8 GiB RAM; it also calls for SSD/NVMe storage and sufficient extra disk for snapshot staging. Every proposed VM must pass `parano1d --check-hardware` on the actual guest and then complete synchronization and live API testing.

Oracle's current Always Free Ampere allowance is 2 OCPUs and 12 GB RAM, with 200 GB block storage. That is below the four-core receiver qualification, so it is a possible experiment only, not a verified production recommendation. Oracle says most signups require a credit card for identity verification. Do not create paid resources or upgrade the account. Any node host must be checked for current eligibility, guest-visible CPU instructions, disk sufficiency, sync stability and egress limits before use.

Until a host passes those checks, the $0 claim applies only to static frontend hosting, not to a guaranteed always-on public node/API.

## Verification checklist

- [ ] Cloudflare Pages deployment returns the real website over HTTPS.
- [ ] Connection Manager rejects insecure remote HTTP URLs.
- [ ] Connection Manager accepts a local Companion only after an ABI 3 health check.
- [ ] A different browser can connect to its own local Companion.
- [ ] A remote HTTPS Relatch API can be selected and tested.
- [ ] Public node host passes the official hardware check.
- [ ] Public node is fully synchronized and survives restart.
- [ ] A second device with the project owner's laptop powered off can complete real recovery and verification using the public endpoint.
- [ ] The public gateway cannot reach wallet/private or arbitrary RPC routes.
