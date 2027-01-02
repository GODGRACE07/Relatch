# Independent public node deployment

This is the deployment package for an independently hosted Relatch public API and Parano1d node. It is separate from the Cloudflare Pages website and must run on a server that remains online when the project owner's computer is off.

## Important hosting gate

Do not create a VM or attach a payment method based on advertised CPU specifications alone. Current Parano1d production guidance requires:

- At least the four CPU cores used in receiver qualification.
- At least 8 GiB RAM, with additional headroom for State, traffic and snapshot staging.
- x86-64 guest instructions SSE4.1 + PCLMULQDQ, or ARM64 NEON + PMULL.
- Persistent SSD/NVMe storage with enough room for the live State and a complete staged snapshot.
- Stable outbound connectivity; 100 Mbit/s unmetered is a sensible baseline.
- Inbound TCP 9600 if the node should accept public peers.

Run `bash scripts/preflight-public-host.sh` before provisioning. After installing the official Core binary, `parano1d --check-hardware` is authoritative and must end with `NODE READY`.

**Known $0 limitation:** Oracle Cloud Always Free currently provides 2 OCPUs and 12 GB RAM total for Ampere A1, so it does not meet the four-core receiver qualification. It also requires a credit/debit card for signup verification in most cases. Do not treat it as a qualified Relatch host. A community-operated or sponsor-donated host that meets the requirements is the current no-cost route. Do not upgrade an account or create paid resources for this project without explicit approval.

## Network boundaries

| Port | Purpose | Exposure |
| --- | --- | --- |
| TCP 9600 | Parano1d P2P | Public inbound if operating a useful peer |
| TCP 9601 | Parano1d JSON-RPC | Loopback only |
| TCP 8787 | Relatch private bridge | Loopback only |
| TCP 8790 | Restricted Relatch public gateway | Loopback only, behind Caddy |
| TCP 80/443 | Caddy HTTPS | Public |

Never expose 9601 or 8787. Do not expose 8790 directly. Parano1d RPC has owner-level access on local loopback and includes wallet and process-control methods.

## Install the node

1. Use a qualified 64-bit Linux VM with systemd and persistent disk.
2. Download the official Parano1d Core v2.1.0 archive for the guest architecture from the official [release page](https://github.com/ignotusnemo/parano1d/releases/tag/v2.1.0). Verify its SHA-256 against that release's `SHA256SUMS` before extraction.
3. Run `parano1d --check-hardware`; stop if it does not report `NODE READY`.
4. Install `parano1d` and `parano1d-cli` into `/usr/local/bin`.
5. Create a locked service account and data directory:

```sh
sudo useradd --system --home-dir /var/lib/parano1d --create-home --shell /usr/sbin/nologin parano1d
sudo install -d -o parano1d -g parano1d -m 0750 /var/lib/parano1d/data
sudo install -d -o root -g parano1d -m 0750 /etc/parano1d
sudo cp deploy/public-node/parano1d.toml.example /etc/parano1d/parano1d.toml
sudo chown root:parano1d /etc/parano1d/parano1d.toml
sudo chmod 0640 /etc/parano1d/parano1d.toml
```

6. Install and start the systemd unit:

```sh
sudo cp deploy/public-node/parano1d.service /etc/systemd/system/parano1d.service
sudo systemctl daemon-reload
sudo systemctl enable --now parano1d
sudo journalctl -u parano1d -f
```

Wait for synchronization. Check with `parano1d-cli status`, `parano1d-cli peers` and `parano1d-cli state`. A node that is still syncing must not be advertised as ready for current State or canonical receipt checks.

## Install the Relatch API

Use Node.js 20 or newer. Install the repository at `/opt/relatch`, owned by a dedicated unprivileged `relatch` user. Install production dependencies from the lockfile:

```sh
sudo useradd --system --home-dir /opt/relatch --shell /usr/sbin/nologin relatch
sudo install -d -o relatch -g relatch /opt/relatch /etc/relatch
# Place the checked-out Relatch source in /opt/relatch, then:
cd /opt/relatch
sudo -u relatch npm ci --omit=dev
sudo cp deploy/public-node/relatch-public-api.env.example /etc/relatch/public-api.env
sudo chown root:relatch /etc/relatch/public-api.env
sudo chmod 0640 /etc/relatch/public-api.env
sudo cp deploy/public-node/relatch-public-api.service /etc/systemd/system/relatch-public-api.service
sudo systemctl daemon-reload
sudo systemctl enable --now relatch-public-api
```

Leave `RELATCH_PUBLIC_API_TOKEN` unset for an intentionally public hackathon demo endpoint. If set, every visitor must supply the token in Relatch Settings, which makes the endpoint unsuitable as an anonymous public demo. Never place this token in a `VITE_` variable or commit it.

The gateway exposes only the allow-listed health, bounded recovery, current State, opening/receipt verification and shared-file inspection routes. It does not expose wallet import, private journals, spending, funding, contract calls, transaction submission, arbitrary RPC or node administration. Rate and concurrency limits are process-local; use host-level monitoring and edge abuse controls before inviting unrestricted traffic.

## Publish HTTPS with Caddy

Point a DNS A record for a hostname you control to the server's public IPv4 address. Ensure TCP 80 and 443 reach Caddy. Install Caddy, then:

```sh
sudo cp deploy/public-node/Caddyfile.example /etc/caddy/Caddyfile
# Edit the hostname in /etc/caddy/Caddyfile first.
sudo systemctl reload caddy
```

Caddy terminates HTTPS and proxies only to the loopback gateway on 8790. Keep 8790, 8787 and 9601 blocked at the provider firewall.

## Connect the website

Set the Cloudflare Pages production environment variable `VITE_RELATCH_BRIDGE_URL` to the HTTPS API origin, for example `https://relatch-api.example.org`, then trigger a new Pages build. Alternatively, visitors can enter the HTTPS endpoint in Relatch Settings and choose **Test & save endpoint**.

Verify from a separate device:

- `GET https://YOUR_API_HOST/api/health` reports `connected: true`, ABI 3 and `synced: true`.
- A real recovery request uses the official node constructor and returns only an exact target-address match.
- Opening verification, current State and receipt checks return live node-backed results.
- The service remains available after the project owner's laptop is shut down.
- The public edge cannot reach raw RPC, private bridge or node administration routes.

Do not mark the public shared-node experience complete until these checks pass from outside the host network.
