import { pathToFileURL } from "node:url";

const RPC_URL = process.env.PARANO1D_RPC_URL ?? "http://127.0.0.1:9601";
const BRIDGE_HOST = "127.0.0.1";
const BRIDGE_PORT = 8787;
const BRIDGE_URL = `http://${BRIDGE_HOST}:${BRIDGE_PORT}`;

function parseWebsiteOrigin() {
  const argument = process.argv.slice(2).find((item) => item.startsWith("--origin="));
  const raw = argument?.slice("--origin=".length) || process.env.RELATCH_WEBSITE_ORIGIN || "";
  if (!raw) {
    throw new Error("Supply the deployed website origin: npm run companion -- --origin=https://relatch.pages.dev");
  }
  let origin;
  try { origin = new URL(raw); }
  catch { throw new Error("The website origin must be a valid HTTPS URL."); }
  if (origin.protocol !== "https:" || origin.origin !== raw || origin.username || origin.password || origin.pathname !== "/") {
    throw new Error("Supply the exact HTTPS website origin only, without a path, query, fragment or credentials.");
  }
  return origin.origin;
}

function validateRpcUrl(raw) {
  let rpc;
  try { rpc = new URL(raw); }
  catch { throw new Error("PARANO1D_RPC_URL must be an HTTP loopback URL."); }
  if (rpc.protocol !== "http:" || !new Set(["127.0.0.1", "localhost", "[::1]"]).has(rpc.hostname) || rpc.username || rpc.password) {
    throw new Error("Parano1d RPC must remain on HTTP loopback, such as http://127.0.0.1:9601. Remote RPC is never supported.");
  }
  return rpc.toString();
}

async function rpcCall(rpcUrl, method) {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }),
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await response.json();
  if (!response.ok || payload.error || !Object.prototype.hasOwnProperty.call(payload, "result")) {
    throw new Error(`Parano1d ${method} failed: ${payload?.error?.message ?? `HTTP ${response.status}`}`);
  }
  return payload.result;
}

async function main() {
  const websiteOrigin = parseWebsiteOrigin();
  const rpcUrl = validateRpcUrl(RPC_URL);
  const [protocol, _chain, status] = await Promise.all([
    rpcCall(rpcUrl, "paranoid_getContractProtocol"),
    rpcCall(rpcUrl, "paranoid_getChainInfo"),
    rpcCall(rpcUrl, "paranoid_getNodeStatus"),
  ]);
  if (Number(protocol?.abi_version) !== 3) {
    throw new Error(`Relatch requires Parano1d contract ABI 3; this node reports ${protocol?.abi_version ?? "unknown"}.`);
  }
  if (status?.synced !== true) {
    process.stderr.write("Warning: this node is not synchronized. Constructor recovery may work, but current State and canonical receipt checks remain unavailable until sync completes.\n");
  }

  const { createBridgeServer } = await import("../bridge/server.mjs");
  const server = createBridgeServer({ rpcUrl, allowedOrigins: [websiteOrigin] });
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(BRIDGE_PORT, BRIDGE_HOST, resolveListen);
  });

  try {
    const healthResponse = await fetch(`${BRIDGE_URL}/api/health`, { signal: AbortSignal.timeout(12_000) });
    const health = await healthResponse.json();
    if (!healthResponse.ok || health.connected !== true || health.node?.abiVersion !== 3) {
      throw new Error(health.message ?? "The local Relatch bridge did not pass its post-start health check.");
    }
    process.stdout.write("\nRELATCH COMPANION READY\n");
    process.stdout.write(`Website origin: ${websiteOrigin}\n`);
    process.stdout.write(`Parano1d network: ${health.node.testnet ? "TESTNET" : "MAINNET"} · ABI ${health.node.abiVersion}\n`);
    process.stdout.write(`Node height: ${health.node.chainHeight} · ${health.node.synced ? "SYNCED" : "NOT SYNCED"}\n`);
    process.stdout.write(`Bridge: ${BRIDGE_URL} (loopback only)\n`);
    process.stdout.write("Parano1d RPC remains private on loopback. Only the exact Relatch website origin is allowed.\n");
    process.stdout.write("Open Relatch Settings and select Use this device. Keep this terminal and your Parano1d node running.\n");
    process.stdout.write("Press Ctrl+C to stop the Companion.\n\n");
  } catch (error) {
    await new Promise((resolveClose) => server.close(resolveClose));
    throw error;
  }

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  await new Promise((resolveClose) => server.once("close", resolveClose));
  process.removeListener("SIGINT", shutdown);
  process.removeListener("SIGTERM", shutdown);
  process.stdout.write("Relatch Companion stopped.\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`Relatch Companion: ${error.message}\n`);
    process.exitCode = 1;
  });
}
