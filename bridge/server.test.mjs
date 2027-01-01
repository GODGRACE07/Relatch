import test from "node:test";
import assert from "node:assert/strict";
import { makeRange, normalizeRpcNumbers, parseU64, validateSearchInput, createBridgeServer } from "./server.mjs";
import { parse as parseLosslessJson } from "lossless-json";

test("parses canonical u64 values losslessly", () => {
  assert.equal(parseU64("18446744073709551615", "value"), (1n << 64n) - 1n);
  assert.throws(() => parseU64("01", "value"), /canonical unsigned decimal/);
  assert.throws(() => parseU64("-1", "value"), /canonical unsigned decimal/);
  assert.throws(() => parseU64("18446744073709551616", "value"), /u64 maximum/);
});

test("range count uses exact integer arithmetic", () => {
  const range = makeRange({ from: "5", to: "15", step: "5" }, "height");
  assert.equal(range.count, 3n);
  assert.throws(() => makeRange({ from: "10", to: "1", step: "1" }, "height"), /must not exceed/);
  assert.throws(() => makeRange({ from: "1", to: "10", step: "0" }, "height"), /greater than zero/);
});

test("recovery rejects broad searches above the bounded cap", () => {
  assert.throws(() => validateSearchInput({
    owner: "o1abcdefghijklmnopqrstuvwxyz1234567890",
    targetAddress: "o1abcdefghijklmnopqrstuvwxyz1234567",
    unlockHeight: { from: "1", to: "1000", step: "1" },
    maxFee: { from: "1", to: "1000", step: "1" },
    limit: 128,
  }), /safety limit/);
});

test("recovery accepts a single exact candidate", () => {
  const result = validateSearchInput({
    owner: "o1abcdefghijklmnopqrstuvwxyz1234567890",
    targetAddress: "o1abcdefghijklmnopqrstuvwxyz1234567",
    unlockHeight: { from: "42", to: "42", step: "1" },
    maxFee: { from: "0", to: "0", step: "1" },
  });
  assert.equal(result.total, 1);
});

test("bridge refuses non-loopback RPC destinations", () => {
  assert.throws(() => createBridgeServer({ rpcUrl: "http://example.com:9601" }), /loopback/);
  assert.throws(() => createBridgeServer({ rpcUrl: "https://127.0.0.1:9601" }), /loopback/);
});

test("normalizes unsafe RPC integers to exact decimal strings", () => {
  const parsed = parseLosslessJson('{"height":18446744073709551615,"slot_index":64,"value":9007199254740993,"small":42}');
  const normalized = normalizeRpcNumbers(parsed);
  assert.equal(normalized.height, "18446744073709551615");
  assert.equal(normalized.value, "9007199254740993");
  assert.equal(normalized.slot_index, 64);
  assert.equal(normalized.small, 42);
});
