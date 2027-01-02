export interface BridgeHealth {
  connected: boolean;
  node: {
    abiVersion: number | null;
    runtimeAvailable: boolean;
    protocolTipHeight: string;
    chainHeight: string;
    tipHash: string | null;
    synced: boolean;
    syncStage: "headers" | "state" | "tip" | "unknown";
    testnet: boolean;
    activationHeight?: string;
    activeAtNextBlock?: boolean;
    instructions?: number | null;
    persistentRegisters?: number | null;
    classes?: Array<{ class: string; pages: number; live_inputs: number; contract_calls: number }>;
  } | null;
  checkedAt?: string;
  message?: string;
}

export interface VaultSearchRequest {
  owner: string;
  targetAddress: string;
  unlockHeight: { from: string; to: string; step: string };
  maxFee: { from: string; to: string; step: string };
  limit?: number;
}

export interface VaultSearchResult {
  status: "match_found" | "no_match_within_bounds";
  checkedCandidates: number;
  matches: Array<{
    address: string;
    opening_hex: string;
    unlock_height: string;
    max_fee_micronoid: string;
    abi_version: number | null;
  }>;
  note: string;
}

const BRIDGE_STORAGE_KEY = "relatch.connection.base.v1";
const BRIDGE_TOKEN_SESSION_KEY = "relatch.connection.token.v1";
const BRIDGE_TOKEN_ORIGIN_SESSION_KEY = "relatch.connection.token-origin.v1";
const FALLBACK_LOCAL_BRIDGE = "http://127.0.0.1:8787";
const ENV_BRIDGE_BASE = (import.meta.env.VITE_RELATCH_BRIDGE_URL ?? "").trim();

function isLoopbackHost(hostname: string): boolean {
  return new Set(["localhost", "127.0.0.1", "[::1]"]).has(hostname.toLowerCase());
}

function initialBridgeToken(base: string): string {
  if (typeof window === "undefined") return "";
  try {
    const token = window.sessionStorage.getItem(BRIDGE_TOKEN_SESSION_KEY) ?? "";
    const boundOrigin = window.sessionStorage.getItem(BRIDGE_TOKEN_ORIGIN_SESSION_KEY) ?? "";
    if (!token || !isRemoteHttpsEndpoint(base) || boundOrigin !== base) {
      window.sessionStorage.removeItem(BRIDGE_TOKEN_SESSION_KEY);
      window.sessionStorage.removeItem(BRIDGE_TOKEN_ORIGIN_SESSION_KEY);
      return "";
    }
    return token;
  } catch { return ""; }
}

function isRemoteHttpsEndpoint(base: string): boolean {
  try {
    const url = new URL(base);
    return url.protocol === "https:" && !isLoopbackHost(url.hostname);
  } catch { return false; }
}

/**
 * Accept only an origin, never credentials, paths, query strings or fragments.
 * Remote endpoints must use HTTPS. Plain HTTP is allowed only for loopback.
 */
export function normalizeBridgeBaseUrl(raw: string): string {
  const value = raw.trim();
  if (!value) throw new Error("Enter a complete HTTPS endpoint or a local loopback URL.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Enter a valid URL beginning with https:// or http://127.0.0.1:.");
  }
  if (!["https:", "http:"].includes(url.protocol)) {
    throw new Error("Only HTTPS remote endpoints and HTTP loopback endpoints are supported.");
  }
  if (url.username || url.password) throw new Error("Do not put credentials or API tokens in a connection URL.");
  if (url.search || url.hash) throw new Error("Connection URLs cannot contain query strings or fragments.");
  if (url.pathname !== "/" && url.pathname !== "") {
    throw new Error("Enter the API origin only, without a path.");
  }
  if (url.protocol === "http:" && !isLoopbackHost(url.hostname)) {
    throw new Error("Remote connections must use HTTPS. HTTP is permitted only for localhost or 127.0.0.1.");
  }
  return url.origin;
}

function initialBridgeBase(): string {
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(BRIDGE_STORAGE_KEY);
      if (stored) return normalizeBridgeBaseUrl(stored);
    } catch {
      // Ignore unavailable or stale browser storage and use the build default.
    }
  }
  if (ENV_BRIDGE_BASE) {
    try { return normalizeBridgeBaseUrl(ENV_BRIDGE_BASE); } catch { /* use safe local default */ }
  }
  return FALLBACK_LOCAL_BRIDGE;
}

function isPublicEndpoint(base: string): boolean {
  try {
    const url = new URL(base);
    return url.protocol === "https:" && !isLoopbackHost(url.hostname);
  } catch {
    return false;
  }
}

let BRIDGE_BASE = initialBridgeBase();
let BRIDGE_TOKEN = initialBridgeToken(BRIDGE_BASE);
export let IS_PUBLIC_BRIDGE_MODE = isPublicEndpoint(BRIDGE_BASE);

function setActiveBridgeBase(base: string): void {
  BRIDGE_BASE = base;
  IS_PUBLIC_BRIDGE_MODE = isPublicEndpoint(base);
}

export function getBridgeBaseUrl(): string {
  return BRIDGE_BASE;
}

export function getBridgeToken(): string {
  return BRIDGE_TOKEN;
}

/** Keep operator bearer tokens in this tab only, never in URLs or localStorage. */
export function saveBridgeToken(raw: string): string {
  const token = raw.trim();
  if (token.length > 1024 || /[\x00-\x1f\x7f]/.test(token)) {
    throw new Error("The access token is invalid or too long.");
  }
  if (typeof window === "undefined") throw new Error("Connection settings are available in the browser only.");
  try {
    if (token && isRemoteHttpsEndpoint(BRIDGE_BASE)) {
      window.sessionStorage.setItem(BRIDGE_TOKEN_SESSION_KEY, token);
      window.sessionStorage.setItem(BRIDGE_TOKEN_ORIGIN_SESSION_KEY, BRIDGE_BASE);
    } else {
      window.sessionStorage.removeItem(BRIDGE_TOKEN_SESSION_KEY);
      window.sessionStorage.removeItem(BRIDGE_TOKEN_ORIGIN_SESSION_KEY);
    }
  } catch {
    throw new Error("Your browser could not save the access token for this tab.");
  }
  BRIDGE_TOKEN = token;
  return token;
}

export function getDefaultBridgeBaseUrl(): string {
  if (ENV_BRIDGE_BASE) {
    try { return normalizeBridgeBaseUrl(ENV_BRIDGE_BASE); } catch { /* use local default */ }
  }
  return FALLBACK_LOCAL_BRIDGE;
}

export function saveBridgeBaseUrl(raw: string): string {
  const normalized = normalizeBridgeBaseUrl(raw);
  if (typeof window === "undefined") throw new Error("Connection settings are available in the browser only.");
  try {
    window.localStorage.setItem(BRIDGE_STORAGE_KEY, normalized);
  } catch {
    throw new Error("Your browser could not save this connection. Check its site storage permissions.");
  }
  if (normalized !== BRIDGE_BASE) {
    try {
      window.sessionStorage.removeItem(BRIDGE_TOKEN_SESSION_KEY);
      window.sessionStorage.removeItem(BRIDGE_TOKEN_ORIGIN_SESSION_KEY);
    } catch { /* in-memory token is still cleared */ }
    BRIDGE_TOKEN = "";
  }
  setActiveBridgeBase(normalized);
  return normalized;
}

export function resetBridgeBaseUrl(): string {
  if (typeof window !== "undefined") {
    try { window.localStorage.removeItem(BRIDGE_STORAGE_KEY); } catch { /* in-memory reset still works */ }
  }
  const base = getDefaultBridgeBaseUrl();
  try {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(BRIDGE_TOKEN_SESSION_KEY);
      window.sessionStorage.removeItem(BRIDGE_TOKEN_ORIGIN_SESSION_KEY);
    }
  } catch { /* in-memory reset still works */ }
  BRIDGE_TOKEN = "";
  setActiveBridgeBase(base);
  return base;
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  timeoutMs = 15_000,
  base = BRIDGE_BASE,
  tokenOverride?: string,
): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init?.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const token = tokenOverride ?? (base === BRIDGE_BASE ? BRIDGE_TOKEN : "");
  if (isRemoteHttpsEndpoint(base) && token) headers.set("Authorization", `Bearer ${token}`);
  try {
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
      cache: "no-store",
      redirect: "error",
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload?.error || `Relatch bridge returned HTTP ${response.status}.`);
    return payload as T;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function fetchBridgeHealth(): Promise<BridgeHealth> {
  return requestJson<BridgeHealth>("/api/health");
}

export function fetchBridgeHealthAt(baseUrl: string, accessToken = ""): Promise<BridgeHealth> {
  const normalized = normalizeBridgeBaseUrl(baseUrl);
  return requestJson<BridgeHealth>("/api/health", undefined, 12_000, normalized, accessToken);
}

export interface TemplateRecoveryRequest {
  definition: Record<string, string | null>;
  ranges: Record<string, { from: string; to: string; step: string }>;
  targetAddress: string;
  limit?: number;
}
export interface TemplateRecoveryResult {
  status: "match_found" | "no_match_within_bounds";
  kind: string;
  checkedCandidates: number;
  matches: Array<{ address: string; opening_hex: string; definition: Record<string, string | null>; abi_version: number | null }>;
  note: string;
}
export function searchTemplateCandidates(input: TemplateRecoveryRequest): Promise<TemplateRecoveryResult> {
  return requestJson<TemplateRecoveryResult>("/api/recover/template", {
    method: "POST",
    body: JSON.stringify(input),
  }, 120_000);
}

export function searchVaultCandidates(input: VaultSearchRequest): Promise<VaultSearchResult> {
  return requestJson<VaultSearchResult>("/api/recover/vault", {
    method: "POST",
    body: JSON.stringify(input),
  }, 120_000);
}

export function fetchObjectInstances(openingHex: string, fromSlot = 0, limit = 64): Promise<{
  address: string;
  height: number | string;
  tip_hash: string;
  slots: Array<{ slot_index: number; value: number | string; creation_id: number | string; owner: string; empty: boolean }>;
  next_slot: number | null;
}> {
  return requestJson("/api/instances", {
    method: "POST",
    body: JSON.stringify({ openingHex, fromSlot, limit }),
  });
}

export interface RefundablePaymentSearchRequest {
  payer: string;
  payee: string;
  targetAddress: string;
  expiryHeight: { from: string; to: string; step: string };
  maxFee: { from: string; to: string; step: string };
  limit?: number;
}

export interface RefundablePaymentSearchResult {
  status: "match_found" | "no_match_within_bounds";
  checkedCandidates: number;
  matches: Array<{
    address: string;
    opening_hex: string;
    expiry_height: string;
    max_fee_micronoid: string;
    abi_version: number | null;
  }>;
  note: string;
}

export function searchRefundablePaymentCandidates(input: RefundablePaymentSearchRequest): Promise<RefundablePaymentSearchResult> {
  return requestJson<RefundablePaymentSearchResult>("/api/recover/payment", {
    method: "POST",
    body: JSON.stringify(input),
  }, 120_000);
}

export interface RestoredOpening {
  restored: true;
  address: string;
  openingHex: string;
  abiVersion: number | null;
  codeId: string | null;
  state: string[] | null;
  note: string;
}

export function restoreOpening(address: string): Promise<RestoredOpening> {
  return requestJson<RestoredOpening>("/api/object/restore", {
    method: "POST",
    body: JSON.stringify({ address }),
  });
}

export function fetchObjectStatus(openingHex: string, slotIndex: number): Promise<Record<string, unknown>> {
  return requestJson("/api/object/status", {
    method: "POST",
    body: JSON.stringify({ openingHex, slotIndex }),
  });
}

export function fetchKnownObjectStates(openingHex: string, afterRoot: string | null = null, limit = 64): Promise<Record<string, unknown>> {
  return requestJson("/api/object/states", {
    method: "POST",
    body: JSON.stringify({ openingHex, afterRoot, limit }),
  });
}

export function fetchObjectActivity(openingHex: string, afterCursor: string | null = null, limit = 64): Promise<Record<string, unknown>> {
  return requestJson("/api/object/activity", {
    method: "POST",
    body: JSON.stringify({ openingHex, afterCursor, limit }),
  });
}

export interface PaymentReceiptVerification {
  merkle_valid?: boolean;
  canonical?: boolean;
  confirmed?: boolean;
  valid: boolean;
  note: string;
  baseVerified?: boolean;
  expectedDeposit?: {
    address: string;
    amount_micronoid: string;
    matched: boolean;
    output: { slot_index: number | string; amount_micronoid: number | string; owner: string } | null;
  } | null;
  authenticated_summary?: {
    txid?: string;
    outputs?: Array<{
      slot_index: number | string;
      amount_micronoid: number | string;
      owner: string;
    }>;
  };
}

export function verifyPaymentReceipt(receiptHex: string, expectedAddress: string, expectedAmountMicronoid: string): Promise<PaymentReceiptVerification> {
  return requestJson("/api/verify/payment-receipt", {
    method: "POST",
    body: JSON.stringify({ receiptHex, expectedAddress, expectedAmountMicronoid }),
  });
}

export interface ContractReceiptVerification {
  valid: boolean;
  height?: number | string;
  txid?: string;
  terminal?: boolean;
  authority?: string;
  input_micronoid?: number | string;
  fee_micronoid?: number | string;
  retained_micronoid?: number | string;
  original?: { address?: string; opening_hex?: string };
  successor?: { address?: string; opening_hex?: string } | null;
  payout?: { address: string; amount_micronoid: number | string } | null;
}

export function verifyObjectReceipt(receiptHex: string): Promise<ContractReceiptVerification> {
  return requestJson("/api/verify/receipt", {
    method: "POST",
    body: JSON.stringify({ receiptHex }),
  });
}

export interface OpeningVerification {
  valid: boolean;
  address: string;
  abiVersion: number | null;
  openingHex: string;
  codeId: string | null;
  state: string[] | null;
  note: string;
}

export function verifyOpeningWithNode(openingHex: string): Promise<OpeningVerification> {
  return requestJson<OpeningVerification>("/api/verify/opening", {
    method: "POST",
    body: JSON.stringify({ openingHex }),
  });
}



export interface Parano1dSharedContractFile {
  format: "parano1d-contract";
  version: 1;
  name: string;
  opening_hex: string;
  proof: null | { kind: "call"; receipt_hex: string };
}

export interface SharedContractPreview {
  valid: true;
  name: string;
  format: "parano1d-contract";
  version: 1;
  address: string;
  openingHex: string;
  abiVersion: number | null;
  hasCallReceipt: boolean;
  receipt: null | {
    txid: string | null;
    height: number | string | null;
    authority: string | null;
    terminal: boolean | null;
  };
  note: string;
}

export interface SharedContractImportResult {
  imported: true;
  name: string;
  address: string;
  abiVersion: number | null;
  receiptImported: boolean;
  note: string;
}

export function inspectSharedContractFile(file: Parano1dSharedContractFile): Promise<SharedContractPreview> {
  return requestJson<SharedContractPreview>("/api/carry/inspect", {
    method: "POST",
    body: JSON.stringify(file),
  });
}

export function importSharedContractFile(file: Parano1dSharedContractFile): Promise<SharedContractImportResult> {
  return requestJson<SharedContractImportResult>("/api/carry/import", {
    method: "POST",
    body: JSON.stringify(file),
  });
}
