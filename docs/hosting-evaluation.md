# Hosting qualification for Relatch

This document records the distinction between hosting the Relatch frontend and operating an always-on Parano1d node.

## Frontend

Cloudflare Pages Free is suitable for the static React/Vite frontend. It does not run the full Parano1d Core binary or retain its chain database.

Cloudflare Workers Free includes a daily request allowance, but the documented 10 ms CPU budget is not a substitute for a persistent native node process.

## Node workload

Before choosing a host, check the current official Parano1d hardware and capacity documentation:

- Production x86-64 requires SSE4.1 and PCLMULQDQ.
- Production ARM64 requires NEON and PMULL.
- Run `parano1d --check-hardware` on the exact VM guest; physical host specifications do not prove guest CPU flags.
- The documented receiver qualification used four CPU cores, 8 GiB RAM and no swap.
- Use SSD/NVMe storage and retain room for the current live State plus a complete staged snapshot.
- A public node needs stable outbound connectivity; the docs describe 100 Mbit/s unmetered as a sensible baseline.
- Keep RPC on loopback port 9601.

## Free-tier candidate: Oracle Cloud Always Free

Oracle currently documents 1,500 OCPU-hours and 9,000 GB-hours monthly for Ampere A1, equivalent to 2 OCPUs and 12 GB RAM. The account also has a total of 200 GB block storage. The service is restricted to the account's home region, and capacity may be unavailable.

This is below the documented four-core receiver qualification. It may be worth a non-production experiment if an account already exists and has eligible Always Free resources, but it has not been benchmarked or qualified for Relatch. It must not be represented as a proven host. Oracle states that most signups require a credit card for identity verification, though the card is not charged unless the account is upgraded.

## Decision

- Keep the website on a free static host.
- Do not use a platform that sleeps, lacks persistent disk, or cannot run the node binary for the public node.
- Do not expose raw RPC.
- Try any $0 candidate only after checking CPU instructions, actual storage, sync completion and real request latency.
- If no suitable free host is available, obtain an independently operated community node or use a temporary donated node for the hackathon. Otherwise the no-PC public live experience remains an unmet deployment dependency.

## Official references

- Parano1d hardware: https://docs.parano1d.org/operate/hardware
- Parano1d node setup: https://docs.parano1d.org/getting-started/core
- Oracle Always Free: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- Oracle Free Tier: https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm
- Cloudflare Workers pricing: https://developers.cloudflare.com/workers/platform/pricing/
