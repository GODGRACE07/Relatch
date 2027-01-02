import { useMemo, useState } from "react";
import { ArrowRight, Check, CircleAlert, Search } from "lucide-react";
import { searchTemplateCandidates, type TemplateRecoveryResult, IS_PUBLIC_BRIDGE_MODE } from "../lib/bridge";

type TemplateKind = "timelocked_vault" | "refundable_payment" | "allowance_wallet" | "period_budget_wallet" | "recurring_payment" | "tranche_vesting";
type Field = { key: string; label: string; address?: boolean; optional?: boolean };
const schemas: Record<TemplateKind, { label: string; fields: Field[] }> = {
  timelocked_vault: { label: "Timelocked vault", fields: [{ key: "owner", label: "Owner", address: true }, { key: "unlock_height", label: "Unlock height" }, { key: "max_fee_micronoid", label: "Maximum fee (μNOID)" }] },
  refundable_payment: { label: "Refundable payment", fields: [{ key: "payer", label: "Payer", address: true }, { key: "payee", label: "Payee", address: true }, { key: "expiry_height", label: "Expiry height" }, { key: "max_fee_micronoid", label: "Maximum fee (μNOID)" }] },
  allowance_wallet: { label: "Allowance wallet", fields: [{ key: "spending_key", label: "Spending authority", address: true }, { key: "recovery_key", label: "Recovery authority", address: true }, { key: "payout_recipient", label: "Fixed payout recipient (optional)", address: true, optional: true }, { key: "recover_at", label: "Recovery height" }, { key: "max_fee_micronoid", label: "Maximum fee (μNOID)" }, { key: "max_payout_micronoid", label: "Maximum payout (μNOID)" }, { key: "min_retained_micronoid", label: "Minimum retained (μNOID)" }] },
  period_budget_wallet: { label: "Period budget", fields: [{ key: "spending_key", label: "Spending authority", address: true }, { key: "recovery_key", label: "Recovery authority", address: true }, { key: "payout_recipient", label: "Fixed payout recipient (optional)", address: true, optional: true }, { key: "recover_at", label: "Recovery height" }, { key: "max_fee_micronoid", label: "Maximum fee (μNOID)" }, { key: "max_payout_micronoid", label: "Maximum payout (μNOID)" }, { key: "min_retained_micronoid", label: "Minimum retained (μNOID)" }, { key: "start_height", label: "Budget start height" }, { key: "period_blocks", label: "Period length (blocks)" }, { key: "budget_micronoid", label: "Budget (μNOID)" }] },
  recurring_payment: { label: "Recurring payment", fields: [{ key: "payer", label: "Payer", address: true }, { key: "payee", label: "Payee", address: true }, { key: "first_due_height", label: "First due height" }, { key: "period_blocks", label: "Period length (blocks)" }, { key: "payment_micronoid", label: "Payment amount (μNOID)" }, { key: "recover_at", label: "Recovery height" }, { key: "max_fee_micronoid", label: "Maximum fee (μNOID)" }] },
  tranche_vesting: { label: "Gradual unlock", fields: [{ key: "beneficiary", label: "Beneficiary", address: true }, { key: "first_unlock_height", label: "First unlock height" }, { key: "period_blocks", label: "Period length (blocks)" }, { key: "tranche_micronoid", label: "Tranche amount (μNOID)" }, { key: "mature_at", label: "Maturity height" }, { key: "max_fee_micronoid", label: "Maximum fee (μNOID)" }] },
};
const kinds = Object.keys(schemas) as TemplateKind[];
const u64 = /^(0|[1-9][0-9]*)$/;
const addressPattern = /^o1[0-9a-z]{20,100}$/;

export default function TemplateRecoveryPanel({ connected, onFound }: { connected: boolean; onFound: (openingHex: string, address: string) => void }) {
  const [kind, setKind] = useState<TemplateKind>("allowance_wallet");
  const [targetAddress, setTargetAddress] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [ranges, setRanges] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<TemplateRecoveryResult | null>(null);
  const fields = schemas[kind].fields;
  const rangeCount = useMemo(() => Object.values(ranges).filter(Boolean).length, [ranges]);
  const setValue = (key: string, value: string) => setValues(old => ({ ...old, [key]: value }));
  const changeKind = (next: TemplateKind) => { setKind(next); setValues({}); setRanges({}); setResult(null); setError(""); };
  const run = async () => {
    setError(""); setResult(null);
    if (!addressPattern.test(targetAddress.trim())) { setError("Enter the target contract address."); return; }
    const definition: Record<string, string | null> = { kind };
    const candidateRanges: Record<string, { from: string; to: string; step: string }> = {};
    for (const field of fields) {
      const value = (values[field.key] ?? "").trim();
      if (field.optional && !value) { definition[field.key] = null; continue; }
      if (!value && !ranges[field.key]) { setError(`Enter ${field.label.toLowerCase()}.`); return; }
      if (field.address) {
        if (!addressPattern.test(value)) { setError(`${field.label} must be a public Parano1d o1 address.`); return; }
        definition[field.key] = value;
      } else if (ranges[field.key]) {
        const to = (values[`${field.key}__to`] ?? value).trim();
        const step = (values[`${field.key}__step`] ?? "1").trim();
        if (!u64.test(value) || !u64.test(to) || !u64.test(step) || BigInt(step) === 0n || BigInt(to) < BigInt(value)) {
          setError(`${field.label} range must use valid ascending u64 values and a positive step.`); return;
        }
        candidateRanges[field.key] = { from: value, to, step };
      } else {
        if (!u64.test(value)) { setError(`${field.label} must be a canonical u64 integer.`); return; }
        definition[field.key] = value;
      }
    }
    setBusy(true);
    try {
      const response = await searchTemplateCandidates({ definition, ranges: candidateRanges, targetAddress: targetAddress.trim(), limit: 128 });
      setResult(response);

    } catch (e) {
      setError(e instanceof Error ? e.message : IS_PUBLIC_BRIDGE_MODE ? "The shared Parano1d service search failed." : "The local node search failed.");
    } finally { setBusy(false); }
  };
  return <div className="panel receipt-verify-panel template-recovery-panel">
    <div className="panel-head"><div><span className="section-kicker">ALL OFFICIAL TEMPLATES</span><h3>Recover any supported contract</h3></div><span className="mini-tag">MAX 128 CANDIDATES</span></div>
    <p className="result-note">Enter the public terms you know. Mark only uncertain numeric fields as ranges. Relatch reconstructs candidates through {IS_PUBLIC_BRIDGE_MODE ? "the shared synchronized Parano1d node" : "the official local Parano1d constructor"} and accepts only an exact address match.</p>
    <label className="field-block"><span>Contract template</span><select value={kind} onChange={e => changeKind(e.target.value as TemplateKind)}>{kinds.map(value => <option key={value} value={value}>{schemas[value].label}</option>)}</select></label>
    <label className="field-block"><span>Target contract address</span><input value={targetAddress} onChange={e => setTargetAddress(e.target.value)} placeholder="o1…" spellCheck={false} /></label>
    <div className="field-row template-field-grid">
      {fields.map(field => <div className="field-block" key={field.key}>
        <label>{field.label}</label>
        <input value={values[field.key] ?? ""} onChange={e => setValue(field.key, e.target.value)} placeholder={field.optional ? "Leave blank for null" : field.address ? "o1…" : "Exact u64 value"} spellCheck={false} inputMode={field.address ? "text" : "numeric"} />
        {!field.address && <label className="template-range-toggle"><input type="checkbox" checked={Boolean(ranges[field.key])} onChange={e => setRanges(old => ({ ...old, [field.key]: e.target.checked }))} /> Search a bounded range</label>}
        {ranges[field.key] && <div className="template-range-fields">
          <input aria-label={`${field.label} range end`} value={values[`${field.key}__to`] ?? ""} onChange={e => setValue(`${field.key}__to`, e.target.value)} placeholder="To (inclusive)" inputMode="numeric" />
          <input aria-label={`${field.label} range step`} value={values[`${field.key}__step`] ?? "1"} onChange={e => setValue(`${field.key}__step`, e.target.value)} placeholder="Step" inputMode="numeric" />
        </div>}
      </div>)}
    </div>
    <div className="form-footer"><span>{rangeCount} numeric range(s) · no private keys</span><button className="btn-primary" onClick={run} disabled={!connected || busy}><Search size={15} /> {busy ? "Searching…" : "Search official constructor"} <ArrowRight size={15} /></button></div>
    {!connected && <div className="warning-note">{IS_PUBLIC_BRIDGE_MODE ? "The shared judge API is unavailable. The node host must be online and synchronized." : "Connect the local Parano1d bridge before running recovery."}</div>}
    {error && <div className="error-box"><div><CircleAlert size={14} />{error}</div></div>}
    {result && <div className={result.matches.length ? "validation-result valid" : "validation-result invalid"}>{result.matches.length ? <Check size={15} /> : <CircleAlert size={15} />}<span>{result.note}<br />{result.checkedCandidates} candidate(s) checked.</span></div>}
    {result?.matches[0] && <div className="match-row"><div><span>EXACT OFFICIAL CONSTRUCTOR MATCH</span><strong>{result.matches[0].address}</strong><code>{result.matches[0].opening_hex.slice(0, 44)}…</code></div><button className="btn-primary" onClick={() => onFound(result.matches[0].opening_hex, result.matches[0].address)}>Inspect opening <ArrowRight size={14} /></button></div>}
  </div>;
}
