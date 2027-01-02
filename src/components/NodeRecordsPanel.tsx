import { useState } from "react";
import { Activity, Database, RefreshCw, ChevronRight, CircleAlert } from "lucide-react";
import { fetchKnownObjectStates, fetchObjectActivity, fetchObjectStatus, IS_PUBLIC_BRIDGE_MODE } from "../lib/bridge";

type Payload = Record<string, unknown>;
function pretty(value: unknown): string {
  return JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() : item, 2) ?? "No records returned.";
}
export default function NodeRecordsPanel({ synced, initialOpeningHex = "" }: { synced: boolean; initialOpeningHex?: string }) {
  const [openingHex, setOpeningHex] = useState(initialOpeningHex);
  const [states, setStates] = useState<Payload | null>(null);
  const [activity, setActivity] = useState<Payload | null>(null);
  const [slotIndex, setSlotIndex] = useState("0");
  const [slotStatus, setSlotStatus] = useState<Payload | null>(null);
  const [slotError, setSlotError] = useState("");
  const [stateError, setStateError] = useState("");
  const [activityError, setActivityError] = useState("");
  const [busy, setBusy] = useState<"states" | "activity" | null>(null);
  const [stateCursor, setStateCursor] = useState<string | null>(null);
  const [activityCursor, setActivityCursor] = useState<string | null>(null);
  const validOpening = /^(?:[0-9a-f]{2}){699}$/i.test(openingHex.trim().replace(/^0x/i, ""));
  const loadSlotStatus = async () => {
    setSlotError(""); setSlotStatus(null);
    if (!/^(0|[1-9][0-9]*)$/.test(slotIndex) || BigInt(slotIndex) > 0xffffffffn) { setSlotError("Slot index must be a u32 integer."); return; }
    setBusy("states");
    try { setSlotStatus(await fetchObjectStatus(openingHex.trim().replace(/^0x/i, ""), Number(slotIndex)) as Payload); }
    catch (error) { setSlotError(error instanceof Error ? error.message : "Could not query this slot."); }
    finally { setBusy(null); }
  };
  const loadStates = async (cursor: string | null = null) => {
    setStateError(""); setBusy("states");
    try {
      const result = await fetchKnownObjectStates(openingHex.trim().replace(/^0x/i, ""), cursor, 64) as Payload;
      setStates(result);
      setStateCursor(typeof result.next_root === "string" ? result.next_root : null);
    } catch (error) { setStateError(error instanceof Error ? error.message : "Could not read local State journal."); }
    finally { setBusy(null); }
  };
  const loadActivity = async (cursor: string | null = null) => {
    setActivityError(""); setBusy("activity");
    try {
      const result = await fetchObjectActivity(openingHex.trim().replace(/^0x/i, ""), cursor, 64) as Payload;
      setActivity(result);
      setActivityCursor(typeof result.next_cursor === "string" ? result.next_cursor : null);
    } catch (error) { setActivityError(error instanceof Error ? error.message : "Could not read local activity journal."); }
    finally { setBusy(null); }
  };
  const recordCount = (payload: Payload | null, key: string) => Array.isArray(payload?.[key]) ? (payload?.[key] as unknown[]).length : 0;
  return <div className="panel receipt-verify-panel node-records-panel">
    <div className="panel-head"><div><span className="section-kicker">{IS_PUBLIC_BRIDGE_MODE ? "LIVE SLOT STATUS" : "LOCAL WALLET JOURNALS"}</span><h3>{IS_PUBLIC_BRIDGE_MODE ? "Inspect a live contract slot" : "Saved State & contract activity"}</h3></div><span className="mini-tag">READ ONLY</span></div>
    <p className="result-note">{IS_PUBLIC_BRIDGE_MODE ? "Query current canonical slot status through the shared synchronized Parano1d node. Personal wallet journals are not exposed through the public judge service." : "These records are the history retained by this local wallet. They are not a global chain explorer. Current live balances must still be checked against synced State."}</p>
    <label className="field-block"><span>Exact public opening (699 bytes hex)</span><textarea rows={4} value={openingHex} onChange={e => { setOpeningHex(e.target.value); setStates(null); setActivity(null); setStateCursor(null); setActivityCursor(null); }} placeholder="Paste or reuse a verified opening…" spellCheck={false} /></label>
    <div className="slot-status-row"><label className="field-block"><span>Individual slot index (u32)</span><input value={slotIndex} onChange={e => setSlotIndex(e.target.value)} inputMode="numeric" /></label><button className="btn-secondary" disabled={!synced || !validOpening || busy !== null} onClick={() => void loadSlotStatus()}>Check slot status</button></div>
    {slotError && <div className="error-box"><div><CircleAlert size={14} />{slotError}</div></div>}
    {slotStatus && <div className="node-record-result"><strong>Slot status</strong><pre>{pretty(slotStatus)}</pre></div>}
    {IS_PUBLIC_BRIDGE_MODE ? <div className="warning-note">The shared judge service can query live chain state, but wallet-retained State and activity journals are private to each user's local node. Run Relatch locally with your own node to access those records.</div> :
      <div className="form-footer"><span>{validOpening ? "Opening length is valid" : "A complete 699-byte opening is required"}</span><div className="form-actions">
        <button className="btn-secondary" disabled={!synced || !validOpening || busy !== null} onClick={() => void loadStates(null)}><Database size={14} /> {busy === "states" ? "Loading…" : "Load State journal"}</button>
        <button className="btn-primary" disabled={!synced || !validOpening || busy !== null} onClick={() => void loadActivity(null)}><Activity size={14} /> {busy === "activity" ? "Loading…" : "Load activity"}</button>
      </div></div>}
    {!synced && <div className="warning-note">{IS_PUBLIC_BRIDGE_MODE ? "The shared node must be fully synchronized before current State queries are available." : "A fully synchronized local node is required."}</div>}
    {stateError && <div className="error-box"><div><CircleAlert size={14} />{stateError}</div></div>}
    {states && <div className="node-record-result"><div className="panel-head"><strong>Saved State records · {recordCount(states, "states")}</strong><button className="icon-btn" onClick={() => void loadStates(null)} aria-label="Refresh State journal"><RefreshCw size={14} /></button></div><pre>{pretty(states)}</pre>{stateCursor && <button className="btn-secondary full" disabled={busy !== null} onClick={() => void loadStates(stateCursor)}>Load next State page <ChevronRight size={14} /></button>}</div>}
    {activityError && <div className="error-box"><div><CircleAlert size={14} />{activityError}</div></div>}
    {activity && <div className="node-record-result"><div className="panel-head"><strong>Saved activity receipts · {recordCount(activity, "receipts")}</strong><button className="icon-btn" onClick={() => void loadActivity(null)} aria-label="Refresh activity"><RefreshCw size={14} /></button></div><pre>{pretty(activity)}</pre>{activityCursor && <button className="btn-secondary full" disabled={busy !== null} onClick={() => void loadActivity(activityCursor)}>Load next activity page <ChevronRight size={14} /></button>}</div>}
  </div>;
}
