import http from "node:http";
import { pathToFileURL } from "node:url";
import { isLosslessNumber, LosslessNumber, parse as parseLosslessJson, stringify as stringifyLosslessJson } from "lossless-json";

const U64_MAX = (1n << 64n) - 1n;
const DEFAULT_RPC_URL = "http://127.0.0.1:9601";
const DEFAULT_ORIGINS = ["http://127.0.0.1:5173", "http://localhost:5173"];
const MAX_JSON_BODY = 64 * 1024;
const MAX_RECEIPT_HEX = 2_221_248; // 1,110,624 decoded bytes per Parano1d contract API.

export function resolveAllowedOrigins(configuredOrigins = []) {
  if (!Array.isArray(configuredOrigins) || configuredOrigins.some((origin) => typeof origin !== "string" || !origin)) {
    throw new Error("Configured browser origins must be a list of non-empty exact origins.");
  }
  return configuredOrigins.length ? [...new Set(configuredOrigins)] : DEFAULT_ORIGINS;
}

export function assertNodeSynced(status) {
  if (status?.synced !== true) {
    throw Object.assign(
      new Error("The Parano1d node has not reported synced=true. Current State and canonical receipt checks are disabled until it has a current canonical chain view."),
      { statusCode: 409 },
    );
  }
  return status;
}

export function normalizeRpcNumbers(value) {
  if (isLosslessNumber(value)) {
    const exact = value.toString();
    if (/^-?(0|[1-9][0-9]*)$/.test(exact)) {
      const numeric = Number(exact);
      if (Number.isSafeInteger(numeric) && BigInt(numeric).toString() === exact) return numeric;
      return exact;
    }
    const numeric = Number(exact);
    return Number.isFinite(numeric) ? numeric : exact;
  }
  if (Array.isArray(value)) return value.map(normalizeRpcNumbers);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, normalizeRpcNumbers(item)]),
    );
  }
  return value;
}

export function parseU64(value, field) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]*)$/.test(value)) {
    throw new Error(`${field} must be a canonical unsigned decimal string.`);
  }
  const parsed = BigInt(value);
  if (parsed > U64_MAX) throw new Error(`${field} exceeds the u64 maximum.`);
  return parsed;
}

export function makeRange(input, field) {
  if (!input || typeof input !== "object") throw new Error(`${field} range is required.`);
  const from = parseU64(input.from, `${field}.from`);
  const to = parseU64(input.to, `${field}.to`);
  const step = parseU64(input.step ?? "1", `${field}.step`);
  if (step === 0n) throw new Error(`${field}.step must be greater than zero.`);
  if (from > to) throw new Error(`${field}.from must not exceed ${field}.to.`);
  return { from, to, step, count: ((to - from) / step) + 1n };
}

export function validateSearchInput(input) {
  if (!input || typeof input !== "object") throw new Error("A JSON request body is required.");
  const owner = typeof input.owner === "string" ? input.owner.trim() : "";
  const targetAddress = typeof input.targetAddress === "string" ? input.targetAddress.trim() : "";
  if (!/^o1[0-9a-z]{20,100}$/.test(owner)) throw new Error("Owner must be a canonical-looking public Parano1d o1 address.");
  if (!/^o1[0-9a-z]{20,100}$/.test(targetAddress)) throw new Error("Target contract address must be a public Parano1d o1 address.");
  const unlock = makeRange(input.unlockHeight, "unlockHeight");
  const fee = makeRange(input.maxFee, "maxFee");
  const total = unlock.count * fee.count;
  const limit = input.limit === undefined ? 128 : input.limit;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 128) {
    throw new Error("Candidate limit must be a whole number from 1 to 128.");
  }
  if (total > BigInt(limit)) {
    throw new Error(`The requested search contains ${total} candidates; the current safety limit is ${limit}. Narrow the ranges or increase the step.`);
  }
  return { owner, targetAddress, unlock, fee, total: Number(total), limit };
}

function assertLoopbackRpcUrl(rawUrl) {
  const url = new URL(rawUrl);
  const allowedHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
  if (url.protocol !== "http:" || !allowedHosts.has(url.hostname) || url.username || url.password) {
    throw new Error("PARANO1D_RPC_URL must be an HTTP URL on loopback (127.0.0.1, localhost, or ::1).");
  }
  return url.toString();
}

function isLoopbackAddress(address = "") {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function sendJson(response, status, value, origin = null) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
  }
  response.writeHead(status, headers);
  response.end(JSON.stringify(value));
}

async function readJson(request, maxBytes = MAX_JSON_BODY) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error("Request body is too large."), { statusCode: 413 });
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { statusCode: 400 });
  }
}

function assertHex(value, field, exactLength = null, maxLength = 2_221_248) {
  if (typeof value !== "string") throw new Error(`${field} must be a hexadecimal string.`);
  const hex = value.trim().replace(/^0x/i, "");
  if (!hex || hex.length % 2 !== 0 || hex.length > maxLength || !/^[0-9a-f]+$/i.test(hex)) {
    throw new Error(`${field} must be valid even-length hexadecimal within the size limit.`);
  }
  if (exactLength !== null && hex.length !== exactLength) {
    throw new Error(`${field} must encode exactly ${exactLength / 2} bytes.`);
  }
  return hex.toLowerCase();
}

export function validateSharedContractFile(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("A Parano1d shared contract JSON object is required.");
  }
  if (value.format !== "parano1d-contract" || value.version !== 1) {
    throw new Error("Unsupported Parano1d shared contract format or version.");
  }
  if (typeof value.name !== "string" || value.name.length > 64 || /[\u0000-\u001f\u007f]/.test(value.name)) {
    throw new Error("The shared contract name is invalid or too long.");
  }
  const openingHex = assertHex(value.opening_hex, "opening_hex", 1398, 1398);
  let proof = null;
  if (value.proof !== null && value.proof !== undefined) {
    if (!value.proof || typeof value.proof !== "object" || Array.isArray(value.proof)) {
      throw new Error("The shared contract proof field is invalid.");
    }
    if (value.proof.kind !== "call") {
      throw new Error("This Relatch build imports contract-call receipts only. Funding receipts use the separate ordinary payment receipt format.");
    }
    proof = {
      kind: "call",
      receipt_hex: assertHex(value.proof.receipt_hex, "proof.receipt_hex", null, MAX_RECEIPT_HEX),
    };
  }
  return {
    format: "parano1d-contract",
    version: 1,
    name: value.name,
    opening_hex: openingHex,
    proof,
  };
}

export function createBridgeServer({
  rpcUrl = DEFAULT_RPC_URL,
  allowedOrigins = DEFAULT_ORIGINS,
  fetchImpl = fetch,
} = {}) {
  const safeRpcUrl = assertLoopbackRpcUrl(rpcUrl);
  const originSet = new Set(allowedOrigins);
  let requestId = 0;

  async function rpcCall(method, params) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetchImpl(safeRpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: stringifyLosslessJson({ jsonrpc: "2.0", id: ++requestId, method, params }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Parano1d RPC returned HTTP ${response.status}.`);
      const rawPayload = await response.text();
      let payload;
      try {
        payload = normalizeRpcNumbers(parseLosslessJson(rawPayload));
      } catch {
        throw new Error("Parano1d RPC returned invalid JSON.");
      }
      if (payload?.error) {
        const error = new Error(typeof payload.error.message === "string" ? payload.error.message : "Parano1d RPC returned an error.");
        error.rpcCode = payload.error.code;
        throw error;
      }
      if (!Object.prototype.hasOwnProperty.call(payload ?? {}, "result")) {
        throw new Error("Parano1d RPC returned an invalid JSON-RPC response.");
      }
      return payload.result;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function verifyCallReceiptOnCurrentChain(receiptHex) {
    await requireSyncedNode();
    const tip = await rpcCall("paranoid_getChainInfo", []);
    const anchorHeight = parseU64(String(tip?.height), "chain height");
    const anchorHash = tip?.best_hash;
    if (typeof anchorHash !== "string" || !anchorHash) {
      throw new Error("The node did not return a canonical chain tip hash.");
    }

    const receipt = await rpcCall("paranoid_verifyObjectReceipt", [receiptHex]);
    if (receipt?.valid !== true) throw new Error("The contract-call receipt did not verify.");

    const receiptHeight = parseU64(String(receipt.height), "receipt height");
    if (receiptHeight > anchorHeight) {
      throw new Error("The receipt height is above the anchored chain tip.");
    }

    const [receiptBlockHash, anchorBlockHash] = await Promise.all([
      rpcCall("paranoid_getBlockHash", [new LosslessNumber(receiptHeight.toString())]),
      rpcCall("paranoid_getBlockHash", [new LosslessNumber(anchorHeight.toString())]),
    ]);
    if (!receiptBlockHash || anchorBlockHash !== anchorHash) {
      throw new Error("The chain changed while checking this receipt. Open the file again.");
    }

    return {
      ...receipt,
      canonical: true,
      block_hash: receiptBlockHash,
      verified_tip_height: anchorHeight.toString(),
      verified_tip_hash: anchorHash,
    };
  }

  async function inspectSharedContract(value) {
    const file = validateSharedContractFile(value);
    const info = await rpcCall("paranoid_createObject", [{
      kind: "custom",
      opening_hex: file.opening_hex,
    }]);
    if (info?.opening_hex?.toLowerCase() !== file.opening_hex) {
      throw new Error("The local Parano1d constructor did not return the same canonical opening.");
    }
    let receipt = null;
    if (file.proof?.kind === "call") {
      receipt = await verifyCallReceiptOnCurrentChain(file.proof.receipt_hex);
      const bindsOriginal = receipt.original?.opening_hex?.toLowerCase() === file.opening_hex;
      const bindsSuccessor = receipt.successor?.opening_hex?.toLowerCase() === file.opening_hex;
      if (!bindsOriginal && !bindsSuccessor) {
        throw new Error("The attached receipt does not establish the exact opening in this shared file.");
      }
    }
    return { file, info, receipt };
  }

  async function requireSyncedNode() {
    const status = await rpcCall("paranoid_getNodeStatus", []);
    return assertNodeSynced(status);
  }

  async function handle(request, response) {
    const origin = request.headers.origin ?? null;
    const remoteAddress = request.socket.remoteAddress ?? "";
    const host = request.headers.host ?? "";
    if (!isLoopbackAddress(remoteAddress) || !["127.0.0.1:8787", "localhost:8787", "[::1]:8787"].includes(host)) {
      return sendJson(response, 403, { error: "Loopback access only." });
    }
    if (origin && !originSet.has(origin)) {
      return sendJson(response, 403, { error: "Browser origin is not allowed." });
    }
    if (request.method === "OPTIONS") {
      response.writeHead(204, {
        "Access-Control-Allow-Origin": origin ?? "null",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Allow-Private-Network": "true",
        "Access-Control-Max-Age": "600",
        Vary: "Origin",
      });
      return response.end();
    }

    const url = new URL(request.url ?? "/", "http://127.0.0.1:8787");
    try {
      if (request.method === "GET" && url.pathname === "/api/health") {
        const [protocolResult, chainResult, statusResult] = await Promise.allSettled([
          rpcCall("paranoid_getContractProtocol", []),
          rpcCall("paranoid_getChainInfo", []),
          rpcCall("paranoid_getNodeStatus", []),
        ]);
        if (protocolResult.status === "rejected" || chainResult.status === "rejected" || statusResult.status === "rejected") {
          return sendJson(response, 503, {
            connected: false,
            node: null,
            message: "The local Parano1d node did not answer all three read-only health requests.",
          }, origin);
        }
        const protocol = protocolResult.value;
        const chain = chainResult.value;
        const status = statusResult.value;
        return sendJson(response, 200, {
          connected: true,
          node: {
            abiVersion: protocol.abi_version ?? null,
            runtimeAvailable: protocol.runtime_available === true,
            protocolTipHeight: String(protocol.tip_height ?? ""),
            chainHeight: String(chain.height ?? ""),
            tipHash: chain.best_hash ?? null,
            synced: status.synced === true,
            syncStage: status.sync_stage ?? "unknown",
            testnet: status.testnet === true,
            activationHeight: String(protocol.activation_height ?? ""),
            activeAtNextBlock: protocol.active_at_next_block === true,
            instructions: protocol.instructions ?? null,
            persistentRegisters: protocol.persistent_registers ?? null,
            classes: Array.isArray(protocol.classes) ? protocol.classes : [],
          },
          checkedAt: new Date().toISOString(),
        }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/recover/vault") {
        const input = validateSearchInput(await readJson(request));
        const matches = [];
        let checked = 0;
        const unlockValues = [];
        for (let value = input.unlock.from; value <= input.unlock.to && value <= U64_MAX; value += input.unlock.step) unlockValues.push(value);
        const feeValues = [];
        for (let value = input.fee.from; value <= input.fee.to && value <= U64_MAX; value += input.fee.step) feeValues.push(value);
        const combinations = [];
        for (const unlockHeight of unlockValues) {
          for (const maxFee of feeValues) combinations.push({ unlockHeight, maxFee });
        }
        let cursor = 0;
        const worker = async () => {
          while (true) {
            const index = cursor++;
            if (index >= combinations.length) return;
            const candidate = combinations[index];
            const object = await rpcCall("paranoid_createObject", [{
              kind: "timelocked_vault",
              owner: input.owner,
              unlock_height: new LosslessNumber(candidate.unlockHeight.toString()),
              max_fee_micronoid: new LosslessNumber(candidate.maxFee.toString()),
            }]);
            checked += 1;
            if (object?.address === input.targetAddress && typeof object.opening_hex === "string") {
              matches.push({
                address: object.address,
                opening_hex: object.opening_hex,
                unlock_height: candidate.unlockHeight.toString(),
                max_fee_micronoid: candidate.maxFee.toString(),
                abi_version: object.abi_version ?? null,
              });
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, combinations.length) }, () => worker()));
        return sendJson(response, 200, {
          status: matches.length ? "match_found" : "no_match_within_bounds",
          checkedCandidates: checked,
          matches,
          note: matches.length
            ? "The official local Parano1d constructor returned an opening whose address matches the supplied target. This does not prove any instance is funded."
            : "No matching address was found inside the exact supplied ranges. This does not prove that no valid opening exists outside those bounds.",
        }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/recover/template") {
        const input = await readJson(request);
        const definition = input.definition;
        const targetAddress = typeof input.targetAddress === "string" ? input.targetAddress.trim() : "";
        if (!definition || typeof definition !== "object" || Array.isArray(definition)) throw new Error("A contract definition object is required.");
        const kind = definition.kind;
        const schemas = {
          timelocked_vault: { addresses: ["owner"], numbers: ["unlock_height", "max_fee_micronoid"] },
          refundable_payment: { addresses: ["payer", "payee"], numbers: ["expiry_height", "max_fee_micronoid"] },
          allowance_wallet: { addresses: ["spending_key", "recovery_key"], nullableAddresses: ["payout_recipient"], numbers: ["recover_at", "max_fee_micronoid", "max_payout_micronoid", "min_retained_micronoid"] },
          period_budget_wallet: { addresses: ["spending_key", "recovery_key"], nullableAddresses: ["payout_recipient"], numbers: ["recover_at", "max_fee_micronoid", "max_payout_micronoid", "min_retained_micronoid", "start_height", "period_blocks", "budget_micronoid"] },
          recurring_payment: { addresses: ["payer", "payee"], numbers: ["first_due_height", "period_blocks", "payment_micronoid", "recover_at", "max_fee_micronoid"] },
          tranche_vesting: { addresses: ["beneficiary"], numbers: ["first_unlock_height", "period_blocks", "tranche_micronoid", "mature_at", "max_fee_micronoid"] },
        };
        const schema = schemas[kind];
        if (!schema) throw new Error("Unsupported contract template. Choose one of the six official Parano1d templates.");
        if (!/^o1[0-9a-z]{20,100}$/.test(targetAddress)) throw new Error("Target contract address must be a public Parano1d o1 address.");
        const allowed = new Set(["kind", ...schema.addresses, ...(schema.nullableAddresses ?? []), ...schema.numbers]);
        for (const key of Object.keys(definition)) if (!allowed.has(key)) throw new Error(`Unknown ${kind} field: ${key}.`);
        const ranges = input.ranges ?? {};
        if (!ranges || typeof ranges !== "object" || Array.isArray(ranges)) throw new Error("ranges must be an object keyed by numeric constructor fields.");
        for (const key of Object.keys(ranges)) if (!schema.numbers.includes(key)) throw new Error(`Field ${key} cannot be searched for ${kind}.`);
        const base = { kind };
        for (const key of schema.addresses) {
          const value = definition[key];
          if (typeof value !== "string" || !/^o1[0-9a-z]{20,100}$/.test(value.trim())) throw new Error(`${key} must be a public Parano1d o1 address.`);
          base[key] = value.trim();
        }
        for (const key of schema.nullableAddresses ?? []) {
          const value = definition[key];
          if (value !== null && value !== undefined && (typeof value !== "string" || !/^o1[0-9a-z]{20,100}$/.test(value.trim()))) throw new Error(`${key} must be null or a public Parano1d o1 address.`);
          base[key] = value == null ? null : value.trim();
        }
        const candidateRanges = [];
        for (const key of schema.numbers) {
          if (Object.prototype.hasOwnProperty.call(ranges, key)) {
            const range = makeRange(ranges[key], key);
            candidateRanges.push({ key, range });
          } else {
            base[key] = new LosslessNumber(parseU64(String(definition[key]), key).toString());
          }
        }
        const total = candidateRanges.reduce((count, item) => count * item.range.count, 1n);
        const limit = input.limit === undefined ? 128 : input.limit;
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 128) throw new Error("Candidate limit must be a whole number from 1 to 128.");
        if (total > BigInt(limit)) throw new Error(`The requested search contains ${total} candidates; the safety limit is ${limit}.`);
        const candidates = [];
        const build = (index, values) => {
          if (index === candidateRanges.length) { candidates.push({ ...base, ...values }); return; }
          const { key, range } = candidateRanges[index];
          for (let value = range.from; value <= range.to && value <= U64_MAX; value += range.step) {
            build(index + 1, { ...values, [key]: new LosslessNumber(value.toString()) });
          }
        };
        build(0, {});
        if (!candidates.length) candidates.push(base);
        const matches = [];
        let checked = 0;
        let cursor = 0;
        const worker = async () => {
          while (true) {
            const index = cursor++;
            if (index >= candidates.length) return;
            const candidate = candidates[index];
            const object = await rpcCall("paranoid_createObject", [candidate]);
            checked += 1;
            if (object?.address === targetAddress && typeof object.opening_hex === "string") {
              matches.push({
                address: object.address,
                opening_hex: object.opening_hex,
                definition: Object.fromEntries(Object.entries(candidate).map(([key, value]) => [key, isLosslessNumber(value) ? value.toString() : value])),
                abi_version: object.abi_version ?? null,
              });
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, candidates.length) }, () => worker()));
        return sendJson(response, 200, {
          status: matches.length ? "match_found" : "no_match_within_bounds",
          kind,
          checkedCandidates: checked,
          matches,
          note: matches.length
            ? "The official local Parano1d constructor returned an opening whose address exactly matches the target. This does not prove any instance is funded."
            : "No matching opening was found within the supplied fixed parameters and bounded numeric ranges. Unknown fixed parameters or values outside those ranges remain untested.",
        }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/object/restore") {
        const input = await readJson(request);
        const address = typeof input.address === "string" ? input.address.trim() : "";
        if (!/^o1[0-9a-z]{20,100}$/.test(address)) throw new Error("Enter a canonical-looking public Parano1d contract address.");
        const result = await rpcCall("paranoid_walletGetObjectOpening", [address]);
        if (!result || typeof result.opening_hex !== "string" || result.address !== address) {
          throw new Error("The local wallet does not have public opening terms retained for this address. An arbitrary address preimage cannot be reconstructed from its hash.");
        }
        const openingHex = assertHex(result.opening_hex, "restored opening", 1398, 1398);
        return sendJson(response, 200, {
          restored: true,
          address: result.address,
          openingHex,
          abiVersion: result.abi_version ?? null,
          codeId: result.code_id ?? null,
          state: result.state ?? null,
          note: "Opening restored from this node's locally retained wallet records. This is not a global chain lookup or proof of a funded live instance.",
        }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/object/status") {
        await requireSyncedNode();
        const input = await readJson(request);
        const openingHex = assertHex(input.openingHex, "openingHex", 1398, 1398);
        const slotIndex = input.slotIndex;
        if (!Number.isSafeInteger(slotIndex) || slotIndex < 0 || slotIndex > 0xffffffff) throw new Error("slotIndex must be a u32.");
        const result = await rpcCall("paranoid_getObjectStatus", [openingHex, slotIndex]);
        return sendJson(response, 200, { ...result, queriedAt: new Date().toISOString() }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/object/states") {
        await requireSyncedNode();
        const input = await readJson(request);
        const openingHex = assertHex(input.openingHex, "openingHex", 1398, 1398);
        const afterRoot = input.afterRoot === undefined ? null : input.afterRoot;
        if (afterRoot !== null && (typeof afterRoot !== "string" || !/^[0-9a-f]{64}$/i.test(afterRoot))) throw new Error("afterRoot must be null or a 32-byte hexadecimal root.");
        const limit = input.limit ?? 64;
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 64) throw new Error("limit must be from 1 to 64.");
        const result = await rpcCall("paranoid_walletListObjectStates", [openingHex, afterRoot, limit]);
        return sendJson(response, 200, { ...result, queriedAt: new Date().toISOString() }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/object/activity") {
        await requireSyncedNode();
        const input = await readJson(request);
        const openingHex = assertHex(input.openingHex, "openingHex", 1398, 1398);
        const afterCursor = input.afterCursor === undefined ? null : input.afterCursor;
        if (afterCursor !== null && (typeof afterCursor !== "string" || afterCursor.length > 512)) throw new Error("afterCursor must be null or a cursor string of at most 512 characters.");
        const limit = input.limit ?? 64;
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 64) throw new Error("limit must be from 1 to 64.");
        const result = await rpcCall("paranoid_walletListObjectReceipts", [openingHex, afterCursor, limit]);
        return sendJson(response, 200, { ...result, queriedAt: new Date().toISOString() }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/verify/payment-receipt") {
        await requireSyncedNode();
        const input = await readJson(request, 256 * 1024 + 1024);
        const receiptHex = assertHex(input.receiptHex, "receiptHex", null, 256 * 1024);
        const result = await rpcCall("paranoid_verifyReceipt", [receiptHex]);
        const expectedAddress = input.expectedAddress === undefined ? null : String(input.expectedAddress).trim();
        const expectedAmount = input.expectedAmountMicronoid === undefined ? null : String(input.expectedAmountMicronoid);
        if ((expectedAddress === null) !== (expectedAmount === null)) throw new Error("Provide both expectedAddress and expectedAmountMicronoid to verify a specific deposit.");
        if (expectedAddress !== null && !/^o1[0-9a-z]{20,100}$/.test(expectedAddress)) throw new Error("expectedAddress must be a public Parano1d o1 address.");
        if (expectedAmount !== null) parseU64(expectedAmount, "expectedAmountMicronoid");
        const baseVerified = result?.merkle_valid === true && result?.canonical === true && result?.confirmed === true;
        const matchedOutput = expectedAddress === null ? null : (result?.authenticated_summary?.outputs ?? []).find((output) =>
          output?.owner === expectedAddress && String(output?.amount_micronoid) === expectedAmount
        ) ?? null;
        const depositMatched = expectedAddress === null ? null : Boolean(matchedOutput);
        const verified = baseVerified && (expectedAddress === null || depositMatched === true);
        return sendJson(response, 200, {
          ...result,
          valid: verified,
          baseVerified,
          expectedDeposit: expectedAddress === null ? null : {
            address: expectedAddress,
            amount_micronoid: expectedAmount,
            matched: depositMatched,
            output: matchedOutput,
          },
          note: !baseVerified
            ? "The ordinary payment receipt is not fully verified as confirmed and canonical. Do not treat it as evidence of a deposit."
            : expectedAddress !== null && !depositMatched
              ? "The receipt is valid and canonical, but no authenticated output exactly matches the expected contract address and amount."
              : expectedAddress !== null
                ? "The receipt is valid, canonical and confirmed, and an authenticated output exactly matches the expected contract address and amount."
                : "The receipt is valid, canonical and confirmed. Supply the expected contract address and amount to bind this evidence to a specific deposit.",
          verifiedAt: new Date().toISOString(),
        }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/recover/payment") {
        const input = await readJson(request);
        const payer = typeof input.payer === "string" ? input.payer.trim() : "";
        const payee = typeof input.payee === "string" ? input.payee.trim() : "";
        const targetAddress = typeof input.targetAddress === "string" ? input.targetAddress.trim() : "";
        for (const [label, value] of [["payer", payer], ["payee", payee], ["targetAddress", targetAddress]]) {
          if (!/^o1[0-9a-z]{20,100}$/.test(value)) throw new Error(`${label} must be a canonical-looking public Parano1d o1 address.`);
        }
        const expiry = makeRange(input.expiryHeight, "expiryHeight");
        const fee = makeRange(input.maxFee, "maxFee");
        const total = expiry.count * fee.count;
        const limit = input.limit === undefined ? 128 : input.limit;
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 128) throw new Error("Candidate limit must be a whole number from 1 to 128.");
        if (total > BigInt(limit)) throw new Error(`The requested search contains ${total} candidates; the current safety limit is ${limit}.`);
        const matches = [];
        let checked = 0;
        const combinations = [];
        for (let expiryHeight = expiry.from; expiryHeight <= expiry.to && expiryHeight <= U64_MAX; expiryHeight += expiry.step) {
          for (let maxFee = fee.from; maxFee <= fee.to && maxFee <= U64_MAX; maxFee += fee.step) combinations.push({ expiryHeight, maxFee });
        }
        let cursor = 0;
        const worker = async () => {
          while (true) {
            const index = cursor++;
            if (index >= combinations.length) return;
            const candidate = combinations[index];
            const object = await rpcCall("paranoid_createObject", [{
              kind: "refundable_payment",
              payer,
              payee,
              expiry_height: new LosslessNumber(candidate.expiryHeight.toString()),
              max_fee_micronoid: new LosslessNumber(candidate.maxFee.toString()),
            }]);
            checked += 1;
            if (object?.address === targetAddress && typeof object.opening_hex === "string") {
              matches.push({
                address: object.address,
                opening_hex: object.opening_hex,
                expiry_height: candidate.expiryHeight.toString(),
                max_fee_micronoid: candidate.maxFee.toString(),
                abi_version: object.abi_version ?? null,
              });
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, combinations.length) }, () => worker()));
        return sendJson(response, 200, {
          status: matches.length ? "match_found" : "no_match_within_bounds",
          checkedCandidates: checked,
          matches,
          note: matches.length
            ? "The official local Parano1d constructor returned a refundable-payment opening whose address matches the supplied target. This does not prove any instance is funded."
            : "No matching refundable-payment opening was found inside the exact supplied ranges. This does not prove that no valid opening exists outside those bounds.",
        }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/verify/opening") {
        const input = await readJson(request);
        const openingHex = assertHex(input.openingHex, "openingHex", 1398, 1398);
        const result = await rpcCall("paranoid_createObject", [{ kind: "custom", opening_hex: openingHex }]);
        if (result?.opening_hex?.toLowerCase() !== openingHex) {
          throw new Error("The installed Parano1d constructor did not return the same canonical opening.");
        }
        return sendJson(response, 200, {
          valid: true,
          address: result.address,
          abiVersion: result.abi_version ?? null,
          openingHex: result.opening_hex,
          codeId: result.code_id ?? null,
          state: result.state ?? null,
          note: "The installed Parano1d constructor accepted this exact 699-byte opening. This is not a funded-state or receipt check.",
        }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/carry/inspect") {
        const value = await readJson(request, 5 * 1024 * 1024);
        const inspected = await inspectSharedContract(value);
        return sendJson(response, 200, {
          valid: true,
          name: inspected.file.name,
          format: inspected.file.format,
          version: inspected.file.version,
          address: inspected.info.address,
          openingHex: inspected.info.opening_hex,
          abiVersion: inspected.info.abi_version ?? null,
          hasCallReceipt: Boolean(inspected.receipt),
          receipt: inspected.receipt ? {
            txid: inspected.receipt.txid ?? null,
            height: inspected.receipt.height ?? null,
            authority: inspected.receipt.authority ?? null,
            terminal: inspected.receipt.terminal ?? null,
          } : null,
          note: "Shared contract terms were accepted by the local Parano1d constructor. No local watch record has been created yet.",
        }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/carry/import") {
        const value = await readJson(request, 5 * 1024 * 1024);
        const inspected = await inspectSharedContract(value);
        if (inspected.file.proof?.kind === "call") {
          const retained = await rpcCall("paranoid_walletImportObjectReceipt", [
            inspected.file.proof.receipt_hex,
            inspected.file.opening_hex,
          ]);
          if (retained?.valid !== true) throw new Error("The node did not retain the attached contract-call receipt.");
        }
        const watched = await rpcCall("paranoid_walletWatchObject", [inspected.file.opening_hex]);
        if (watched?.opening_hex?.toLowerCase() !== inspected.file.opening_hex) {
          throw new Error("The node did not retain the requested contract opening.");
        }
        return sendJson(response, 200, {
          imported: true,
          name: inspected.file.name,
          address: watched.address,
          abiVersion: watched.abi_version ?? null,
          receiptImported: Boolean(inspected.file.proof),
          note: "The public contract terms were added to the local node's watched contract library. This does not create spending authority.",
        }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/instances") {
        await requireSyncedNode();
        const input = await readJson(request);
        const openingHex = assertHex(input.openingHex, "openingHex", 1398, 1398);
        const fromSlot = input.fromSlot ?? 0;
        const limit = input.limit ?? 64;
        if (!Number.isSafeInteger(fromSlot) || fromSlot < 0 || fromSlot > 0xffffffff) throw new Error("fromSlot must be a u32.");
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 256) throw new Error("limit must be from 1 to 256.");
        const result = await rpcCall("paranoid_getObjectInstances", [openingHex, fromSlot, limit]);
        return sendJson(response, 200, { ...result, queriedAt: new Date().toISOString() }, origin);
      }

      if (request.method === "POST" && url.pathname === "/api/verify/receipt") {
        await requireSyncedNode();
        const input = await readJson(request, MAX_RECEIPT_HEX + 1024);
        const receiptHex = assertHex(input.receiptHex, "receiptHex", null, MAX_RECEIPT_HEX);
        const result = await verifyCallReceiptOnCurrentChain(receiptHex);
        return sendJson(response, 200, { ...result, verifiedAt: new Date().toISOString() }, origin);
      }

      return sendJson(response, 404, { error: "Route not found." }, origin);
    } catch (error) {
      const status = error?.statusCode ?? (error?.name === "AbortError" ? 504 : 400);
      return sendJson(response, status, {
        error: error?.message ?? "Bridge request failed.",
        rpcCode: error?.rpcCode ?? null,
      }, origin);
    }
  }

  return http.createServer((request, response) => {
    void handle(request, response);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rpcUrl = process.env.PARANO1D_RPC_URL ?? DEFAULT_RPC_URL;
  const configuredOrigins = (process.env.RELATCH_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => {
      const parsed = new URL(value);
      if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== value || parsed.username || parsed.password) {
        throw new Error("RELATCH_ALLOWED_ORIGINS must be a comma-separated list of exact HTTP(S) origins without paths or credentials.");
      }
      return parsed.origin;
    });
  const server = createBridgeServer({
    rpcUrl,
    allowedOrigins: resolveAllowedOrigins(configuredOrigins),
  });
  server.listen(8787, "127.0.0.1", () => {
    process.stdout.write("Relatch bridge listening on 127.0.0.1:8787 (loopback only).\n");
  });
}
