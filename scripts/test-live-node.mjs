import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  LosslessNumber,
  parse as parseLosslessJson,
  stringify as stringifyLosslessJson,
} from "lossless-json";
import { createBridgeServer } from "../bridge/server.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RPC_URL = process.env.PARANO1D_RPC_URL ?? "http://127.0.0.1:9601";
const BRIDGE_HOST = "127.0.0.1";
const BRIDGE_PORT = 8787;
const BRIDGE_URL = `http://${BRIDGE_HOST}:${BRIDGE_PORT}`;
const U64_MAX = (1n << 64n) - 1n;

function assertLoopbackUrl(raw) {
  const url = new URL(raw);
  if (
    url.protocol !== "http:" ||
    !new Set(["127.0.0.1", "localhost", "[::1]"]).has(url.hostname) ||
    url.username ||
    url.password
  ) {
    throw new Error("PARANO1D_RPC_URL must be an HTTP loopback URL such as http://127.0.0.1:9601. Remote node RPC is not supported.");
  }
  return url.toString();
}

async function rpcCall(rpcUrl, method, params = []) {
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: stringifyLosslessJson({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(20_000),
  });
  const raw = await response.text();
  if (!response.ok) throw new Error(`Parano1d RPC returned HTTP ${response.status}: ${raw.slice(0, 400)}`);
  const payload = parseLosslessJson(raw);
  if (payload?.error) throw new Error(`Parano1d RPC ${method} failed: ${payload.error.message ?? "unknown RPC error"}`);
  if (!Object.prototype.hasOwnProperty.call(payload ?? {}, "result")) {
    throw new Error(`Parano1d RPC ${method} returned an invalid JSON-RPC response.`);
  }
  return payload.result;
}

async function apiCall(pathname, body) {
  const response = await fetch(`${BRIDGE_URL}${pathname}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(`Relatch ${pathname} failed (HTTP ${response.status}): ${payload?.error ?? "unknown error"}`);
  return payload;
}

async function startBridge(rpcUrl) {
  const server = createBridgeServer({ rpcUrl });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(BRIDGE_PORT, BRIDGE_HOST, resolve);
  });
  return server;
}

async function getPublicOwner(rpcUrl) {
  try {
    const active = await rpcCall(rpcUrl, "paranoid_walletActiveAddress", []);
    if (typeof active?.address === "string" && /^o1[0-9a-z]{20,100}$/.test(active.address)) {
      return active.address;
    }
  } catch {
    // The caller may supply a public address manually below.
  }
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return (await rl.question("Enter a public Parano1d owner address (o1…); never enter a private key or seed phrase: ")).trim();
  } finally {
    rl.close();
  }
}

async function confirmLocalWatchImport() {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    const answer = (await rl.question(
      "This next step adds the test contract as a watch-only record to this node. It does not spend funds. Type IMPORT to continue: ",
    )).trim();
    return answer === "IMPORT";
  } finally {
    rl.close();
  }
}

async function main() {
  const rpcUrl = assertLoopbackUrl(RPC_URL);
  let bridge = null;
  const startedAt = new Date().toISOString();
  const report = {
    schema: "relatch.live-node-check.v1",
    startedAt,
    rpcUrl,
    checks: [],
    walletGui: "pending",
  };

  try {
    bridge = await startBridge(rpcUrl);
    console.log("\nRELATCH · REAL PARANO1D NODE CHECK");
    console.log("The test uses public contract terms only. It does not fund, call, or submit a transaction.\n");

    const healthResponse = await fetch(`${BRIDGE_URL}/api/health`, { signal: AbortSignal.timeout(15_000) });
    const health = await healthResponse.json();
    if (!healthResponse.ok || health.connected !== true) {
      throw new Error(health.message ?? "The local Parano1d node did not answer the health check.");
    }
    if (health.node?.abiVersion !== 3) {
      throw new Error(`Expected Parano1d contract ABI 3, received ${health.node?.abiVersion ?? "unknown"}.`);
    }
    if (health.node?.synced !== true) {
      throw new Error(`Node is not synced yet (stage: ${health.node?.syncStage ?? "unknown"}). Wait until the node reports synced=true, then run this check again.`);
    }
    report.network = health.node.testnet ? "testnet" : "mainnet";
    report.node = health.node;
    report.checks.push({ name: "node health, protocol ABI 3 and synchronized State", status: "passed" });
    console.log(`PASS  Node connected · ABI 3 · ${report.network.toUpperCase()} · height ${health.node.chainHeight}`);

    const owner = await getPublicOwner(rpcUrl);
    if (!/^o1[0-9a-z]{20,100}$/.test(owner)) {
      throw new Error("A public canonical-looking Parano1d o1… owner address is required. No secret material is accepted.");
    }
    report.ownerProvided = true;
    const baseHeight = BigInt(String(health.node.chainHeight));
    const unlockHeight = baseHeight + 1000n;
    const maxFee = 250000n;
    if (unlockHeight > U64_MAX) throw new Error("The test unlock height exceeds the Parano1d u64 range.");

    const created = await rpcCall(rpcUrl, "paranoid_createObject", [{
      kind: "timelocked_vault",
      owner,
      unlock_height: new LosslessNumber(unlockHeight.toString()),
      max_fee_micronoid: new LosslessNumber(maxFee.toString()),
    }]);
    // parseLosslessJson deliberately wraps JSON integers in LosslessNumber.
    // Compare ABI versions losslessly instead of strict-comparing the wrapper to JS number 3.
    const createdAbiVersion = String(created?.abi_version ?? "");
    const constructorFailures = [];
    if (typeof created?.address !== "string") constructorFailures.push("address is not a string");
    if (typeof created?.opening_hex !== "string") constructorFailures.push("opening_hex is not a string");
    if (typeof created?.opening_hex === "string" && created.opening_hex.length !== 1398) {
      constructorFailures.push(`opening_hex length is ${created.opening_hex.length}, expected 1398`);
    }
    if (createdAbiVersion !== "3") {
      constructorFailures.push(`abi_version is ${createdAbiVersion || "missing"}, expected 3`);
    }
    if (constructorFailures.length) {
      throw new Error(`The official node constructor response failed validation: ${constructorFailures.join("; ")}. Response keys: ${Object.keys(created ?? {}).join(", ") || "none"}.`);
    }
    report.testContract = {
      address: created.address,
      abiVersion: createdAbiVersion,
      unlockHeight: unlockHeight.toString(),
      maxFeeMicronoid: maxFee.toString(),
      openingBytes: created.opening_hex.length / 2,
    };
    report.checks.push({ name: "official timelocked-vault constructor", status: "passed" });
    console.log(`PASS  Official constructor · ${created.address}`);

    const search = await apiCall("/api/recover/vault", {
      owner,
      targetAddress: created.address,
      unlockHeight: { from: unlockHeight.toString(), to: unlockHeight.toString(), step: "1" },
      maxFee: { from: maxFee.toString(), to: maxFee.toString(), step: "1" },
      limit: 1,
    });
    if (search.status !== "match_found" || search.checkedCandidates !== 1 || search.matches?.[0]?.opening_hex !== created.opening_hex) {
      throw new Error("Relatch bounded search did not reproduce the exact opening returned by the official constructor.");
    }
    report.checks.push({ name: "Relatch bounded reconstruction through official RPC", status: "passed" });
    console.log("PASS  Relatch bounded reconstruction · exact target address and opening matched");

    const templateBase = {
      timelocked_vault: { kind: "timelocked_vault", owner, unlock_height: unlockHeight.toString(), max_fee_micronoid: maxFee.toString() },
      refundable_payment: { kind: "refundable_payment", payer: owner, payee: owner, expiry_height: unlockHeight.toString(), max_fee_micronoid: maxFee.toString() },
      allowance_wallet: { kind: "allowance_wallet", spending_key: owner, recovery_key: owner, payout_recipient: null, recover_at: unlockHeight.toString(), max_fee_micronoid: maxFee.toString(), max_payout_micronoid: "1000000", min_retained_micronoid: "250000" },
      period_budget_wallet: { kind: "period_budget_wallet", spending_key: owner, recovery_key: owner, payout_recipient: null, recover_at: unlockHeight.toString(), max_fee_micronoid: maxFee.toString(), max_payout_micronoid: "1000000", min_retained_micronoid: "250000", start_height: (baseHeight + 1n).toString(), period_blocks: "100", budget_micronoid: "5000000" },
      recurring_payment: { kind: "recurring_payment", payer: owner, payee: owner, first_due_height: (baseHeight + 10n).toString(), period_blocks: "100", payment_micronoid: "1000000", recover_at: unlockHeight.toString(), max_fee_micronoid: maxFee.toString() },
      tranche_vesting: { kind: "tranche_vesting", beneficiary: owner, first_unlock_height: (baseHeight + 10n).toString(), period_blocks: "100", tranche_micronoid: "1000000", mature_at: unlockHeight.toString(), max_fee_micronoid: maxFee.toString() },
    };
    report.templateRecoveries = [];
    for (const [kind, definition] of Object.entries(templateBase)) {
      const numericField = kind === "timelocked_vault" ? "unlock_height"
        : kind === "refundable_payment" ? "expiry_height"
          : kind === "recurring_payment" ? "recover_at"
            : kind === "tranche_vesting" ? "mature_at" : "recover_at";
      const numericFieldsByKind = {
        timelocked_vault: ["unlock_height", "max_fee_micronoid"],
        refundable_payment: ["expiry_height", "max_fee_micronoid"],
        allowance_wallet: ["recover_at", "max_fee_micronoid", "max_payout_micronoid", "min_retained_micronoid"],
        period_budget_wallet: ["recover_at", "max_fee_micronoid", "max_payout_micronoid", "min_retained_micronoid", "start_height", "period_blocks", "budget_micronoid"],
        recurring_payment: ["first_due_height", "period_blocks", "payment_micronoid", "recover_at", "max_fee_micronoid"],
        tranche_vesting: ["first_unlock_height", "period_blocks", "tranche_micronoid", "mature_at", "max_fee_micronoid"],
      };
      const numericFields = numericFieldsByKind[kind];
      const directDefinition = Object.fromEntries(Object.entries(definition).map(([key, value]) =>
        [key, numericFields.includes(key) ? new LosslessNumber(String(value)) : value]
      ));
      const direct = await rpcCall(rpcUrl, "paranoid_createObject", [directDefinition]);
      if (typeof direct?.address !== "string" || typeof direct?.opening_hex !== "string" || direct.opening_hex.length !== 1398 || String(direct.abi_version) !== "3") {
        throw new Error(`Official ${kind} constructor did not return a valid ABI 3 opening.`);
      }
      const fixedDefinition = { ...definition };
      delete fixedDefinition[numericField];
      const recovered = await apiCall("/api/recover/template", {
        definition: fixedDefinition,
        ranges: { [numericField]: { from: String(definition[numericField]), to: String(definition[numericField]), step: "1" } },
        targetAddress: direct.address,
        limit: 1,
      });
      if (recovered.status !== "match_found" || recovered.checkedCandidates !== 1 || recovered.matches?.[0]?.opening_hex !== direct.opening_hex) {
        throw new Error(`Relatch generic recovery failed to reproduce the official ${kind} constructor opening.`);
      }
      report.templateRecoveries.push({ kind, address: direct.address, abiVersion: String(direct.abi_version), status: "passed" });
      report.checks.push({ name: `all-template recovery: ${kind}`, status: "passed" });
      console.log(`PASS  ${kind} · official constructor and Relatch exact opening match`);
    }

    const opening = await apiCall("/api/verify/opening", { openingHex: created.opening_hex });
    if (opening.valid !== true || opening.address !== created.address) {
      throw new Error("Relatch opening validation did not match the official constructor address.");
    }
    report.checks.push({ name: "opening ABI verification", status: "passed" });
    console.log("PASS  Opening ABI verification · same address");

    const instances = await apiCall("/api/instances", {
      openingHex: created.opening_hex,
      fromSlot: 0,
      limit: 64,
    });
    if (instances.address !== created.address || !instances.tip_hash || String(instances.height) === "") {
      throw new Error("The node State response did not identify the expected opening and chain tip.");
    }
    report.stateSnapshot = {
      height: String(instances.height),
      tipHash: instances.tip_hash,
      returnedSlots: instances.slots?.length ?? 0,
      nextSlot: instances.next_slot ?? null,
    };
    report.checks.push({ name: "live State query for the exact opening", status: "passed" });
    console.log(`PASS  Live State query · ${report.stateSnapshot.returnedSlots} slot record(s) at height ${report.stateSnapshot.height}`);

    const sharedFile = {
      format: "parano1d-contract",
      version: 1,
      name: "Relatch live node check",
      opening_hex: created.opening_hex,
      proof: null,
    };
    const preview = await apiCall("/api/carry/inspect", sharedFile);
    if (preview.valid !== true || preview.address !== created.address || preview.format !== "parano1d-contract") {
      throw new Error("Relatch could not preview the official Parano1d shared contract JSON file.");
    }
    report.checks.push({ name: "official shared-file preview", status: "passed" });
    console.log("PASS  Official shared-file preview · format v1 accepted");

    const artifactsDir = path.join(ROOT, "artifacts");
    await mkdir(artifactsDir, { recursive: true });
    const sharedFilePath = path.join(artifactsDir, "Relatch-live-node-contract.json");
    await writeFile(sharedFilePath, JSON.stringify(sharedFile, null, 2) + "\n", "utf8");
    report.sharedFilePath = sharedFilePath;

    if (await confirmLocalWatchImport()) {
      const imported = await apiCall("/api/carry/import", sharedFile);
      if (imported.imported !== true || imported.address !== created.address) {
        throw new Error("The local node did not confirm adding the watch-only contract.");
      }
      report.checks.push({ name: "local watch-only import", status: "passed" });
      report.localWatchImport = imported;
      console.log("PASS  Watch-only terms imported into the local node");

      const slotStatus = await apiCall("/api/object/status", { openingHex: created.opening_hex, slotIndex: 0 });
      if (!slotStatus || typeof slotStatus !== "object") throw new Error("The local node did not return an individual slot status object.");
      report.checks.push({ name: "individual live slot status query", status: "passed" });
      report.slotStatus = slotStatus;
      console.log("PASS  Individual slot status query");

      const knownStates = await apiCall("/api/object/states", { openingHex: created.opening_hex, afterRoot: null, limit: 64 });
      if (!Array.isArray(knownStates.states)) throw new Error("The local wallet State journal did not return a states array.");
      report.checks.push({ name: "local known State journal", status: "passed" });
      report.knownStateCount = knownStates.states.length;
      console.log(`PASS  Local State journal · ${knownStates.states.length} retained state record(s)`);

      const knownActivity = await apiCall("/api/object/activity", { openingHex: created.opening_hex, afterCursor: null, limit: 64 });
      if (!Array.isArray(knownActivity.receipts)) throw new Error("The local wallet activity journal did not return a receipts array.");
      report.checks.push({ name: "local contract activity journal", status: "passed" });
      report.activityReceiptCount = knownActivity.receipts.length;
      console.log(`PASS  Local activity journal · ${knownActivity.receipts.length} retained receipt(s)`);
    } else {
      report.checks.push({ name: "local watch-only import", status: "skipped by user" });
      console.log("SKIP  Watch-only import was not requested");
    }

    report.walletGui = "not re-tested by this script; official v1 GUI acceptance was user-confirmed on 2027-01-01";
    report.finishedAt = new Date().toISOString();
    report.result = "passed";
    const reportPath = path.join(artifactsDir, "Relatch-live-node-report.json");
    await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n", "utf8");

    console.log("\nLIVE NODE CHECK PASSED");
    console.log(`Shared contract file: ${sharedFilePath}`);
    console.log(`Test report:          ${reportPath}`);
    console.log("\nOfficial GUI check still required:");
    console.log("1. Open the Parano1d GUI and press F7 to open Contracts.");
    console.log("2. Choose the OPEN FILE tab.");
    console.log("3. Browse to artifacts/Relatch-live-node-contract.json and choose OPEN FILE.");
    console.log("4. Review the contract rules, then choose ADD TO MY CONTRACTS & OPEN.");
    console.log("5. Confirm it appears under MY CONTRACTS.");
    console.log("No payment or contract call is part of this test.");
  } finally {
    if (bridge) await new Promise((resolve) => bridge.close(resolve));
  }
}

main().catch((error) => {
  console.error(`\nLIVE NODE CHECK FAILED: ${error?.message ?? error}`);
  process.exitCode = 1;
});
