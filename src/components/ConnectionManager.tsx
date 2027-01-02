import { useState } from "react";
import { Check, Globe2, Laptop, Link2, RefreshCw, ShieldCheck, Wifi } from "lucide-react";
import {
  fetchBridgeHealthAt,
  getBridgeBaseUrl,
  getBridgeToken,
  normalizeBridgeBaseUrl,
  resetBridgeBaseUrl,
  saveBridgeBaseUrl,
  saveBridgeToken,
  type BridgeHealth,
} from "../lib/bridge";

type Props = { onConnected: (health: BridgeHealth) => void };

export default function ConnectionManager({ onConnected }: Props) {
  const [endpoint, setEndpoint] = useState(getBridgeBaseUrl());
  const [tokenEndpoint, setTokenEndpoint] = useState(getBridgeBaseUrl());
  const [accessToken, setAccessToken] = useState(getBridgeToken());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [lastHealth, setLastHealth] = useState<BridgeHealth | null>(null);

  const connect = async (candidate: string, candidateToken = accessToken) => {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const normalized = normalizeBridgeBaseUrl(candidate);
      const token = normalized.startsWith("https://") ? candidateToken.trim() : "";
      const health = await fetchBridgeHealthAt(normalized, token);
      if (!health.connected || !health.node) {
        throw new Error(health.message || "The endpoint answered, but it did not connect to a Parano1d node.");
      }
      if (health.node.abiVersion !== 3) {
        throw new Error(`This endpoint reports ABI ${health.node.abiVersion ?? "unknown"}. Relatch requires Parano1d contract ABI 3.`);
      }
      saveBridgeBaseUrl(normalized);
      saveBridgeToken(token);
      setAccessToken(token);
      setEndpoint(normalized);
      setTokenEndpoint(normalized);
      setLastHealth(health);
      onConnected(health);
      setMessage(health.node.synced
        ? "Connected and synchronized. Relatch can use the node-backed workflows supported by this endpoint."
        : "Connected to ABI 3, but the node is not synchronized yet. Current State and canonical receipt checks remain unavailable.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Connection failed.");
    } finally {
      setBusy(false);
    }
  };

  const useLocal = () => {
    const local = "http://127.0.0.1:8787";
    setEndpoint(local);
    setTokenEndpoint(local);
    setAccessToken("");
    void connect(local, "");
  };

  const reset = () => {
    const value = resetBridgeBaseUrl();
    setEndpoint(value);
    setTokenEndpoint(value);
    setAccessToken("");
    setLastHealth(null);
    setError("");
    setMessage("Connection preference reset to the deployment default.");
  };

  const isRemote = (() => {
    try { const url = new URL(endpoint); return url.protocol === "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname); }
    catch { return false; }
  })();

  return (
    <div className="panel connection-manager-panel">
      <div className="panel-head">
        <div><span className="section-kicker">CONNECTION MANAGER</span><h3>Choose your Parano1d node</h3></div>
        <span className="mini-tag">PER-BROWSER</span>
      </div>
      <div className="connection-manager-intro">
        <div className="connection-manager-icon"><Wifi size={19} /></div>
        <div><strong>Use a node you trust</strong><p>Choose a local Companion on this device or an HTTPS Relatch endpoint operated by you or a trusted community provider. Your choice is saved in this browser only.</p><small className="connection-endpoint-kind">{isRemote ? "REMOTE HTTPS ENDPOINT" : "LOCAL / LOOPBACK ENDPOINT"}</small></div>
      </div>
      <label className="field-block connection-endpoint-field">
        <span>RELATCH API ENDPOINT</span>
        <input
          type="url"
          value={endpoint}
          onChange={(event) => {
            const next = event.target.value;
            try {
              const previousOrigin = normalizeBridgeBaseUrl(tokenEndpoint);
              const nextOrigin = normalizeBridgeBaseUrl(next);
              if (previousOrigin !== nextOrigin) {
                setAccessToken("");
                setTokenEndpoint(nextOrigin);
              }
            } catch {
              // Keep the token tied to its last confirmed endpoint while the user edits.
            }
            setEndpoint(next);
          }}
          placeholder="https://your-relatch-endpoint.example"
          autoComplete="url"
          spellCheck={false}
        />
        <small>Remote endpoints must use HTTPS. For your own computer, use http://127.0.0.1:8787. Never put API keys, passwords or wallet credentials in this URL.</small>
      </label>
      {endpoint.trim().startsWith("https://") && <label className="field-block connection-endpoint-field">
        <span>OPERATOR ACCESS TOKEN · OPTIONAL</span>
        <input
          type="password"
          value={accessToken}
          onChange={(event) => setAccessToken(event.target.value)}
          placeholder="Bearer token supplied by the endpoint operator"
          autoComplete="off"
          spellCheck={false}
        />
        <small>Sent only to this HTTPS endpoint as an Authorization header. Stored in this browser tab's session storage, never in the URL, localStorage or website build. Leave blank for a public endpoint.</small>
      </label>}
      <div className="connection-manager-actions">
        <button className="btn-primary" disabled={busy || !endpoint.trim()} onClick={() => void connect(endpoint)}>
          {busy ? <><RefreshCw size={14} className="spin" /> Checking…</> : <><Link2 size={14} /> Test & save endpoint</>}
        </button>
        <button className="btn-secondary" disabled={busy} onClick={useLocal}><Laptop size={14} /> Use this device</button>
        <button className="btn-secondary" disabled={busy} onClick={reset}>Reset default</button>
      </div>
      {message && <div className="validation-result valid"><Check size={14} />{message}</div>}
      {error && <div className="error-box"><div><ShieldCheck size={14} />{error}</div></div>}
      {lastHealth?.node && <div className="connection-health-summary">
        <span><Globe2 size={13} /> {lastHealth.node.testnet ? "TESTNET" : "MAINNET"}</span>
        <span>ABI {lastHealth.node.abiVersion}</span>
        <span>Height {lastHealth.node.chainHeight || "unknown"}</span>
        <span>{lastHealth.node.synced ? "SYNCED" : "NOT SYNCED"}</span>
      </div>}
      <div className="connection-manager-note">
        <ShieldCheck size={15} />
        <span>Relatch never asks for seed phrases or private keys. The Companion keeps Parano1d RPC on loopback and exposes only Relatch's restricted API. Remote tokens are sent only to the selected HTTPS endpoint.</span>
      </div>
      <div className="warning-note connection-public-service-note">
        <Globe2 size={15} />
        <span><strong>Public shared node:</strong> an independently hosted public Parano1d endpoint has not been deployed yet. Until one is available, visitors can connect their own node or enter a trusted operator's HTTPS endpoint. This keeps the website honest instead of showing sample data as live verification.</span>
      </div>
    </div>
  );
}
