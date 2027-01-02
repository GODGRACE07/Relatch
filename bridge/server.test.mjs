import test from "node:test";
import assert from "node:assert/strict";
import { assertNodeSynced, makeRange, normalizeRpcNumbers, parseU64, validateSearchInput, validateSharedContractFile, createBridgeServer, resolveAllowedOrigins } from "./server.mjs";
import { isLosslessNumber, parse as parseLosslessJson } from "lossless-json";

test("explicit Companion origins replace development defaults and are deduplicated", () => {
  assert.deepEqual(resolveAllowedOrigins(["https://relatch.pages.dev"]), ["https://relatch.pages.dev"]);
  assert.deepEqual(resolveAllowedOrigins(["https://relatch.pages.dev", "https://relatch.pages.dev"]), ["https://relatch.pages.dev"]);
  assert.deepEqual(resolveAllowedOrigins([]), ["http://127.0.0.1:5173", "http://localhost:5173"]);
  assert.throws(() => resolveAllowedOrigins([""]), /non-empty exact origins/);
});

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

test("loopback bridge exposes the official health, recovery, opening, State and receipt routes", async () => {
  const calls = [];
  const targetAddress = "o1abcdefghijklmnopqrstuvwxyz1234567890";
  const openingHex = "ab".repeat(699);
  let observedVaultDefinition = null;
  let observedPaymentDefinition = null;
  const observedGenericDefinitions = [];
  let reorgDetected = false;
  let paymentReceiptCanonical = true;
  const fakeFetch = async (_url, init) => {
    const request = parseLosslessJson(init.body);
    calls.push(request.method);
    if (request.method === "paranoid_createObject") {
      if (request.params[0]?.kind === "timelocked_vault") observedVaultDefinition = request.params[0];
      if (request.params[0]?.kind === "refundable_payment") observedPaymentDefinition = request.params[0];
      if (["timelocked_vault", "refundable_payment", "allowance_wallet", "period_budget_wallet", "recurring_payment", "tranche_vesting"].includes(request.params[0]?.kind)) observedGenericDefinitions.push(request.params[0]);
    }
    const results = {
      paranoid_getContractProtocol: { abi_version: 3, runtime_available: true, tip_height: 900 },
      paranoid_getChainInfo: { height: 900, best_hash: "tip-hash" },
      paranoid_getNodeStatus: { synced: true, sync_stage: "tip" },
      paranoid_createObject: { address: targetAddress, opening_hex: openingHex, abi_version: 3, code_id: "code" },
      paranoid_getObjectInstances: { address: targetAddress, height: 900, tip_hash: "tip-hash", slots: [], next_slot: null },
      paranoid_verifyObjectReceipt: { valid: true, height: 100, txid: "receipt-tx", terminal: false, authority: targetAddress, original: { opening_hex: openingHex, address: targetAddress }, successor: null },
      paranoid_walletWatchObject: { address: targetAddress, opening_hex: openingHex, abi_version: 3 },
      paranoid_walletImportObjectReceipt: { valid: true },
      paranoid_walletGetObjectOpening: { address: targetAddress, opening_hex: openingHex, abi_version: 3, code_id: "code", state: ["1", "2"] },
      paranoid_getObjectStatus: { slot_index: 7, value: "12345678901234567890", creation_id: "99", empty: false },
      paranoid_walletListObjectStates: { states: [{ root: "state-root", has_balance: true }], next_root: null, height: 900, tip_hash: "tip-hash" },
      paranoid_walletListObjectReceipts: { receipts: [{ txid: "call-tx", canonical: true }], next_cursor: null, height: 900, tip_hash: "tip-hash" },
      paranoid_verifyReceipt: { merkle_valid: true, canonical: paymentReceiptCanonical, confirmed: true, authenticated_summary: { txid: "payment-tx", outputs: [{ slot_index: 1, amount_micronoid: "5000000", owner: targetAddress }] } },
    };
    const result = request.method === "paranoid_getBlockHash"
      ? (String(request.params[0]) === "900" ? (reorgDetected ? "changed-tip-hash" : "tip-hash") : "receipt-block-hash")
      : results[request.method];
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const server = createBridgeServer({ fetchImpl: fakeFetch });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(8787, "127.0.0.1", resolve);
  });

  try {
    const health = await fetch("http://127.0.0.1:8787/api/health").then((r) => r.json());
    assert.equal(health.connected, true);
    assert.equal(health.node.synced, true);
    assert.equal(health.node.syncStage, "tip");

    const preflight = await fetch("http://127.0.0.1:8787/api/health", {
      method: "OPTIONS",
      headers: {
        Origin: "http://127.0.0.1:5173",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Private-Network": "true",
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-private-network"), "true");


    const recovery = await fetch("http://127.0.0.1:8787/api/recover/vault", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        owner: targetAddress,
        targetAddress,
        unlockHeight: { from: "9007199254740993", to: "9007199254740993", step: "1" },
        maxFee: { from: "9007199254740994", to: "9007199254740994", step: "1" },
      }),
    }).then((r) => r.json());
    assert.equal(recovery.status, "match_found");
    assert.equal(recovery.checkedCandidates, 1);
    assert.equal(recovery.matches[0].opening_hex, openingHex);
    assert.equal(observedVaultDefinition.kind, "timelocked_vault");
    assert.ok(isLosslessNumber(observedVaultDefinition.unlock_height));
    assert.ok(isLosslessNumber(observedVaultDefinition.max_fee_micronoid));
    assert.equal(observedVaultDefinition.unlock_height.toString(), "9007199254740993");
    assert.equal(observedVaultDefinition.max_fee_micronoid.toString(), "9007199254740994");

    const paymentRecovery = await fetch("http://127.0.0.1:8787/api/recover/payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        payer: targetAddress,
        payee: targetAddress,
        targetAddress,
        expiryHeight: { from: "9007199254740993", to: "9007199254740993", step: "1" },
        maxFee: { from: "9007199254740994", to: "9007199254740994", step: "1" },
      }),
    }).then((r) => r.json());
    assert.equal(paymentRecovery.status, "match_found");
    assert.equal(paymentRecovery.checkedCandidates, 1);
    assert.equal(paymentRecovery.matches[0].expiry_height, "9007199254740993");
    assert.equal(observedPaymentDefinition.kind, "refundable_payment");
    assert.ok(isLosslessNumber(observedPaymentDefinition.expiry_height));
    assert.ok(isLosslessNumber(observedPaymentDefinition.max_fee_micronoid));
    assert.equal(observedPaymentDefinition.expiry_height.toString(), "9007199254740993");

    const templateCases = [
      { definition: { kind: "timelocked_vault", owner: targetAddress, unlock_height: "42", max_fee_micronoid: "1" }, ranges: { unlock_height: { from: "42", to: "42", step: "1" } } },
      { definition: { kind: "refundable_payment", payer: targetAddress, payee: targetAddress, expiry_height: "42", max_fee_micronoid: "1" }, ranges: { expiry_height: { from: "42", to: "42", step: "1" } } },
      { definition: { kind: "allowance_wallet", spending_key: targetAddress, recovery_key: targetAddress, payout_recipient: null, recover_at: "42", max_fee_micronoid: "1", max_payout_micronoid: "2", min_retained_micronoid: "3" }, ranges: { recover_at: { from: "42", to: "42", step: "1" } } },
      { definition: { kind: "period_budget_wallet", spending_key: targetAddress, recovery_key: targetAddress, payout_recipient: null, recover_at: "42", max_fee_micronoid: "1", max_payout_micronoid: "2", min_retained_micronoid: "3", start_height: "4", period_blocks: "5", budget_micronoid: "6" }, ranges: { recover_at: { from: "42", to: "42", step: "1" } } },
      { definition: { kind: "recurring_payment", payer: targetAddress, payee: targetAddress, first_due_height: "4", period_blocks: "5", payment_micronoid: "6", recover_at: "42", max_fee_micronoid: "1" }, ranges: { recover_at: { from: "42", to: "42", step: "1" } } },
      { definition: { kind: "tranche_vesting", beneficiary: targetAddress, first_unlock_height: "4", period_blocks: "5", tranche_micronoid: "6", mature_at: "42", max_fee_micronoid: "1" }, ranges: { mature_at: { from: "42", to: "42", step: "1" } } },
    ];
    for (const item of templateCases) {
      const recovered = await fetch("http://127.0.0.1:8787/api/recover/template", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...item, targetAddress, limit: 1 }),
      }).then((r) => r.json());
      assert.equal(recovered.status, "match_found", item.definition.kind);
      assert.equal(recovered.checkedCandidates, 1, item.definition.kind);
      assert.equal(recovered.matches[0].address, targetAddress, item.definition.kind);
    }
    for (const kind of ["timelocked_vault", "refundable_payment", "allowance_wallet", "period_budget_wallet", "recurring_payment", "tranche_vesting"]) {
      assert.ok(observedGenericDefinitions.some((definition) => definition.kind === kind), `constructor invoked for ${kind}`);
    }
    assert.ok(isLosslessNumber(observedGenericDefinitions.find((definition) => definition.kind === "tranche_vesting").mature_at));

    const opening = await fetch("http://127.0.0.1:8787/api/verify/opening", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ openingHex }),
    }).then((r) => r.json());
    assert.equal(opening.valid, true);
    assert.equal(opening.address, targetAddress);

    const instances = await fetch("http://127.0.0.1:8787/api/instances", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ openingHex, fromSlot: 0, limit: 64 }),
    }).then((r) => r.json());
    assert.equal(instances.height, 900);
    assert.equal(instances.tip_hash, "tip-hash");

    const receipt = await fetch("http://127.0.0.1:8787/api/verify/receipt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ receiptHex: "cd".repeat(64) }),
    }).then((r) => r.json());
    assert.equal(receipt.valid, true);
    assert.equal(receipt.txid, "receipt-tx");
    assert.equal(receipt.canonical, true);
    assert.equal(receipt.block_hash, "receipt-block-hash");

    reorgDetected = true;
    const reorgResponse = await fetch("http://127.0.0.1:8787/api/verify/receipt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ receiptHex: "cd".repeat(64) }),
    });
    const reorgPayload = await reorgResponse.json();
    assert.equal(reorgResponse.status, 400);
    assert.match(reorgPayload.error, /chain changed while checking/);
    reorgDetected = false;

    assert.ok(calls.includes("paranoid_getNodeStatus"));
    assert.ok(calls.includes("paranoid_createObject"));
    assert.ok(calls.includes("paranoid_getObjectInstances"));
    const restored = await fetch("http://127.0.0.1:8787/api/object/restore", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: targetAddress }),
    }).then((r) => r.json());
    assert.equal(restored.restored, true);
    assert.equal(restored.openingHex, openingHex);

    const objectStatus = await fetch("http://127.0.0.1:8787/api/object/status", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ openingHex, slotIndex: 7 }),
    }).then((r) => r.json());
    assert.equal(objectStatus.slot_index, 7);

    const knownStates = await fetch("http://127.0.0.1:8787/api/object/states", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ openingHex, afterRoot: null, limit: 64 }),
    }).then((r) => r.json());
    assert.equal(knownStates.states[0].has_balance, true);

    const activity = await fetch("http://127.0.0.1:8787/api/object/activity", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ openingHex, afterCursor: null, limit: 64 }),
    }).then((r) => r.json());
    assert.equal(activity.receipts[0].canonical, true);

    const paymentReceipt = await fetch("http://127.0.0.1:8787/api/verify/payment-receipt", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ receiptHex: "ef".repeat(64), expectedAddress: targetAddress, expectedAmountMicronoid: "5000000" }),
    }).then((r) => r.json());
    assert.equal(paymentReceipt.valid, true);
    assert.equal(paymentReceipt.authenticated_summary.outputs[0].owner, targetAddress);
    assert.equal(paymentReceipt.expectedDeposit.matched, true);

    const wrongDeposit = await fetch("http://127.0.0.1:8787/api/verify/payment-receipt", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ receiptHex: "ef".repeat(64), expectedAddress: targetAddress, expectedAmountMicronoid: "5000001" }),
    }).then((r) => r.json());
    assert.equal(wrongDeposit.valid, false);
    assert.equal(wrongDeposit.expectedDeposit.matched, false);

    paymentReceiptCanonical = false;
    const nonCanonicalPayment = await fetch("http://127.0.0.1:8787/api/verify/payment-receipt", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ receiptHex: "ef".repeat(64) }),
    }).then((r) => r.json());
    assert.equal(nonCanonicalPayment.valid, false);
    assert.equal(nonCanonicalPayment.canonical, false);
    paymentReceiptCanonical = true;

    const sharedFile = {
      format: "parano1d-contract",
      version: 1,
      name: "Recovered vault",
      opening_hex: openingHex,
      proof: null,
    };
    const preview = await fetch("http://127.0.0.1:8787/api/carry/inspect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sharedFile),
    }).then((r) => r.json());
    assert.equal(preview.valid, true);
    assert.equal(preview.address, targetAddress);
    assert.equal(preview.hasCallReceipt, false);

    const imported = await fetch("http://127.0.0.1:8787/api/carry/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sharedFile),
    }).then((r) => r.json());
    assert.equal(imported.imported, true);
    assert.equal(imported.address, targetAddress);
    assert.equal(imported.receiptImported, false);

    const sharedWithCall = { ...sharedFile, proof: { kind: "call", receipt_hex: "cd".repeat(64) } };
    const previewWithCall = await fetch("http://127.0.0.1:8787/api/carry/inspect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sharedWithCall),
    }).then((r) => r.json());
    assert.equal(previewWithCall.valid, true);
    assert.equal(previewWithCall.hasCallReceipt, true);

    const importedWithCall = await fetch("http://127.0.0.1:8787/api/carry/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sharedWithCall),
    }).then((r) => r.json());
    assert.equal(importedWithCall.imported, true);
    assert.equal(importedWithCall.receiptImported, true);

    assert.ok(calls.includes("paranoid_verifyObjectReceipt"));
    assert.ok(calls.includes("paranoid_getBlockHash"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("bridge rejects unsynced nodes before State or receipt checks", () => {
  assert.throws(
    () => assertNodeSynced({ synced: false, sync_stage: "state" }),
    (error) => error.statusCode === 409 && /has not reported synced/.test(error.message),
  );
  assert.throws(
    () => assertNodeSynced({ synced: false, sync_stage: "tip" }),
    (error) => error.statusCode === 409,
  );
  const synced = { synced: true, sync_stage: "tip" };
  assert.equal(assertNodeSynced(synced), synced);
});

test("validates the official Parano1d shared contract v1 JSON shape", () => {
  const openingHex = "ab".repeat(699);
  const file = validateSharedContractFile({
    format: "parano1d-contract",
    version: 1,
    name: "Recovered vault",
    opening_hex: openingHex,
    proof: null,
  });
  assert.equal(file.format, "parano1d-contract");
  assert.equal(file.version, 1);
  assert.equal(file.opening_hex, openingHex);
  assert.equal(file.proof, null);

  const withCall = validateSharedContractFile({
    format: "parano1d-contract",
    version: 1,
    name: "Recovered vault",
    opening_hex: openingHex,
    proof: { kind: "call", receipt_hex: "cd".repeat(64) },
  });
  assert.equal(withCall.proof.kind, "call");

  assert.throws(() => validateSharedContractFile({
    format: "relatch.candidate.v1", version: 1, name: "Wrong format",
    opening_hex: openingHex, proof: null,
  }), /Unsupported Parano1d shared contract/);
  assert.throws(() => validateSharedContractFile({
    format: "parano1d-contract", version: 1, name: "X".repeat(65),
    opening_hex: openingHex, proof: null,
  }), /name is invalid/);
  assert.throws(() => validateSharedContractFile({
    format: "parano1d-contract", version: 1, name: "Bad" + String.fromCharCode(10) + "Name",
    opening_hex: openingHex, proof: null,
  }), /name is invalid/);
  assert.throws(() => validateSharedContractFile({
    format: "parano1d-contract", version: 1, name: "No funding here",
    opening_hex: openingHex, proof: { kind: "funding", receipt_hex: "cd".repeat(64) },
  }), /contract-call receipts only/);
});

