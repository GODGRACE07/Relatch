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

const BRIDGE_BASE = (import.meta.env.VITE_RELATCH_BRIDGE_URL ?? "").replace(/\/+$/, "");

export const IS_PUBLIC_BRIDGE_MODE = (() => {
  try {
    const url = new URL(BRIDGE_BASE);
    return url.protocol === "https:" && !new Set(["localhost", "127.0.0.1", "[::1]"]).has(url.hostname);
  } catch {
    return false;
  }
})();

async function requestJson<T>(path: string, init?: RequestInit, timeoutMs = 15_000): Promise<T> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${BRIDGE_BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
      signal: controller.signal,
      cache: "no-store",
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
