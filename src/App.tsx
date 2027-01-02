import { lazy, Suspense, useEffect, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import TemplateRecoveryPanel from "./components/TemplateRecoveryPanel";
import NodeRecordsPanel from "./components/NodeRecordsPanel";
import ConnectionManager from "./components/ConnectionManager";
import { fetchBridgeHealth, fetchObjectInstances, searchVaultCandidates, verifyObjectReceipt, verifyOpeningWithNode, type BridgeHealth, type VaultSearchResult, type OpeningVerification,
  type Parano1dSharedContractFile, type SharedContractPreview, type SharedContractImportResult,
  inspectSharedContractFile, importSharedContractFile, restoreOpening, verifyPaymentReceipt, searchRefundablePaymentCandidates, IS_PUBLIC_BRIDGE_MODE } from "./lib/bridge";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  BadgeCheck,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  Database,
  FileCheck2,
  Fingerprint,
  Github,
  LayoutDashboard,
  Link2,
  LockKeyhole,
  Menu,
  Network,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  X,
} from "lucide-react";
import {
  canonicalVaultInput,
  createCandidateRecord,
  validateTimelockedVaultInput,
  type CandidateRecord,
  type TimelockedVaultInput,
} from "./lib/recovery";

const ChainScene = lazy(() => import("./components/ChainScene"));

type Page = "overview" | "recover" | "proof" | "carry" | "activity" | "settings";
type EventItem = { title: string; detail: string; time: string; kind: "draft" | "export" | "check" | "import" };

const navigation: { id: Page; label: string; icon: typeof LayoutDashboard; group: string }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, group: "WORKSPACE" },
  { id: "recover", label: "Recover", icon: RefreshCw, group: "WORKSPACE" },
  { id: "proof", label: "Proof", icon: ShieldCheck, group: "WORKSPACE" },
  { id: "carry", label: "Carry", icon: ArrowLeftRight, group: "WORKSPACE" },
  { id: "activity", label: "Activity", icon: Activity, group: "RECORDS" },
  { id: "settings", label: "Settings", icon: SlidersHorizontal, group: "SYSTEM" },
];

function parseSharedContractFile(raw: string): Parano1dSharedContractFile {
  if (raw.length > 5 * 1024 * 1024) throw new Error("The shared contract file exceeds 5 MiB.");
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("The file must contain a Parano1d shared contract JSON object.");
  }
  const candidate = value as Record<string, unknown>;
  if (candidate.format !== "parano1d-contract" || candidate.version !== 1) {
    throw new Error("Unsupported shared contract format or version.");
  }
  if (typeof candidate.name !== "string" || candidate.name.length > 64 || /[\u0000-\u001f\u007f]/.test(candidate.name)) {
    throw new Error("The shared contract name is invalid or too long.");
  }
  if (typeof candidate.opening_hex !== "string" || !/^(?:[0-9a-f]{2}){699}$/i.test(candidate.opening_hex.replace(/^0x/i, ""))) {
    throw new Error("The contract opening must contain exactly 699 bytes of hexadecimal.");
  }
  let proof: Parano1dSharedContractFile["proof"] = null;
  if (candidate.proof !== null && candidate.proof !== undefined) {
    if (!candidate.proof || typeof candidate.proof !== "object" || Array.isArray(candidate.proof)) {
      throw new Error("The shared contract proof is invalid.");
    }
    const sharedProof = candidate.proof as Record<string, unknown>;
    if (sharedProof.kind !== "call") {
      throw new Error("This build currently supports contract-call receipts in shared files. Funding receipts use the separate ordinary payment receipt format.");
    }
    if (typeof sharedProof.receipt_hex !== "string" ||
        !/^(?:[0-9a-f]{2})+$/i.test(sharedProof.receipt_hex) ||
        sharedProof.receipt_hex.length > 2_221_248) {
      throw new Error("The attached contract-call receipt is malformed or exceeds its size limit.");
    }
    proof = { kind: "call", receipt_hex: sharedProof.receipt_hex.toLowerCase() };
  }
  return {
    format: "parano1d-contract",
    version: 1,
    name: candidate.name,
    opening_hex: candidate.opening_hex.replace(/^0x/i, "").toLowerCase(),
    proof,
  };
}

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

async function fingerprint(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash)).map((v) => v.toString(16).padStart(2, "0")).join("");
}

function App() {
  const [page, setPage] = useState<Page>("overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealth | null>(null);
  const [bridgeBusy, setBridgeBusy] = useState(false);
  const [targetAddress, setTargetAddress] = useState("");
  const [unlockHeightTo, setUnlockHeightTo] = useState("");
  const [unlockHeightStep, setUnlockHeightStep] = useState("1");
  const [maxFeeTo, setMaxFeeTo] = useState("");
  const [maxFeeStep, setMaxFeeStep] = useState("1");
  const [paymentPayer, setPaymentPayer] = useState("");
  const [paymentPayee, setPaymentPayee] = useState("");
  const [paymentTarget, setPaymentTarget] = useState("");
  const [expiryFrom, setExpiryFrom] = useState("");
  const [expiryTo, setExpiryTo] = useState("");
  const [expiryStep, setExpiryStep] = useState("1");
  const [paymentFeeFrom, setPaymentFeeFrom] = useState("");
  const [paymentFeeTo, setPaymentFeeTo] = useState("");
  const [paymentFeeStep, setPaymentFeeStep] = useState("1");
  const [paymentSearchBusy, setPaymentSearchBusy] = useState(false);
  const [paymentSearchError, setPaymentSearchError] = useState("");
  const [paymentSearchResult, setPaymentSearchResult] = useState<Awaited<ReturnType<typeof searchRefundablePaymentCandidates>> | null>(null);
  const [searchResult, setSearchResult] = useState<VaultSearchResult | null>(null);
  const [instanceResult, setInstanceResult] = useState<Awaited<ReturnType<typeof fetchObjectInstances>> | null>(null);
  const [instanceError, setInstanceError] = useState("");
  const [owner, setOwner] = useState("");
  const [unlockHeight, setUnlockHeight] = useState("");
  const [maxFee, setMaxFee] = useState("");
  const [candidate, setCandidate] = useState<CandidateRecord | null>(null);
  const [candidateFingerprint, setCandidateFingerprint] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [openingHex, setOpeningHex] = useState("");
  const [openingVerification, setOpeningVerification] = useState<OpeningVerification | null>(null);
  const [openingVerificationError, setOpeningVerificationError] = useState("");
  const [openingVerificationBusy, setOpeningVerificationBusy] = useState(false);
  const [receiptHex, setReceiptHex] = useState("");
  const [receiptResult, setReceiptResult] = useState<Awaited<ReturnType<typeof verifyObjectReceipt>> | null>(null);
  const [receiptError, setReceiptError] = useState("");
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [restoreAddress, setRestoreAddress] = useState("");
  const [restoreError, setRestoreError] = useState("");
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [paymentReceiptHex, setPaymentReceiptHex] = useState("");
  const [expectedDepositAddress, setExpectedDepositAddress] = useState("");
  const [expectedDepositAmount, setExpectedDepositAmount] = useState("");
  const [paymentReceiptResult, setPaymentReceiptResult] = useState<Awaited<ReturnType<typeof verifyPaymentReceipt>> | null>(null);
  const [paymentReceiptError, setPaymentReceiptError] = useState("");
  const [paymentReceiptBusy, setPaymentReceiptBusy] = useState(false);
  const [hexResult, setHexResult] = useState<"idle" | "valid" | "invalid">("idle");
  const [events, setEvents] = useState<EventItem[]>([]);
  const [copied, setCopied] = useState(false);
  const [sharedContractName, setSharedContractName] = useState("Recovered contract");
  const [sharedFile, setSharedFile] = useState<Parano1dSharedContractFile | null>(null);
  const [sharedFileName, setSharedFileName] = useState("");
  const [sharedPreview, setSharedPreview] = useState<SharedContractPreview | null>(null);
  const [sharedImportResult, setSharedImportResult] = useState<SharedContractImportResult | null>(null);
  const [sharedError, setSharedError] = useState("");
  const [sharedBusy, setSharedBusy] = useState(false);

  const current = navigation.find((item) => item.id === page)!;
  const params: TimelockedVaultInput = { owner, unlockHeight, maxFee };
  const bridgeConnected = bridgeHealth?.connected === true;
  const bridgeSynced = bridgeConnected && bridgeHealth?.node?.synced === true;

  useEffect(() => {
    let active = true;
    fetchBridgeHealth()
      .then((health) => { if (active) setBridgeHealth(health); })
      .catch(() => {
        if (active) setBridgeHealth({ connected: false, node: null, message: IS_PUBLIC_BRIDGE_MODE ? "Shared public API unavailable." : "Local bridge unavailable." });
      });
    return () => { active = false; };
  }, []);

  const refreshNode = async () => {
    setBridgeBusy(true);
    try {
      const health = await fetchBridgeHealth();
      setBridgeHealth(health);
    } catch (error) {
      setBridgeHealth({ connected: false, node: null, message: error instanceof Error ? error.message : "Bridge unavailable." });
    } finally {
      setBridgeBusy(false);
    }
  };

  const go = (target: Page) => {
    setPage(target);
    setMobileOpen(false);
    setNotice("");
  };

  const addEvent = (item: Omit<EventItem, "time">) => {
    setEvents((old) => [{ ...item, time: new Date().toISOString() }, ...old]);
  };

  const prepareCandidate = async () => {
    const validation = validateTimelockedVaultInput(params);
    setErrors(validation);
    setNotice("");
    if (validation.length) return;
    try {
      const canonical = canonicalVaultInput(params);
      const digest = await fingerprint(canonical);
      const record = createCandidateRecord(params, `draft-${digest.slice(0, 12)}`);
      setCandidate(record);
      setCandidateFingerprint(digest);
      addEvent({ title: "Parameter draft prepared", detail: "timelocked_vault · local only", kind: "draft" });
      setNotice("Draft prepared locally. No opening has been reconstructed or verified.");
    } catch {
      setNotice("The local draft could not be prepared. Check the input and try again.");
    }
  };

  const searchOnNode = async () => {
    const nextErrors = [...validateTimelockedVaultInput(params)];
    const unlockEnd = unlockHeightTo.trim() || unlockHeight;
    const feeEnd = maxFeeTo.trim() || maxFee;
    const decimal = /^(0|[1-9][0-9]*)$/;
    if (!/^o1[0-9a-z]{20,100}$/.test(targetAddress.trim())) nextErrors.push("Enter the target contract address.");
    for (const [label, value] of [
      ["Unlock height end", unlockEnd],
      ["Unlock height step", unlockHeightStep],
      ["Maximum fee end", feeEnd],
      ["Maximum fee step", maxFeeStep],
    ]) {
      if (!decimal.test(value) || BigInt(value) > ((1n << 64n) - 1n)) nextErrors.push(`${label} must be a canonical u64 decimal string.`);
      else if (label.endsWith("step") && BigInt(value) === 0n) nextErrors.push(`${label} must be greater than zero.`);
    }
    if ([unlockHeight, unlockEnd, unlockHeightStep, maxFee, feeEnd, maxFeeStep].every((value) => decimal.test(value))) {
      if (BigInt(unlockEnd) < BigInt(unlockHeight)) nextErrors.push("Unlock height end must not be lower than its start.");
      if (BigInt(feeEnd) < BigInt(maxFee)) nextErrors.push("Maximum fee end must not be lower than its start.");
      if (BigInt(unlockHeightStep) > 0n && BigInt(maxFeeStep) > 0n && BigInt(unlockEnd) >= BigInt(unlockHeight) && BigInt(feeEnd) >= BigInt(maxFee)) {
        const heightCount = (BigInt(unlockEnd) - BigInt(unlockHeight)) / BigInt(unlockHeightStep) + 1n;
        const feeCount = (BigInt(feeEnd) - BigInt(maxFee)) / BigInt(maxFeeStep) + 1n;
        if (heightCount * feeCount > 128n) nextErrors.push("This search exceeds 128 candidates. Narrow the ranges or increase the steps.");
      }
    }
    setErrors(nextErrors);
    setSearchResult(null);
    setInstanceResult(null);
    setInstanceError("");
    if (nextErrors.length) return;
    if (!bridgeConnected) {
      setNotice(IS_PUBLIC_BRIDGE_MODE ? "The shared judge API is unavailable. The node host must be online, synchronized and running the public gateway." : "The local bridge and Parano1d node are not connected. Start the bridge beside your node, then refresh status.");
      return;
    }
    setBridgeBusy(true);
    try {
      const result = await searchVaultCandidates({
        owner: owner.trim(),
        targetAddress: targetAddress.trim(),
        unlockHeight: { from: unlockHeight, to: unlockEnd, step: unlockHeightStep },
        maxFee: { from: maxFee, to: feeEnd, step: maxFeeStep },
        limit: 128,
      });
      setSearchResult(result);
      addEvent({
        title: result.matches.length ? "Constructor address match found" : "Bounded search completed",
        detail: `timelocked_vault · ${result.checkedCandidates} candidates checked`,
        kind: "check",
      });
      if (result.matches[0]) {
        setOpeningHex(result.matches[0].opening_hex);
        setNotice("The official node constructor found an address match. Query live instances separately.");
      } else {
        setNotice(result.note);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The node search failed.");
    } finally {
      setBridgeBusy(false);
      void refreshNode();
    }
  };

  const searchRefundablePaymentOnNode = async () => {
    setPaymentSearchError("");
    setPaymentSearchResult(null);
    const decimal = /^(0|[1-9][0-9]*)$/;
    const expiryEnd = expiryTo.trim() || expiryFrom;
    const feeEnd = paymentFeeTo.trim() || paymentFeeFrom;
    const errors = [];
    for (const [label, value] of [["Payer", paymentPayer], ["Payee", paymentPayee], ["Target address", paymentTarget]]) {
      if (!/^o1[0-9a-z]{20,100}$/.test(value.trim())) errors.push(`${label} must be a public Parano1d o1 address.`);
    }
    for (const [label, value] of [["Expiry from", expiryFrom], ["Expiry to", expiryEnd], ["Expiry step", expiryStep], ["Maximum fee from", paymentFeeFrom], ["Maximum fee to", feeEnd], ["Maximum fee step", paymentFeeStep]]) {
      if (!decimal.test(value) || BigInt(value) > ((1n << 64n) - 1n)) errors.push(`${label} must be a canonical u64 decimal string.`);
      else if (label.endsWith("step") && BigInt(value) === 0n) errors.push(`${label} must be greater than zero.`);
    }
    if ([expiryFrom, expiryEnd, expiryStep, paymentFeeFrom, feeEnd, paymentFeeStep].every((value) => decimal.test(value) && BigInt(value) <= ((1n << 64n) - 1n))) {
      if (BigInt(expiryEnd) < BigInt(expiryFrom)) errors.push("Expiry end must not be lower than its start.");
      if (BigInt(feeEnd) < BigInt(paymentFeeFrom)) errors.push("Maximum fee end must not be lower than its start.");
      if (BigInt(expiryStep) > 0n && BigInt(paymentFeeStep) > 0n) {
        const total = ((BigInt(expiryEnd) - BigInt(expiryFrom)) / BigInt(expiryStep) + 1n) *
          ((BigInt(feeEnd) - BigInt(paymentFeeFrom)) / BigInt(paymentFeeStep) + 1n);
        if (total > 128n) errors.push("This search exceeds 128 candidates. Narrow the ranges or increase the steps.");
      }
    }
    if (errors.length) {
      setPaymentSearchError(errors.join(" "));
      return;
    }
    if (!bridgeConnected) {
      setPaymentSearchError("Connect the local Parano1d bridge before searching.");
      return;
    }
    setPaymentSearchBusy(true);
    try {
      const result = await searchRefundablePaymentCandidates({
        payer: paymentPayer.trim(),
        payee: paymentPayee.trim(),
        targetAddress: paymentTarget.trim(),
        expiryHeight: { from: expiryFrom, to: expiryEnd, step: expiryStep },
        maxFee: { from: paymentFeeFrom, to: feeEnd, step: paymentFeeStep },
        limit: 128,
      });
      setPaymentSearchResult(result);
      addEvent({
        title: result.matches.length ? "Refundable-payment opening matched" : "Refundable-payment search completed",
        detail: `refundable_payment · ${result.checkedCandidates} candidates checked`,
        kind: "check",
      });
      if (result.matches[0]) {
        setOpeningHex(result.matches[0].opening_hex);
        setNotice("Refundable-payment opening matched through the official constructor. Verify it in Proof and inspect live State separately.");
      }
    } catch (error) {
      setPaymentSearchError(error instanceof Error ? error.message : "Refundable-payment search failed.");
    } finally {
      setPaymentSearchBusy(false);
      void refreshNode();
    }
  };

  const inspectInstances = async () => {
    const match = searchResult?.matches[0];
    if (!match) return;
    if (!bridgeSynced) {
      setInstanceError("Current State queries are disabled until the local node reports synced.");
      return;
    }
    setBridgeBusy(true);
    setInstanceError("");
    try {
      const result = await fetchObjectInstances(match.opening_hex, 0, 64);
      setInstanceResult(result);
      addEvent({
        title: "Live contract instances queried",
        detail: `State height ${String(result.height)} · ${result.slots.length} slots returned`,
        kind: "check",
      });
    } catch (error) {
      setInstanceError(error instanceof Error ? error.message : "Instance query failed.");
    } finally {
      setBridgeBusy(false);
      void refreshNode();
    }
  };

  const inspectOpeningInstances = async () => {
    const opening = openingHex.trim().replace(/^0x/i, "");
    if (!/^(?:[0-9a-f]{2}){699}$/i.test(opening)) {
      setInstanceError("Enter a complete 699-byte opening before querying live State.");
      return;
    }
    if (!openingVerification?.valid || openingVerification.openingHex.toLowerCase() !== opening.toLowerCase()) {
      setInstanceError("Verify this exact opening with the official node before querying live State.");
      return;
    }
    if (!bridgeSynced) {
      setInstanceError("Current State queries are disabled until the local node reports synced.");
      return;
    }
    setBridgeBusy(true);
    setInstanceError("");
    setInstanceResult(null);
    try {
      const result = await fetchObjectInstances(opening, 0, 64);
      setInstanceResult(result);
      addEvent({ title: "Live contract instances queried", detail: `State height ${String(result.height)} · ${result.slots.length} slots returned`, kind: "check" });
    } catch (error) {
      setInstanceError(error instanceof Error ? error.message : "Instance query failed.");
    } finally {
      setBridgeBusy(false);
      void refreshNode();
    }
  };

  const loadMoreInstances = async () => {
    const opening = searchResult?.matches[0]?.opening_hex ?? openingHex.trim().replace(/^0x/i, "");
    const current = instanceResult;
    if (!opening || !current || current.next_slot === null) return;
    if (!bridgeSynced) {
      setInstanceError("Current State queries are disabled until the local node reports synced.");
      return;
    }
    setBridgeBusy(true);
    setInstanceError("");
    try {
      const next = await fetchObjectInstances(opening, current.next_slot, 64);
      const sameSnapshot = String(next.height) === String(current.height) && next.tip_hash === current.tip_hash;
      if (!sameSnapshot) {
        setInstanceResult(next);
        setInstanceError("The canonical tip changed while paging. The list was restarted from the new snapshot; review it before relying on the rows.");
      } else {
        setInstanceResult({
          ...current,
          slots: [...current.slots, ...next.slots],
          next_slot: next.next_slot,
        });
      }
    } catch (error) {
      setInstanceError(error instanceof Error ? error.message : "Could not load the next State page.");
    } finally {
      setBridgeBusy(false);
      void refreshNode();
    }
  };

  const exportCandidate = () => {
    if (!candidate) return;
    const payload = JSON.stringify(
      { ...candidate, inputFingerprint: candidateFingerprint, fingerprintPurpose: "Canonical public input fingerprint only; not a Parano1d commitment." },
      null,
      2,
    );
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "relatch-candidate-draft.json";
    anchor.click();
    URL.revokeObjectURL(url);
    addEvent({ title: "Candidate draft exported", detail: "JSON record · no private keys or opening bytes", kind: "export" });
    setNotice("Candidate draft exported. This file is not an official wallet import file.");
  };

  const validateOpeningOnNode = async () => {
    setOpeningVerification(null);
    setOpeningVerificationError("");
    setOpeningVerificationBusy(true);
    const normalized = openingHex.trim().replace(/^0x/i, "").replace(/\s+/g, "");
    if (!/^[0-9a-f]{1398}$/i.test(normalized)) {
      setOpeningVerificationError("A Parano1d contract opening must be exactly 699 bytes (1,398 hexadecimal characters).");
      setOpeningVerificationBusy(false);
      return;
    }
    if (!bridgeConnected) {
      setOpeningVerificationError("Connect the local Parano1d bridge before validating an opening.");
      setOpeningVerificationBusy(false);
      return;
    }
    try {
      const result = await verifyOpeningWithNode(normalized);
      setOpeningVerification(result);
      setHexResult("valid");
      addEvent({ title: "Opening accepted by Parano1d ABI", detail: `${result.address} · ABI ${result.abiVersion ?? "unknown"}`, kind: "check" });
    } catch (error) {
      setOpeningVerificationError(error instanceof Error ? error.message : "The Parano1d node rejected the opening.");
      setHexResult("invalid");
    } finally {
      setOpeningVerificationBusy(false);
    }
  };

  const verifyReceiptOnNode = async () => {
    setReceiptResult(null);
    setReceiptError("");
    const normalized = receiptHex.trim().replace(/^0x/i, "").replace(/\s+/g, "");
    if (!normalized || normalized.length % 2 !== 0 || normalized.length > 2_221_248 || !/^[0-9a-f]+$/i.test(normalized)) {
      setReceiptError("Paste a complete contract receipt as even-length hexadecimal, up to the documented size limit.");
      return;
    }
    if (!bridgeSynced) {
      setReceiptError("Receipt verification needs a connected, synced Parano1d node.");
      return;
    }
    setReceiptBusy(true);
    try {
      const result = await verifyObjectReceipt(normalized);
      setReceiptResult(result);
      addEvent({
        title: result.valid ? "Contract receipt verified" : "Contract receipt rejected",
        detail: result.valid ? `Height ${String(result.height)} · ${result.txid}` : "Official verifier returned valid=false",
        kind: "check",
      });
    } catch (error) {
      setReceiptError(error instanceof Error ? error.message : "Receipt verification failed.");
    } finally {
      setReceiptBusy(false);
    }
  };

  const restoreFromLocalWallet = async () => {
    setRestoreError("");
    setOpeningVerification(null);
    const address = restoreAddress.trim();
    if (!/^o1[0-9a-z]{20,100}$/.test(address)) {
      setRestoreError("Enter a public Parano1d contract address.");
      return;
    }
    if (IS_PUBLIC_BRIDGE_MODE) {
      setRestoreError("This shared judge service can verify public contract terms, but it cannot access a visitor's private local wallet. Run Relatch locally with your own node to restore wallet-retained openings.");
      return;
    }
    if (!bridgeConnected) {
      setRestoreError("Connect the local node before restoring its retained opening.");
      return;
    }
    setRestoreBusy(true);
    try {
      const restored = await restoreOpening(address);
      setOpeningHex(restored.openingHex);
      setSearchResult(null);
      setInstanceResult(null);
      setInstanceError("");
      const verified = await verifyOpeningWithNode(restored.openingHex);
      setOpeningVerification(verified);
      setHexResult("valid");
      addEvent({ title: "Opening restored from local wallet", detail: `${restored.address} · ABI ${verified.abiVersion ?? "unknown"}`, kind: "check" });
      setRestoreError("Opening restored from this node's local wallet records and revalidated with the official constructor. This does not discover arbitrary chain preimages.");
    } catch (error) {
      setRestoreError(error instanceof Error ? error.message : "The local wallet could not restore this opening.");
    } finally {
      setRestoreBusy(false);
    }
  };

  const verifyPaymentReceiptOnNode = async () => {
    setPaymentReceiptError("");
    setPaymentReceiptResult(null);
    const normalized = paymentReceiptHex.trim().replace(/^0x/i, "").replace(/\s+/g, "");
    if (!normalized || normalized.length % 2 !== 0 || normalized.length > 262144 || !/^[0-9a-f]+$/i.test(normalized)) {
      setPaymentReceiptError("Paste an ordinary payment receipt as even-length hexadecimal, up to 128 KiB decoded.");
      return;
    }
    if (!/^o1[0-9a-z]{20,100}$/.test(expectedDepositAddress.trim())) {
      setPaymentReceiptError("Enter the expected contract address to bind this receipt to a deposit.");
      return;
    }
    if (!/^(0|[1-9][0-9]*)$/.test(expectedDepositAmount) || BigInt(expectedDepositAmount) > ((1n << 64n) - 1n)) {
      setPaymentReceiptError("Enter the exact expected deposit amount in μNOID as a canonical u64 decimal string.");
      return;
    }
    if (!bridgeSynced) {
      setPaymentReceiptError("Ordinary payment receipt verification requires a connected, synced node.");
      return;
    }
    setPaymentReceiptBusy(true);
    try {
      const result = await verifyPaymentReceipt(normalized, expectedDepositAddress.trim(), expectedDepositAmount);
      setPaymentReceiptResult(result);
      addEvent({
        title: result.valid ? "Payment receipt verified" : "Payment receipt not confirmed",
        detail: result.valid ? `Canonical payment · ${String(result.authenticated_summary?.txid ?? "")}` : "Receipt did not pass all canonicality and confirmation checks",
        kind: "check",
      });
    } catch (error) {
      setPaymentReceiptError(error instanceof Error ? error.message : "Payment receipt verification failed.");
    } finally {
      setPaymentReceiptBusy(false);
    }
  };

  const receiptMatchesVerifiedOpening = Boolean(
    receiptResult?.valid &&
    openingVerification?.valid &&
    receiptResult.original?.opening_hex?.toLowerCase() === openingVerification.openingHex.toLowerCase() ||
    receiptResult?.valid &&
    openingVerification?.valid &&
    receiptResult.successor?.opening_hex?.toLowerCase() === openingVerification.openingHex.toLowerCase(),
  );

  const exportSharedContract = () => {
    if (!openingVerification?.valid) {
      setSharedError("Verify the opening with the official Parano1d node before exporting a wallet file.");
      return;
    }
    const normalizedReceipt = receiptHex.trim().replace(/^0x/i, "").replace(/\s+/g, "").toLowerCase();
    const attachReceipt = receiptMatchesVerifiedOpening &&
      /^[0-9a-f]+$/i.test(normalizedReceipt) &&
      normalizedReceipt.length % 2 === 0;
    const file: Parano1dSharedContractFile = {
      format: "parano1d-contract",
      version: 1,
      name: sharedContractName.trim() || "Relatch contract",
      opening_hex: openingVerification.openingHex.toLowerCase(),
      proof: attachReceipt ? { kind: "call", receipt_hex: normalizedReceipt } : null,
    };
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "relatch-parano1d-contract.json";
    anchor.click();
    URL.revokeObjectURL(url);
    addEvent({
      title: "Parano1d shared contract exported",
      detail: attachReceipt ? "Official v1 JSON · verified call receipt attached" : "Official v1 JSON · public terms only",
      kind: "export",
    });
    setSharedError(attachReceipt ? "" : receiptResult?.valid ? "The verified receipt was not attached because it does not establish these exact terms. The file contains public terms only." : "");
  };

  const selectSharedContractFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    setSharedFile(null);
    setSharedPreview(null);
    setSharedImportResult(null);
    setSharedError("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".json")) {
      setSharedError("Select a Parano1d shared contract .json file. Raw .receipt files are handled separately.");
      return;
    }
    void file.text().then((raw) => {
      const parsed = parseSharedContractFile(raw);
      setSharedFile(parsed);
      setSharedFileName(file.name);
      setSharedError("");
    }).catch((error: unknown) => {
      setSharedError(error instanceof Error ? error.message : "Could not read this shared contract file.");
    });
  };

  const previewSharedContract = async () => {
    if (!sharedFile) return;
    if (!bridgeConnected) {
      setSharedError("Connect the local Parano1d bridge before previewing a shared contract file.");
      return;
    }
    setSharedBusy(true);
    setSharedError("");
    setSharedPreview(null);
    setSharedImportResult(null);
    try {
      const preview = await inspectSharedContractFile(sharedFile);
      setSharedPreview(preview);
      addEvent({
        title: "Shared contract preview verified",
        detail: `${preview.address} · ABI ${preview.abiVersion ?? "unknown"}`,
        kind: "check",
      });
    } catch (error) {
      setSharedError(error instanceof Error ? error.message : "Shared contract preview failed.");
    } finally {
      setSharedBusy(false);
    }
  };

  const importSharedContract = async () => {
    if (!sharedFile || !sharedPreview) return;
    if (IS_PUBLIC_BRIDGE_MODE) {
      setSharedError("The public judge service can preview shared files but cannot import them into a visitor's private wallet. Use Relatch locally with your own node for wallet import.");
      return;
    }
    if (!bridgeConnected) {
      setSharedError("Connect the local Parano1d bridge before importing a shared contract.");
      return;
    }
    setSharedBusy(true);
    setSharedError("");
    try {
      const result = await importSharedContractFile(sharedFile);
      setSharedImportResult(result);
      addEvent({
        title: "Shared contract added to local node",
        detail: `${result.address} · ${result.receiptImported ? "call receipt retained" : "terms only"}`,
        kind: "import",
      });
    } catch (error) {
      setSharedError(error instanceof Error ? error.message : "Shared contract import failed.");
    } finally {
      setSharedBusy(false);
    }
  };

  const validateHex = () => {
    const normalized = openingHex.trim().replace(/^0x/i, "").replace(/\s+/g, "");
    const valid = normalized.length > 0 && normalized.length % 2 === 0 && /^[0-9a-f]+$/i.test(normalized);
    setHexResult(valid ? "valid" : "invalid");
    addEvent({
      title: valid ? "Opening hex syntax checked" : "Opening hex syntax rejected",
      detail: valid ? "Syntax only · cryptographic verification not performed" : "Input is empty or malformed",
      kind: "check",
    });
  };

  const copyFingerprint = async () => {
    if (!candidateFingerprint) return;
    try {
      await navigator.clipboard.writeText(candidateFingerprint);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice("Clipboard access is unavailable in this browser.");
    }
  };

  const Sidebar = (
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="brand">
        <div className="brand-mark"><Link2 size={21} strokeWidth={2.5} /></div>
        <div className="brand-name">relatch<span>.</span><small>CONTRACT RECOVERY</small></div>
        <button className="icon-btn mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={19} /></button>
      </div>
      <div className="workspace-switch">
        <div className="workspace-avatar">R</div>
        <div className="workspace-meta"><strong>Personal workspace</strong><span>Local session</span></div>
        <ChevronRight size={15} className="muted-icon" />
      </div>
      {["WORKSPACE", "RECORDS", "SYSTEM"].map((group) => (
        <div className="nav-group" key={group}>
          <div className="nav-caption">{group}</div>
          {navigation.filter((item) => item.group === group).map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.id} className={`nav-item ${page === item.id ? "active" : ""}`} onClick={() => go(item.id)}>
                <Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>
                {item.id === "recover" && <span className="nav-dot" />}
              </button>
            );
          })}
        </div>
      ))}
      <div className="sidebar-bottom">
        <div className="connection-card">
          <div className="connection-title"><span className={bridgeConnected ? "online-dot" : "pulse-dot"} /> Node connection</div>
          <strong>{bridgeSynced ? "Node synced" : bridgeConnected ? "Node syncing" : "Not connected"}</strong>
          <p>{bridgeConnected ? `ABI ${bridgeHealth?.node?.abiVersion ?? "—"} · ${bridgeHealth?.node?.syncStage ?? "unknown"}` : IS_PUBLIC_BRIDGE_MODE ? "The shared API gateway or its synchronized node is unavailable." : "Live network access needs the private local bridge."}</p>
          <button className="connection-link" onClick={refreshNode}>{bridgeBusy ? "Checking…" : "Refresh node status"} <RefreshCw size={13} /></button>
        </div>
        <div className="sidebar-foot"><Shield size={14} /> {IS_PUBLIC_BRIDGE_MODE ? "Shared judge access" : "Local-first by design"} <span>v0.1</span></div>
      </div>
    </aside>
  );

  return (
    <div className="app-shell">
      {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
      {Sidebar}
      <main className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-btn mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={19} /></button>
            <div className="breadcrumbs"><span>Relatch</span><ChevronRight size={14} /><strong>{current.label}</strong></div>
          </div>
          <div className="topbar-right">
            <div className={`network-pill ${bridgeConnected ? "network-online" : ""}`}><span className={bridgeConnected ? "online-dot" : "offline-dot"} /> {bridgeSynced ? "Node synced" : bridgeConnected ? "Node syncing" : "Node offline"}</div>
            <div className="avatar">G</div>
          </div>
        </header>

        {page === "overview" && (
          <section className="page-content">
            <div className="welcome-row">
              <div><div className="eyebrow"><span className="eyebrow-line" /> CONTRACT INTELLIGENCE</div><h1>Recover what<br /><em>you can prove.</em></h1><p className="hero-copy">A careful workspace for reconstructing known contract terms, checking evidence, and carrying verified records.</p></div>
              <Suspense fallback={<div className="hero-ornament chain-scene" aria-hidden="true"><div className="chain-fallback"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit-core" /><div className="orbit-node node-a" /><div className="orbit-node node-b" /><div className="orbit-node node-c" /></div></div>}><ChainScene /></Suspense>
            </div>
            <div className="action-strip">
              <div className="action-icon"><RefreshCw size={18} /></div><div className="action-copy"><strong>Start with what you know</strong><span>Build a constrained parameter draft for a supported contract.</span></div>
              <button className="btn-primary" onClick={() => go("recover")}>Start recovery <ArrowRight size={15} /></button>
            </div>
            <div className="section-heading"><div><span className="section-kicker">YOUR WORKSPACE</span><h2>At a glance</h2></div><span className="subtle-label">Live records only</span></div>
            <div className="metric-grid">
              <Metric icon={Fingerprint} label="Draft candidates" value={candidate ? "01" : "00"} note={candidate ? "1 local draft" : "No records yet"} tone="amber" />
              <Metric icon={BadgeCheck} label="Verified openings" value="—" note="Protocol engine not connected" tone="blue" />
              <Metric icon={Database} label="Funded instances" value="—" note="Requires a synced node" tone="green" />
              <Metric icon={FileCheck2} label="Carried records" value={String(events.filter((event) => event.kind === "export").length).padStart(2, "0")} note="Exports from this session" tone="silver" />
            </div>
            <div className="overview-grid">
              <div className="panel workflow-panel">
                <div className="panel-head"><div><span className="section-kicker">THE RELATCH METHOD</span><h3>Three deliberate steps</h3></div><span className="mini-tag">NO SHORTCUTS</span></div>
                <WorkflowStep number="01" title="Recover" desc="Constrain known public parameters. Never guess unknown secrets." icon={RefreshCw} />
                <WorkflowStep number="02" title="Prove" desc="Verify against the official constructor, then inspect live state separately." icon={ShieldCheck} />
                <WorkflowStep number="03" title="Carry" desc="Export compatible openings and receipts only after format validation." icon={ArrowLeftRight} last />
              </div>
              <div className="panel status-panel">
                <div className="panel-head"><div><span className="section-kicker">SYSTEM STATUS</span><h3>Trust, not assumptions</h3></div><span className={`status-indicator ${bridgeConnected ? "is-online" : ""}`}><span /> {bridgeConnected ? "CONNECTED" : "OFFLINE"}</span></div>
                <StatusLine label="Browser workspace" value="Ready" good />
                <StatusLine label="Recovery model" value="Input draft only" />
                <StatusLine label="Protocol constructor" value={bridgeConnected ? "Official RPC available" : "Waiting for local node"} good={bridgeConnected} />
                <StatusLine label="Parano1d node" value={bridgeConnected ? `${bridgeHealth?.node?.synced ? "Synced" : "Not synced"} · height ${bridgeHealth?.node?.chainHeight}` : "Not connected"} good={bridgeSynced} />
                <StatusLine label="Official wallet import" value="Not validated" />
                <div className="status-note"><CircleAlert size={15} /> No chain or wallet claims are made until verified.</div>
              </div>
            </div>
            <div className="bottom-note"><LockKeyhole size={14} /> Relatch does not request seed phrases or private keys. A public contract opening is not spending authority.</div>
          </section>
        )}

        {page === "recover" && (
          <section className="page-content">
            <PageIntro kicker="RECOVERY WORKSPACE" title={<>Reconstruct with<br /><em>known constraints.</em></>} desc={IS_PUBLIC_BRIDGE_MODE ? "Enter the public parameters you already know and the target contract address. Relatch searches a bounded candidate set through the shared synchronized Parano1d node." : "Enter the public parameters you already know and the target contract address. Relatch searches a bounded candidate set through the official local constructor."} />
            <div className="two-column recover-layout">
              <div className="panel form-panel">
                <div className="panel-head"><div><span className="section-kicker">STEP 01 / PARAMETERS</span><h3>Contract details</h3></div><span className="mini-tag">{IS_PUBLIC_BRIDGE_MODE ? "SHARED NODE" : "LOCAL NODE"}</span></div>
                <label className="field-label">Contract template <span>SUPPORTED</span></label>
                <div className="template-card selected"><div className="template-icon"><LockKeyhole size={18} /></div><div><strong>Timelocked vault</strong><span>Owner · Unlock height · Maximum fee</span></div><Check size={17} className="selected-check" /></div>
                <div className="field-block"><label htmlFor="owner">Known public owner address</label><input id="owner" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="o1…" autoComplete="off" spellCheck={false} /><small>Public contract parameter only. Never enter a private key or seed phrase.</small></div>
                <div className="field-block"><label htmlFor="target">Target contract address <span>REQUIRED FOR NODE SEARCH</span></label><input id="target" value={targetAddress} onChange={(e) => setTargetAddress(e.target.value)} placeholder="o1… address derived from the original terms" autoComplete="off" spellCheck={false} /></div>
                <div className="field-row three">
                  <div className="field-block"><label htmlFor="unlock">Unlock height · from</label><input id="unlock" inputMode="numeric" type="text" value={unlockHeight} onChange={(e) => setUnlockHeight(e.target.value)} placeholder="e.g. 446900" /></div>
                  <div className="field-block"><label htmlFor="unlock-to">Unlock height · to</label><input id="unlock-to" inputMode="numeric" type="text" value={unlockHeightTo} onChange={(e) => setUnlockHeightTo(e.target.value)} placeholder={unlockHeight || "same as from"} /></div>
                  <div className="field-block"><label htmlFor="unlock-step">Height step</label><input id="unlock-step" inputMode="numeric" type="text" value={unlockHeightStep} onChange={(e) => setUnlockHeightStep(e.target.value)} /></div>
                </div>
                <div className="field-row three">
                  <div className="field-block"><label htmlFor="fee">Maximum fee · from (μNOID)</label><input id="fee" inputMode="numeric" type="text" value={maxFee} onChange={(e) => setMaxFee(e.target.value)} placeholder="e.g. 250" /></div>
                  <div className="field-block"><label htmlFor="fee-to">Maximum fee · to (μNOID)</label><input id="fee-to" inputMode="numeric" type="text" value={maxFeeTo} onChange={(e) => setMaxFeeTo(e.target.value)} placeholder={maxFee || "same as from"} /></div>
                  <div className="field-block"><label htmlFor="fee-step">Fee step</label><input id="fee-step" inputMode="numeric" type="text" value={maxFeeStep} onChange={(e) => setMaxFeeStep(e.target.value)} /></div>
                </div>
                {errors.length > 0 && <div className="error-box">{errors.map((error) => <div key={error}><CircleAlert size={14} />{error}</div>)}</div>}
                <div className="form-footer"><span><Shield size={14} /> No secrets · maximum 128 candidates</span><div className="form-actions"><button className="btn-secondary" onClick={prepareCandidate}>Local draft</button><button className="btn-primary" onClick={searchOnNode} disabled={bridgeBusy || !bridgeConnected}>{bridgeBusy ? "Searching…" : "Search with node"} <ArrowRight size={15} /></button></div></div>
              </div>
              <div className="panel guide-panel">
                <div className="guide-symbol"><Search size={21} /></div><span className="section-kicker">WHAT HAPPENS NEXT</span><h3>Bounded means<br />no blind guessing.</h3><p>Relatch uses only parameters you can support. When connected, {IS_PUBLIC_BRIDGE_MODE ? "the shared synchronized node" : "your local node"} runs the official constructor for each bounded parameter combination and compares the derived address.</p>
                <div className="guide-list"><div><span>01</span> Validate known public values</div><div><span>02</span> Prepare a traceable local draft</div><div><span>03</span> Connect the official protocol engine</div></div>
                <div className="warning-note"><CircleAlert size={15} /> The connected protocol node derives candidate opening bytes. Matching an address is separate from checking live funded instances.</div>
              </div>
            </div>
            <div className="panel form-panel">
              <div className="panel-head"><div><span className="section-kicker">ADDITIONAL TEMPLATE</span><h3>Refundable payment</h3></div><span className="mini-tag">BOUNDED SEARCH</span></div>
              <p className="result-note">Recover known public payer/payee terms by searching a bounded expiry-height and fee range. The official node constructor derives each candidate. This template closes through its claim/refund branches, so verify the actual current State separately.</p>
              <div className="field-row">
                <div className="field-block"><label>Payer public address</label><input value={paymentPayer} onChange={(e) => setPaymentPayer(e.target.value)} placeholder="o1…" spellCheck={false} /></div>
                <div className="field-block"><label>Payee public address</label><input value={paymentPayee} onChange={(e) => setPaymentPayee(e.target.value)} placeholder="o1…" spellCheck={false} /></div>
              </div>
              <div className="field-block"><label>Target contract address</label><input value={paymentTarget} onChange={(e) => setPaymentTarget(e.target.value)} placeholder="o1…" spellCheck={false} /></div>
              <div className="field-row three">
                <div className="field-block"><label>Expiry · from</label><input value={expiryFrom} onChange={(e) => setExpiryFrom(e.target.value)} inputMode="numeric" /></div>
                <div className="field-block"><label>Expiry · to</label><input value={expiryTo} onChange={(e) => setExpiryTo(e.target.value)} inputMode="numeric" placeholder={expiryFrom || "same as from"} /></div>
                <div className="field-block"><label>Expiry step</label><input value={expiryStep} onChange={(e) => setExpiryStep(e.target.value)} inputMode="numeric" /></div>
              </div>
              <div className="field-row three">
                <div className="field-block"><label>Maximum fee · from (μNOID)</label><input value={paymentFeeFrom} onChange={(e) => setPaymentFeeFrom(e.target.value)} inputMode="numeric" /></div>
                <div className="field-block"><label>Maximum fee · to</label><input value={paymentFeeTo} onChange={(e) => setPaymentFeeTo(e.target.value)} inputMode="numeric" placeholder={paymentFeeFrom || "same as from"} /></div>
                <div className="field-block"><label>Fee step</label><input value={paymentFeeStep} onChange={(e) => setPaymentFeeStep(e.target.value)} inputMode="numeric" /></div>
              </div>
              <div className="form-footer"><span><Shield size={14} /> No secrets · maximum 128 candidates</span><button className="btn-primary" onClick={searchRefundablePaymentOnNode} disabled={paymentSearchBusy || !bridgeConnected}>{paymentSearchBusy ? "Searching…" : "Search refundable payment"} <ArrowRight size={15} /></button></div>
              {paymentSearchError && <div className="error-box"><div><CircleAlert size={14} />{paymentSearchError}</div></div>}
              {paymentSearchResult && <div className="instance-results"><div className="instance-header"><strong>{paymentSearchResult.matches.length ? "Address match found" : "No match inside bounds"}</strong><span>{paymentSearchResult.checkedCandidates} candidates</span></div><p className="result-note">{paymentSearchResult.note}</p>{paymentSearchResult.matches.map((match, index) => <div className="match-row" key={match.address + index}><div><span>REFUNDABLE PAYMENT OPENING</span><strong>{match.address}</strong><code>Expiry {match.expiry_height} · Max fee {match.max_fee_micronoid} μNOID</code></div><button className="btn-secondary" onClick={() => { setOpeningHex(match.opening_hex); setInstanceResult(null); setInstanceError(""); go("proof"); }}>Inspect proof <ArrowRight size={14} /></button></div>)}</div>}
            </div>
            {searchResult && <div className="panel candidate-panel">
              <div className="candidate-top"><div><span className="section-kicker">OFFICIAL CONSTRUCTOR SEARCH</span><h3>{searchResult.matches.length ? "Address match found" : "No match inside these bounds"}</h3></div><span className={searchResult.matches.length ? "match-badge" : "draft-badge"}><span /> {searchResult.matches.length ? "MATCH · CHECK STATE" : "BOUNDED SEARCH"}</span></div>
              <div className="candidate-fields"><div><span>TARGET ADDRESS</span><strong>{targetAddress}</strong></div><div><span>CANDIDATES CHECKED</span><strong>{searchResult.checkedCandidates}</strong></div><div><span>ADDRESS MATCHES</span><strong>{searchResult.matches.length}</strong></div></div>
              <p className="result-note">{searchResult.note}</p>
              {searchResult.matches.map((match, index) => <div className="match-row" key={match.address + index}><div><span>DERIVED OPENING</span><strong>{match.address}</strong><code>{match.opening_hex.slice(0, 44)}…</code></div><button className="btn-secondary" onClick={() => { setOpeningHex(match.opening_hex); go("proof"); }}>Inspect proof <ArrowRight size={14} /></button></div>)}
              {searchResult.matches.length > 0 && <div className="candidate-bottom"><p>Address equality is the official constructor match. It does not establish that any instance is currently funded.</p><button className="btn-primary" onClick={inspectInstances} disabled={bridgeBusy || !bridgeSynced}>{bridgeBusy ? "Querying…" : bridgeSynced ? "Find funded instances" : "Node must sync first"} <ArrowRight size={14} /></button></div>}
              {instanceError && <div className="error-box"><div><CircleAlert size={14} />{instanceError}</div></div>}
              {instanceResult && <div className="instance-results"><div className="instance-header"><strong>Live State snapshot</strong><span>Height {String(instanceResult.height)}</span></div>{instanceResult.slots.length === 0 ? <p className="result-note">No instances returned for this opening at the observed tip.</p> : instanceResult.slots.map((slot) => <div className={`instance-row ${slot.empty ? "instance-empty" : ""}`} key={slot.slot_index}>
                <span>Slot {slot.slot_index}</span>
                <strong>{slot.empty ? "Empty" : `${String(slot.value)} μNOID`}</strong>
                <code>Creation ID: {String(slot.creation_id)}</code>
                <small>Owner: {slot.owner}</small>
              </div>)}<small>Tip hash: {instanceResult.tip_hash}</small>{instanceResult.next_slot !== null && <button className="btn-secondary load-more" onClick={loadMoreInstances} disabled={bridgeBusy || !bridgeSynced}>{bridgeBusy ? "Loading…" : `Load next State page from slot ${instanceResult.next_slot}`}</button>}</div>}
            </div>}
            {candidate && <div className="panel candidate-panel">
              <div className="candidate-top"><div><span className="section-kicker">LOCAL RESULT</span><h3>Parameter draft prepared</h3></div><span className="draft-badge"><span /> DRAFT · UNVERIFIED</span></div>
              <div className="candidate-fields"><div><span>OWNER</span><strong>{candidate.input.owner}</strong></div><div><span>UNLOCK HEIGHT</span><strong>{formatDecimal(candidate.input.unlockHeight)}</strong></div><div><span>MAXIMUM FEE</span><strong>{formatDecimal(candidate.input.maxFee)}</strong></div></div>
              <div className="fingerprint-row"><div><span>LOCAL INPUT FINGERPRINT <i>Not a contract commitment</i></span><code>{candidateFingerprint}</code></div><button className="btn-secondary" onClick={copyFingerprint}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}</button></div>
              <div className="candidate-bottom"><p>{candidate.notice}</p><button className="btn-secondary" onClick={exportCandidate}><ArrowDownToLine size={14} /> Export draft</button></div>
            </div>}
            {notice && <div className="inline-notice"><CircleAlert size={15} />{notice}</div>}
            <TemplateRecoveryPanel connected={bridgeConnected} onFound={(hex) => { setOpeningHex(hex); setHexResult("idle"); setOpeningVerification(null); setOpeningVerificationError(""); setSearchResult(null); setInstanceResult(null); setInstanceError(""); setPage("proof"); }} />
          </section>
        )}

        {page === "proof" && (
          <section className="page-content">
            <PageIntro kicker="VERIFICATION WORKSPACE" title={<>Evidence before<br /><em>confidence.</em></>} desc="A valid byte string, a matching commitment, a funded contract instance, and a verified receipt are different things." />
            <div className="panel receipt-verify-panel">
              <div className="panel-head"><div><span className="section-kicker">{IS_PUBLIC_BRIDGE_MODE ? "LOCAL-ONLY CAPABILITY" : "LOCAL WALLET RESTORE"}</span><h3>Restore retained contract terms</h3></div><span className="mini-tag">READ ONLY</span></div>
              <p className="result-note">{IS_PUBLIC_BRIDGE_MODE ? "This operation reads records from a specific user's private node wallet and is intentionally unavailable through the shared judge service. Other public verification and live State tools remain available." : "Restore an opening previously retained by this local Parano1d wallet. A contract address alone cannot reveal an arbitrary unknown opening."}</p>
              <label className="field-block"><span>Public contract address</span><input value={restoreAddress} onChange={(e) => { setRestoreAddress(e.target.value); setRestoreError(""); }} placeholder="o1…" spellCheck={false} /></label>
              <div className="form-footer"><span>Local wallet records only · no secrets</span><button className="btn-primary" onClick={restoreFromLocalWallet} disabled={restoreBusy || !bridgeConnected || IS_PUBLIC_BRIDGE_MODE}>{IS_PUBLIC_BRIDGE_MODE ? "Available in local mode" : restoreBusy ? "Restoring…" : "Restore opening"} <ArrowRight size={15} /></button></div>
              {restoreError && <div className={restoreError.startsWith("Opening restored") ? "validation-result valid" : "error-box"}>{restoreError}</div>}
            </div>
            <div className="panel receipt-verify-panel">
              <div className="panel-head"><div><span className="section-kicker">LIVE CONTRACT STATE</span><h3>Find funded instances</h3></div><span className="mini-tag">SYNCED NODE</span></div>
              <p className="result-note">Query the current canonical State for this exact opening. Each funded instance is a separate slot. A valid opening alone does not mean funds exist.</p>
              <div className="form-footer"><span>{openingHex.trim().length === 1398 ? "699-byte opening supplied" : "Verify or paste a complete opening below"}</span><button className="btn-primary" onClick={inspectOpeningInstances} disabled={bridgeBusy || !bridgeSynced || !openingVerification?.valid || openingVerification.openingHex.toLowerCase() !== openingHex.trim().replace(/^0x/i, "").toLowerCase()}>{bridgeBusy ? "Querying…" : openingVerification?.valid ? "Query live instances" : "Verify opening first"} <ArrowRight size={14} /></button></div>
              {instanceError && <div className="error-box"><div><CircleAlert size={14} />{instanceError}</div></div>}
              {instanceResult && <div className="instance-results"><div className="instance-header"><strong>Live State snapshot</strong><span>Height {String(instanceResult.height)}</span></div>{instanceResult.slots.length === 0 ? <p className="result-note">No instances returned for this opening at the observed tip.</p> : instanceResult.slots.map((slot) => <div className="instance-row" key={slot.slot_index}><span>Slot {slot.slot_index}</span><strong>{slot.empty ? "Empty" : `${String(slot.value)} μNOID`}</strong><code>Creation ID: {String(slot.creation_id)}</code><small>Owner: {slot.owner}</small></div>)}<small>Tip hash: {instanceResult.tip_hash}</small>{instanceResult.next_slot !== null && <button className="btn-secondary load-more" onClick={loadMoreInstances} disabled={bridgeBusy || !bridgeSynced}>{bridgeBusy ? "Loading…" : `Load next State page from slot ${instanceResult.next_slot}`}</button>}</div>}
            </div>
            <div className="proof-grid">
              <div className="panel proof-input-panel">
                <div className="panel-head"><div><span className="section-kicker">LOCAL FORMAT CHECK</span><h3>Inspect opening bytes</h3></div><span className="mini-tag">SYNTAX ONLY</span></div>
                <label className="field-block"><span>Public opening hex</span><textarea value={openingHex} onChange={(e) => { setOpeningHex(e.target.value); setHexResult("idle"); setOpeningVerification(null); setOpeningVerificationError(""); setSearchResult(null); setInstanceResult(null); setInstanceError(""); }} placeholder="Paste hexadecimal opening bytes..." spellCheck={false} rows={7} /></label>
                <div className="form-footer"><span>No private keys accepted</span><div className="form-actions"><button className="btn-secondary" onClick={validateHex}>Check syntax</button><button className="btn-primary" onClick={validateOpeningOnNode} disabled={openingVerificationBusy || !bridgeConnected}>{openingVerificationBusy ? "Verifying…" : "Verify with node"} <ArrowRight size={15} /></button></div></div>
                {hexResult !== "idle" && <div className={`validation-result ${hexResult}`}>{hexResult === "valid" ? <Check size={16} /> : <CircleAlert size={16} />}{hexResult === "valid" ? "Hex syntax is valid. Use node verification for ABI validation." : "Opening hex is not valid."}</div>}
                {openingVerificationError && <div className="error-box"><div><CircleAlert size={14} />{openingVerificationError}</div></div>}
                {openingVerification && <div className="validation-result valid"><Check size={16} /><span>Accepted by Parano1d ABI. Address: <strong>{openingVerification.address}</strong> · ABI {openingVerification.abiVersion ?? "unknown"}</span></div>}
              </div>
              <div className="panel proof-status-panel">
                <div className="panel-head"><div><span className="section-kicker">VERIFICATION PIPELINE</span><h3>Proof stages</h3></div></div>
                <ProofStage icon={Check} title="Hex syntax" desc="Local character and byte-pair check" state={hexResult === "valid" ? "complete" : "waiting"} />
                <ProofStage icon={Fingerprint} title="Opening ABI validation" desc={openingVerification ? `Accepted · ${openingVerification.address}` : "Requires official Parano1d node constructor"} state={openingVerification?.valid ? "complete" : openingVerificationError ? "blocked" : "waiting"} />
                <ProofStage icon={Network} title="Live instance lookup" desc={instanceResult ? `State snapshot at height ${String(instanceResult.height)}` : bridgeSynced ? "Run a bounded recovery search first" : "Requires a synced node"} state={instanceResult ? "complete" : bridgeSynced ? "waiting" : "blocked"} />
                <ProofStage icon={FileCheck2} title="Receipt verification" desc={receiptResult ? `Receipt ${receiptResult.valid ? "valid" : "invalid"}` : "Verify a contract receipt below"} state={receiptResult?.valid ? "complete" : receiptResult ? "blocked" : "waiting"} last />
                <div className="warning-note"><LockKeyhole size={15} /> Syntax validation is not cryptographic proof and does not establish funding or spendability.</div>
              </div>
            </div>
            <div className="panel receipt-verify-panel">
              <div className="panel-head"><div><span className="section-kicker">CONTRACT RECEIPT</span><h3>Verify historical evidence</h3></div><span className="mini-tag">READ ONLY</span></div>
              <p className="result-note">Paste the raw Parano1d contract receipt hex. The official node verifies its proof and returns the recorded call details. A receipt does not establish that the output remains unspent.</p>
              <label className="field-block"><span>Contract receipt hex</span><textarea value={receiptHex} onChange={(e) => { setReceiptHex(e.target.value); setReceiptResult(null); setReceiptError(""); }} placeholder="Paste the contract receipt hexadecimal..." spellCheck={false} rows={5} /></label>
              <div className="form-footer"><span>Contract receipts only · not ordinary payment receipts</span><button className="btn-primary" onClick={verifyReceiptOnNode} disabled={receiptBusy || !bridgeSynced}>{receiptBusy ? "Verifying…" : "Verify receipt"} <ArrowRight size={15} /></button></div>
              {receiptError && <div className="error-box"><div><CircleAlert size={14} />{receiptError}</div></div>}
              {receiptResult && <div className={`validation-result ${receiptResult.valid ? "valid" : "invalid"}`}>{receiptResult.valid ? <Check size={16} /> : <CircleAlert size={16} />}<span>{receiptResult.valid ? "The node accepted this contract receipt." : "The node did not validate this contract receipt."}{receiptResult.valid && receiptResult.txid ? <><br />Transaction: <code>{receiptResult.txid}</code><br />Height: {String(receiptResult.height)} · Authority: {receiptResult.authority} · Terminal: {String(receiptResult.terminal)}</> : null}</span></div>}
            </div>
            <div className="panel receipt-verify-panel">
              <div className="panel-head"><div><span className="section-kicker">ORDINARY PAYMENT RECEIPT</span><h3>Verify a funding payment</h3></div><span className="mini-tag">READ ONLY</span></div>
              <p className="result-note">This is separate from contract-call receipts. Relatch requires a valid Merkle proof, canonical chain inclusion, confirmation, and an authenticated output that exactly matches the expected contract address and amount.</p>
              <div className="field-row">
                <label className="field-block"><span>Expected contract address</span><input value={expectedDepositAddress} onChange={(e) => { setExpectedDepositAddress(e.target.value); setPaymentReceiptResult(null); }} placeholder="o1…" spellCheck={false} /></label>
                <label className="field-block"><span>Expected deposit amount (μNOID)</span><input value={expectedDepositAmount} onChange={(e) => { setExpectedDepositAmount(e.target.value); setPaymentReceiptResult(null); }} placeholder="Exact integer amount" inputMode="numeric" /></label>
              </div>
              <label className="field-block"><span>Ordinary payment receipt hex</span><textarea value={paymentReceiptHex} onChange={(e) => { setPaymentReceiptHex(e.target.value); setPaymentReceiptResult(null); setPaymentReceiptError(""); }} placeholder="Paste ordinary payment receipt hexadecimal…" spellCheck={false} rows={4} /></label>
              <div className="form-footer"><span>Ordinary payments only · 128 KiB decoded cap</span><button className="btn-primary" onClick={verifyPaymentReceiptOnNode} disabled={paymentReceiptBusy || !bridgeSynced}>{paymentReceiptBusy ? "Verifying…" : "Verify payment receipt"} <ArrowRight size={15} /></button></div>
              {paymentReceiptError && <div className="error-box"><div><CircleAlert size={14} />{paymentReceiptError}</div></div>}
              {paymentReceiptResult && <div className={paymentReceiptResult.valid ? "validation-result valid" : "validation-result invalid"}>{paymentReceiptResult.valid ? <Check size={16} /> : <CircleAlert size={16} />}<span>{paymentReceiptResult.note}{paymentReceiptResult.expectedDeposit && <><br />Expected output match: {paymentReceiptResult.expectedDeposit.matched ? "YES" : "NO"}</>}{paymentReceiptResult.authenticated_summary && <><br />Transaction: <code>{String(paymentReceiptResult.authenticated_summary.txid ?? "")}</code>{Array.isArray(paymentReceiptResult.authenticated_summary.outputs) && paymentReceiptResult.authenticated_summary.outputs.map((output: any, index: number) => <span key={index}><br />Output {String(output.slot_index)} · {String(output.amount_micronoid)} μNOID · {String(output.owner)}</span>)}</>}</span></div>}
            </div>
          </section>
        )}

        {page === "carry" && (
          <section className="page-content">
            <PageIntro kicker="PORTABILITY WORKSPACE" title={<>Carry only what<br /><em>holds up.</em></>} desc="Export the official Parano1d shared contract format, or preview and add received public terms to your local node." />
            <div className="carry-grid">
              <div className="panel carry-card">
                <div className="carry-icon amber"><ArrowDownToLine size={21} /></div>
                <span className="section-kicker">PARANO1D SHARED FILE</span>
                <h3>Export contract terms</h3>
                <p>Writes the F7 Open file JSON structure with public opening terms. A verified contract-call receipt is attached only when it matches these exact terms.</p>
                <div className="field-block"><label htmlFor="contract-name">Local display name</label><input id="contract-name" value={sharedContractName} onChange={(e) => setSharedContractName(e.target.value)} maxLength={64} placeholder="Recovered contract" /></div>
                <div className="carry-meta"><span>Official format</span><strong>parano1d-contract · v1</strong></div>
                <div className="carry-meta"><span>Opening verification</span><strong className={openingVerification?.valid ? "good-value" : "muted-value"}>{openingVerification?.valid ? "Accepted by node" : "Required first"}</strong></div>
                <button className="btn-primary full" disabled={!openingVerification?.valid} onClick={exportSharedContract}><ArrowDownToLine size={15} /> Export shared contract JSON</button>
                {!openingVerification?.valid && <small className="disabled-hint">Verify the 699-byte opening in Proof first.</small>}
              </div>
              <div className="panel carry-card">
                <div className="carry-icon blue"><Upload size={21} /></div>
                <span className="section-kicker">RECEIVE A CONTRACT</span>
                <h3>Preview shared file</h3>
                <p>{IS_PUBLIC_BRIDGE_MODE ? "Select a Parano1d v1 JSON file. The shared judge service can verify its opening and attached receipt, but adding it to a wallet requires that wallet's local node." : "Select a Parano1d v1 JSON file. Relatch validates its opening with the local node before offering to add it to the watched contract library."}</p>
                <label className="file-picker-btn"><Upload size={15} /> Choose contract JSON<input type="file" accept=".json,application/json" onChange={selectSharedContractFile} /></label>
                {sharedFileName && <div className="selected-file"><FileCheck2 size={14} />{sharedFileName}</div>}
                <div className="carry-meta"><span>{IS_PUBLIC_BRIDGE_MODE ? "Shared node" : "Local node"}</span><strong className={bridgeConnected ? "good-value" : "muted-value"}>{bridgeConnected ? "Connected" : "Not connected"}</strong></div>
                <button className="btn-secondary full" disabled={!sharedFile || sharedBusy || !bridgeConnected} onClick={previewSharedContract}>{sharedBusy ? "Checking…" : "Preview shared contract"} <ArrowRight size={15} /></button>
                {sharedPreview && <div className="shared-preview"><span>PREVIEW ACCEPTED</span><strong>{sharedPreview.name || "Unnamed contract"}</strong><code>{sharedPreview.address}</code><small>ABI {sharedPreview.abiVersion ?? "unknown"} · {sharedPreview.hasCallReceipt ? "Verified call receipt included" : "Public terms only"}</small></div>}
                {sharedPreview && (IS_PUBLIC_BRIDGE_MODE ? <div className="warning-note">Preview is complete. Local wallet import is available when you run Relatch with your own Parano1d node.</div> : <button className="btn-primary full" disabled={sharedBusy || Boolean(sharedImportResult)} onClick={importSharedContract}>{sharedBusy ? "Importing…" : sharedImportResult ? "Added to local node" : "Add to local contract library"} <ArrowRight size={15} /></button>)}
                {sharedImportResult && <div className="validation-result valid"><Check size={15} /> Public terms saved to the local node. No spending authority was created.</div>}
                {sharedError && <div className="error-box"><div><CircleAlert size={14} />{sharedError}</div></div>}
              </div>
              <div className="panel carry-card">
                <div className="carry-icon silver"><FileCheck2 size={21} /></div>
                <span className="section-kicker">RELATCH WORKING RECORD</span>
                <h3>Candidate draft</h3>
                <p>Export your search constraints and local input fingerprint for your own records. This is not an official wallet file and does not contain opening bytes.</p>
                <div className="carry-meta"><span>Internal format</span><strong>relatch.candidate.v1</strong></div>
                <button className="btn-secondary full" disabled={!candidate} onClick={exportCandidate}><ArrowDownToLine size={15} /> Export candidate draft</button>
                {!candidate && <small className="disabled-hint">Prepare a local draft in Recover first.</small>}
              </div>
            </div>
            <div className="bottom-note"><Shield size={14} /> Files contain public contract terms and optional verified call evidence only. Never seed phrases, private keys, or node credentials.</div>
          </section>
        )}

        {page === "activity" && (
          <section className="page-content">
            <PageIntro kicker="AUDIT TRAIL" title={<>Every action has<br /><em>a record.</em></>} desc="Events from this browser session appear here. This is not a chain explorer or an on-chain activity feed." />
            <div className="panel activity-panel">
              <div className="panel-head"><div><span className="section-kicker">SESSION HISTORY</span><h3>Recent activity</h3></div><span className="mini-tag">{events.length} EVENTS</span></div>
              {events.length === 0 ? <EmptyState icon={Activity} title="No activity yet" text="Prepare a candidate draft or run a local syntax check to create the first session event." action={() => go("recover")} actionLabel="Start recovery" /> :
                <div className="event-list">{events.map((event, index) => <div className="event-row" key={`${event.time}-${index}`}><div className={`event-icon ${event.kind}`}>{event.kind === "draft" ? <RefreshCw size={16} /> : event.kind === "export" ? <ArrowDownToLine size={16} /> : <FileCheck2 size={16} />}</div><div className="event-copy"><strong>{event.title}</strong><span>{event.detail}</span></div><time>{dateLabel(event.time)}</time></div>)}</div>}
            </div>
            <NodeRecordsPanel synced={bridgeSynced} initialOpeningHex={openingHex} />
          </section>
        )}

        {page === "settings" && (
          <section className="page-content">
            <PageIntro kicker="PREFERENCES & CONNECTIONS" title={<>Your environment,<br /><em>your control.</em></>} desc={IS_PUBLIC_BRIDGE_MODE ? "This browser is connected to the shared judge API. The Parano1d RPC remains private behind a restricted gateway; wallet-specific operations stay local to each user." : "Configure the integration boundary. Node access stays on a private bridge and is not exposed to the browser."} />
            <ConnectionManager onConnected={(health) => setBridgeHealth(health)} />
            <div className="settings-grid">
              <div className="panel settings-panel">
                <div className="panel-head"><div><span className="section-kicker">NETWORK</span><h3>Parano1d node</h3></div><span className={`offline-tag ${bridgeSynced ? "is-synced" : ""}`}><span /> {bridgeSynced ? "SYNCED" : bridgeConnected ? "SYNCING" : "DISCONNECTED"}</span></div>
                <div className="setting-callout"><div className="setting-icon"><Network size={20} /></div><div><strong>{bridgeSynced ? "Parano1d node synced" : bridgeConnected ? "Node connected, sync incomplete" : "No node connected"}</strong><p>{bridgeSynced ? "Current State queries and contract receipt verification are available." : bridgeConnected ? "Constructor-based recovery is available; current State and receipt verification remain locked until sync completes." : IS_PUBLIC_BRIDGE_MODE ? "The shared API gateway is offline. The node host must be online and synchronized." : "Start the local bridge beside your Parano1d node to enable RPC-backed workflows."}</p></div></div>
                <div className="settings-row"><span>{IS_PUBLIC_BRIDGE_MODE ? "Shared API" : "Private bridge"}</span><strong>{bridgeConnected ? "Connected" : "Not connected"}</strong></div>
                <div className="settings-row"><span>Contract protocol</span><strong>{bridgeHealth?.node?.abiVersion ? `ABI ${bridgeHealth.node.abiVersion}` : "Not detected"}</strong></div>
                <div className="settings-row"><span>Network profile</span><strong>{bridgeConnected ? bridgeHealth?.node?.testnet ? "Testnet" : "Mainnet" : "Unknown"}</strong></div>
                <div className="settings-row"><span>Sync status</span><strong>{bridgeConnected ? `${bridgeHealth?.node?.syncStage ?? "unknown"} · ${bridgeSynced ? "synced" : "not synced"}` : "Unknown"}</strong></div>
                <div className="settings-row"><span>Observed height</span><strong>{bridgeHealth?.node?.chainHeight ?? "—"}</strong></div>
                <div className="security-callout"><LockKeyhole size={16} /><span>Never expose node owner RPC directly to the public internet. Do not add secrets to VITE_ environment variables.</span></div>
              </div>
              <div className="panel settings-panel">
                <div className="panel-head"><div><span className="section-kicker">PRIVACY</span><h3>Local session</h3></div><span className="safe-tag"><ShieldCheck size={12} /> SAFE DEFAULTS</span></div>
                <SettingsLine title="Private key collection" value="Never" />
                <SettingsLine title="Seed phrase collection" value="Never" />
                <SettingsLine title="Candidate persistence" value="Session memory" />
                <SettingsLine title="Node credentials in browser" value="Not permitted" />
                <div className="security-callout"><Shield size={16} /><span>Closing or refreshing this tab clears the current in-memory candidate and activity list.</span></div>
              </div>
            </div>
          </section>
        )}
        <footer className="main-footer"><span>RELATCH © 2027</span><span>RECOVER <i>·</i> PROVE <i>·</i> CARRY</span><a href="https://github.com/GODGRACE07/Relatch" target="_blank" rel="noreferrer">SOURCE <Github size={13} /></a></footer>
      </main>
    </div>
  );
}

function formatDecimal(value: string): string { try { return BigInt(value).toLocaleString(); } catch { return value; } }
function Metric({ icon: Icon, label, value, note, tone }: { icon: typeof LayoutDashboard; label: string; value: string; note: string; tone: string }) {
  return <div className="metric-card"><div className={`metric-icon ${tone}`}><Icon size={17} /></div><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong><span className="metric-note">{note}</span></div>;
}
function WorkflowStep({ number, title, desc, icon: Icon, last = false }: { number: string; title: string; desc: string; icon: typeof RefreshCw; last?: boolean }) {
  return <div className={`workflow-step ${last ? "last" : ""}`}><span className="workflow-number">{number}</span><div className="workflow-icon"><Icon size={17} /></div><div><strong>{title}</strong><p>{desc}</p></div><ChevronRight size={16} className="workflow-arrow" /></div>;
}
function StatusLine({ label, value, good = false }: { label: string; value: string; good?: boolean }) {
  return <div className="status-line"><span>{label}</span><strong className={good ? "good-text" : ""}>{good && <Check size={13} />}{value}</strong></div>;
}
function PageIntro({ kicker, title, desc }: { kicker: string; title: ReactNode; desc: string }) {
  return <div className="page-intro"><div className="eyebrow"><span className="eyebrow-line" /> {kicker}</div><h1>{title}</h1><p>{desc}</p></div>;
}
function ProofStage({ icon: Icon, title, desc, state, last = false }: { icon: typeof Check; title: string; desc: string; state: "complete" | "waiting" | "blocked"; last?: boolean }) {
  return <div className={`proof-stage ${last ? "last" : ""}`}><div className={`proof-stage-icon ${state}`}>{state === "complete" ? <Check size={15} /> : <Icon size={15} />}</div><div><strong>{title}</strong><span>{desc}</span></div><span className={`stage-state ${state}`}>{state === "complete" ? "CHECKED" : state === "blocked" ? "BLOCKED" : "WAITING"}</span></div>;
}
function SettingsLine({ title, value }: { title: string; value: string }) {
  return <div className="settings-row"><span>{title}</span><strong>{value}</strong></div>;
}
function EmptyState({ icon: Icon, title, text, action, actionLabel }: { icon: typeof Activity; title: string; text: string; action: () => void; actionLabel: string }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={22} /></div><strong>{title}</strong><p>{text}</p><button className="btn-secondary" onClick={action}>{actionLabel} <ArrowRight size={14} /></button></div>;
}

export default App;
