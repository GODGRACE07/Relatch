import http from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createBridgeServer } from "./server.mjs";

const DEFAULT_BRIDGE_URL = "http://127.0.0.1:8787";
const DEFAULT_API_PORT = 8790;
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const WINDOW_MS = 60_000;
const DEFAULT_REQUESTS_PER_WINDOW = 120;
const DEFAULT_EXPENSIVE_PER_WINDOW = 12;
const DEFAULT_MAX_CONCURRENT_SEARCHES = 1;
const DEFAULT_MAX_CONCURRENT_REQUESTS = 8;

// Public routes are deliberately limited to stateless construction, verification,
// and current-chain reads. Wallet-local reads/imports and every spending route stay private.
export const PUBLIC_API_ROUTES = new Map([
  ["GET /api/health", "health"],
  ["POST /api/recover/vault", "search"],
  ["POST /api/recover/payment", "search"],
  ["POST /api/recover/template", "search"],
  ["POST /api/instances", "read"],
  ["POST /api/object/status", "read"],
  ["POST /api/verify/opening", "verify"],
  ["POST /api/verify/receipt", "verify"],
  ["POST /api/verify/payment-receipt", "verify"],
  ["POST /api/carry/inspect", "verify"],
]);

function sendJson(response, status, value) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Access-Control-Allow-Origin": "*",
    "Vary": "Origin",
  });
  response.end(JSON.stringify(value));
}

async function readBody(request, maxBytes = MAX_BODY_BYTES) {
  const declaredLength = Number(request.headers["content-length"] ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw Object.assign(new Error("Request body is too large."), { statusCode: 413 });
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) {
      throw Object.assign(new Error("Request body is too large."), { statusCode: 413 });
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function createPublicApiServer({
  bridgeUrl = DEFAULT_BRIDGE_URL,
  apiToken = process.env.RELATCH_PUBLIC_API_TOKEN ?? "",
  fetchImpl = fetch,
  now = Date.now,
  requestsPerWindow = DEFAULT_REQUESTS_PER_WINDOW,
  expensivePerWindow = DEFAULT_EXPENSIVE_PER_WINDOW,
  maxConcurrentSearches = DEFAULT_MAX_CONCURRENT_SEARCHES,
  maxConcurrentRequests = DEFAULT_MAX_CONCURRENT_REQUESTS,
} = {}) {
  const bridge = new URL(bridgeUrl);
  if (
    bridge.protocol !== "http:" ||
    !new Set(["127.0.0.1", "localhost", "[::1]"]).has(bridge.hostname) ||
    bridge.username ||
    bridge.password
  ) {
    throw new Error("The private bridge URL must use HTTP loopback. Never point the public gateway at a remote node or RPC host.");
  }
  if (
    !Number.isSafeInteger(requestsPerWindow) || requestsPerWindow < 1 ||
    !Number.isSafeInteger(expensivePerWindow) || expensivePerWindow < 1 ||
    !Number.isSafeInteger(maxConcurrentSearches) || maxConcurrentSearches < 1 ||
    !Number.isSafeInteger(maxConcurrentRequests) || maxConcurrentRequests < 1
  ) {
    throw new Error("Public API rate and concurrency limits must be positive whole numbers.");
  }
  if (typeof apiToken !== "string" || (apiToken && (apiToken.length < 32 || apiToken.length > 512 || /[\x00-\x1f\x7f]/.test(apiToken)))) {
    throw new Error("RELATCH_PUBLIC_API_TOKEN must be empty or 32-512 characters without control characters.");
  }
  const expectedTokenDigest = apiToken ? createHash("sha256").update(apiToken, "utf8").digest() : null;

  let windowStart = now();
  let requestCount = 0;
  let expensiveCount = 0;
  let activeSearches = 0;
  let activeRequests = 0;

  async function handle(request, response) {
    const remote = request.socket.remoteAddress ?? "";
    if (!new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]).has(remote)) {
      return sendJson(response, 403, { error: "The public API listener is loopback-only. Use the configured HTTPS tunnel." });
    }

    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Max-Age": "600",
        Vary: "Origin",
      });
      return response.end();
    }

    const url = new URL(request.url ?? "/", "http://127.0.0.1:8790");
    const routeKind = PUBLIC_API_ROUTES.get(`${request.method} ${url.pathname}`);
    if (!routeKind) {
      const knownPath = [...PUBLIC_API_ROUTES.keys()].some((route) => route.endsWith(` ${url.pathname}`));
      return sendJson(response, knownPath ? 405 : 404, {
        error: knownPath ? "Method not allowed for this public route." : "This route is not exposed by the public API.",
      });
    }

    if (expectedTokenDigest) {
      const authorization = request.headers.authorization ?? "";
      const suppliedToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
      const suppliedDigest = createHash("sha256").update(suppliedToken, "utf8").digest();
      if (!timingSafeEqual(expectedTokenDigest, suppliedDigest)) {
        return sendJson(response, 401, { error: "This Relatch endpoint requires a valid operator access token." });
      }
    }

    const timestamp = now();
    if (timestamp - windowStart >= WINDOW_MS || timestamp < windowStart) {
      windowStart = timestamp;
      requestCount = 0;
      expensiveCount = 0;
    }
    requestCount += 1;
    const expensive = routeKind === "search";
    if (requestCount > requestsPerWindow) {
      response.setHeader("Retry-After", "60");
      return sendJson(response, 429, { error: "The shared Relatch API has reached its request limit. Try again shortly." });
    }
    if (activeRequests >= maxConcurrentRequests) {
      response.setHeader("Retry-After", "10");
      return sendJson(response, 429, { error: "The shared Relatch service is at capacity. Retry in a moment." });
    }
    if (expensive) {
      expensiveCount += 1;
      if (expensiveCount > expensivePerWindow) {
        response.setHeader("Retry-After", "60");
        return sendJson(response, 429, { error: "The shared recovery-search limit has been reached. Try again shortly." });
      }
      if (activeSearches >= maxConcurrentSearches) {
        response.setHeader("Retry-After", "10");
        return sendJson(response, 429, { error: "The shared recovery service is busy. Retry in a moment." });
      }
      activeSearches += 1;
    }
    activeRequests += 1;

    let body;
    try {
      if (request.method === "POST") body = await readBody(request);
      const target = new URL(url.pathname, bridge);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120_000);
      try {
        const upstream = await fetchImpl(target, {
          method: request.method,
          headers: request.method === "POST" ? { "Content-Type": request.headers["content-type"] ?? "application/json" } : {},
          body: request.method === "POST" ? body : undefined,
          signal: controller.signal,
          redirect: "error",
        });
        const contentType = upstream.headers.get("content-type") ?? "application/json; charset=utf-8";
        const payload = Buffer.from(await upstream.arrayBuffer());
        response.writeHead(upstream.status, {
          "Content-Type": contentType,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
          "Access-Control-Allow-Origin": "*",
          Vary: "Origin",
        });
        response.end(payload);
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      const status = error?.statusCode ?? (error?.name === "AbortError" ? 504 : 502);
      sendJson(response, status, {
        error: error?.message ?? "The private Parano1d service could not complete the request.",
      });
    } finally {
      activeRequests = Math.max(0, activeRequests - 1);
      if (expensive) activeSearches = Math.max(0, activeSearches - 1);
    }
  }

  return http.createServer((request, response) => {
    void handle(request, response);
  });
}

async function listen(server, port, label) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  process.stdout.write(`${label} listening on 127.0.0.1:${port}.\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rpcUrl = process.env.PARANO1D_RPC_URL ?? "http://127.0.0.1:9601";
  const port = Number(process.env.RELATCH_PUBLIC_API_PORT ?? DEFAULT_API_PORT);
  if (!Number.isSafeInteger(port) || port < 1024 || port > 65535 || port === 8787 || port === 9601) {
    throw new Error("RELATCH_PUBLIC_API_PORT must be an unused non-privileged port, default 8790. Do not use the node or private bridge port.");
  }

  const privateBridge = createBridgeServer({ rpcUrl, allowedOrigins: [] });
  const publicApi = createPublicApiServer();
  try {
    await listen(privateBridge, 8787, "Relatch private bridge");
    await listen(publicApi, port, "Relatch public API gateway");
  } catch (error) {
    privateBridge.close();
    publicApi.close();
    throw error;
  }

  process.stdout.write("Only the API gateway port may be exposed through Tailscale Funnel. Never expose 8787 or the Parano1d RPC port 9601.\n");
  const shutdown = () => {
    privateBridge.close();
    publicApi.close();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
