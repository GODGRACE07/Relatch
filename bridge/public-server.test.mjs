import test from "node:test";
import assert from "node:assert/strict";
import { createPublicApiServer, PUBLIC_API_ROUTES } from "./public-server.mjs";

async function withServer(server, run) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("public route table contains only safe stateless and read-only endpoints", () => {
  assert.equal(PUBLIC_API_ROUTES.get("GET /api/health"), "health");
  assert.equal(PUBLIC_API_ROUTES.get("POST /api/recover/template"), "search");
  assert.equal(PUBLIC_API_ROUTES.get("POST /api/instances"), "read");
  assert.equal(PUBLIC_API_ROUTES.has("POST /api/carry/import"), false);
  assert.equal(PUBLIC_API_ROUTES.has("POST /api/object/restore"), false);
  assert.equal(PUBLIC_API_ROUTES.has("POST /api/object/activity"), false);
  assert.equal(PUBLIC_API_ROUTES.has("POST /api/object/states"), false);
});

test("public gateway forwards an allow-listed health request with wildcard CORS", async () => {
  const calls = [];
  const server = createPublicApiServer({
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ connected: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });

  await withServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: "https://relatch.onrender.com" },
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual(await response.json(), { connected: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "http://127.0.0.1:8787/api/health");
  });
});

test("optional bearer authentication protects a remote operator endpoint", async () => {
  const token = "relatch-test-token-with-at-least-32-characters";
  let calls = 0;
  const server = createPublicApiServer({
    apiToken: token,
    fetchImpl: async () => {
      calls += 1;
      return new Response(JSON.stringify({ connected: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });

  await withServer(server, async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/api/health`)).status, 401);
    const incorrect = await fetch(`${baseUrl}/api/health`, {
      headers: { Authorization: "Bearer incorrect-token-that-is-long-enough-to-test" },
    });
    assert.equal(incorrect.status, 401);
    const accepted = await fetch(`${baseUrl}/api/health`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(accepted.status, 200);
    assert.deepEqual(await accepted.json(), { connected: true });
    assert.equal(calls, 1);
  });
});

test("public gateway rejects weak configured bearer tokens", () => {
  assert.throws(() => createPublicApiServer({ apiToken: "short" }), /32-512 characters/);
});

test("private wallet and mutating routes are never forwarded", async () => {
  let calls = 0;
  const server = createPublicApiServer({
    fetchImpl: async () => {
      calls += 1;
      return new Response("{}", { status: 200 });
    },
  });

  await withServer(server, async (baseUrl) => {
    for (const pathname of ["/api/carry/import", "/api/object/restore", "/api/object/activity", "/api/object/states"]) {
      const response = await fetch(`${baseUrl}${pathname}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(response.status, 404, pathname);
    }
    assert.equal(calls, 0);
  });
});

test("expensive recovery searches have a global rate limit", async () => {
  const server = createPublicApiServer({
    expensivePerWindow: 1,
    fetchImpl: async () => new Response(JSON.stringify({ status: "no_match_within_bounds" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  });

  await withServer(server, async (baseUrl) => {
    const request = () => fetch(`${baseUrl}/api/recover/template`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ definition: {}, ranges: {}, targetAddress: "o1test" }),
    });
    assert.equal((await request()).status, 200);
    const limited = await request();
    assert.equal(limited.status, 429);
    assert.match((await limited.json()).error, /search limit/i);
  });
});

test("preflight requests do not call the private bridge", async () => {
  let calls = 0;
  const server = createPublicApiServer({
    fetchImpl: async () => {
      calls += 1;
      return new Response("{}");
    },
  });

  await withServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/recover/template`, { method: "OPTIONS" });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("access-control-allow-origin"), "*");
    assert.equal(response.headers.get("access-control-allow-methods"), "GET, POST, OPTIONS");
    assert.match(response.headers.get("access-control-allow-headers") ?? "", /Authorization/i);
    assert.equal(calls, 0);
  });
});
