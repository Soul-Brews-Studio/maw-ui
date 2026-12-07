import { createElement, type ComponentType, type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { OPEN_MODE, authenticateOperator, canonicalizeBackendOrigin, clearOperatorCredential,
  getActiveBackendOrigin, hasOperatorCredential, setStoredHost, subscribeOperatorCredential, takeFragmentHost, takeFragmentToken } from "../lib/api";
import { loginWithPasskey, passkeyHost, passkeysSupported, registerPasskey, type PasskeyHost } from "../lib/passkey";
import "../index.css";

type Loader = () => Promise<{ default: ComponentType }>;
const authSnapshot = () => hasOperatorCredential();


function Application({ load }: { load: Loader }) {
  const [App, setApp] = useState<ComponentType | null>(null);
  useEffect(() => { let current = true; load().then(module => { if (current) setApp(() => module.default); });
    return () => { current = false; }; }, [load]);
  return App ? createElement(App) : <GateFrame>Loading…</GateFrame>;
}

function GateFrame({ children }: { children: React.ReactNode }) {
  return <main className="min-h-screen flex items-center justify-center p-6" style={{ background: "#020208", color: "#d7e3f4" }}>
    <section className="w-full max-w-md rounded-xl border border-white/10 p-6 font-mono bg-white/[0.03]">{children}</section>
  </main>;
}

type GateStatus = "locked" | "checking" | "unauthorized" | "forbidden" | "unavailable" | "invalid_response";
const STATUS_TEXT: Record<string, string> = {
  unauthorized: "Token rejected.", forbidden: "Origin forbidden.", unavailable: "Operator host unavailable.",
  invalid_response: "Invalid authentication response.", cancelled: "Fingerprint cancelled.", no_passkey: "No fingerprint registered here yet.",
};

function OperatorGate({ load }: { load: Loader }) {
  const ready = useSyncExternalStore(subscribeOperatorCredential, authSnapshot, () => false);
  const [token, setToken] = useState("");
  const [host, setHost] = useState("");
  const [selectingHost, setSelectingHost] = useState(false);
  const [status, setStatus] = useState<GateStatus>("locked");
  const [note, setNote] = useState("");
  // a one-click link (api.ts): the host it names waits for Connect; its token waits in memory
  const [pendingHost, setPendingHost] = useState(() => {
    const named = takeFragmentHost();
    return named && named !== getActiveBackendOrigin() ? named : "";
  });
  const linkToken = useRef(takeFragmentToken());
  const [, setOriginTick] = useState(0);
  // fingerprint (lib/passkey.ts): what this host offers (its passkeys for this dashboard, none, or no answer at all),
  // and whether to add this device's
  const [fp, setFp] = useState<PasskeyHost | null>(null);
  const passkeys = fp?.kind === "ready" ? fp.count : 0;
  const [register, setRegister] = useState(false);
  const origin = getActiveBackendOrigin();
  const attempt = useRef<AbortController | null>(null);
  useEffect(() => () => { attempt.current?.abort(); clearOperatorCredential(); }, []);
  useEffect(() => {
    if (pendingHost || !origin) return;
    let live = true;
    setFp(null);
    void passkeyHost().then(h => { if (!live) return; setFp(h); setRegister(h.kind === "ready" && h.count === 0); });
    return () => { live = false; };
  }, [origin, pendingHost]);

  const fresh = () => { attempt.current?.abort(); const c = new AbortController(); attempt.current = c; return c; };
  const done = (outcome: string) => { if (outcome !== "authenticated" && outcome !== "aborted" && outcome !== "stale") setStatus(outcome as GateStatus); };
  // the token, after registering this device's fingerprint with it when asked
  const unlock = async (value: string, withRegister: boolean) => {
    const controller = fresh();
    setStatus("checking"); setNote("");
    if (withRegister) {
      const r = await registerPasskey(value);
      if (r.ok) setNote("Fingerprint registered: next time, Unlock with fingerprint.");
      else setNote(r.error === "cancelled" ? "Fingerprint not registered (cancelled): tick the box on the next unlock to try again." : `Fingerprint not registered (${r.error}).`);
    }
    done(await authenticateOperator(value, controller.signal));
  };
  // One-click links: a token for the host already chosen is offered at once (no link host, or the same one)
  useEffect(() => {
    if (pendingHost || !linkToken.current) return;
    const value = linkToken.current; linkToken.current = "";
    void unlock(value, false);
  }, []);

  if (ready) return <Application load={load} />;
  const submitToken = async (event: FormEvent) => {
    event.preventDefault();
    const value = token; setToken("");
    await unlock(value, register && fp?.kind === "ready");
  };
  const fingerprint = async () => {
    const controller = fresh();
    setStatus("checking"); setNote("");
    const outcome = await loginWithPasskey(controller.signal);
    if (outcome === "cancelled" || outcome === "no_passkey") { setStatus("locked"); setNote(STATUS_TEXT[outcome]); return; }
    done(outcome);
  };
  const connect = async () => {
    try { setStoredHost(pendingHost); } catch { setPendingHost(""); setStatus("invalid_response"); return; }
    setPendingHost(""); setOriginTick(t => t + 1);
    const value = linkToken.current; linkToken.current = "";
    if (!value) return;
    // first visit through a link: register this device while the link's token is at hand
    const h = await passkeyHost();
    setFp(h);
    await unlock(value, h.kind === "ready" && h.count === 0);
  };
  const submitHost = (event: FormEvent) => {
    event.preventDefault();
    try {
      const next = canonicalizeBackendOrigin(host, window.location.protocol);
      if (next.mixedContent) { setStatus("invalid_response"); return; }
      setStoredHost(next.exactOrigin);
      window.location.reload();
    } catch { setStatus("invalid_response"); }
  };
  if (pendingHost) return <GateFrame>
    <h1 className="mb-2 text-lg text-cyan-300">Connect to this host?</h1>
    <p className="mb-1 break-all text-sm text-white">{pendingHost}</p>
    <p className="mb-5 text-xs text-white/50">A link named it. Connect only to a host you run{linkToken.current ? "; the link's token goes to it" : ""}.
      {origin ? <> Now: <span className="break-all">{origin}</span>.</> : null}</p>
    <div className="flex gap-2">
      <button type="button" onClick={() => void connect()} className="rounded border border-cyan-400/30 px-4 py-2 text-cyan-300">Connect</button>
      <button type="button" onClick={() => { setPendingHost(""); linkToken.current = ""; }} className="px-3 text-xs text-white/40">Cancel</button>
    </div>
  </GateFrame>;
  if (selectingHost || !origin) return <GateFrame>
    <h1 className="mb-4 text-lg text-cyan-300">Select operator host</h1>
    <form onSubmit={submitHost} className="space-y-3">
      <input value={host} onChange={e => setHost(e.target.value)} autoComplete="off" autoFocus
        className="w-full rounded border border-white/10 bg-black/30 p-3" placeholder="https://host:3456" />
      {status === "invalid_response" && <p className="text-xs text-red-400">Use a valid HTTPS origin. HTTPS pages cannot connect to HTTP backends.</p>}
      <button className="rounded border border-cyan-400/30 px-4 py-2 text-cyan-300">Continue</button>
    </form>
  </GateFrame>;
  return <GateFrame>
    <h1 className="mb-1 text-lg text-cyan-300">Operator authentication</h1>
    <p className="mb-5 break-all text-xs text-white/50">{origin}</p>
    {fp?.kind === "unreachable" && <p className="-mt-3 mb-4 text-xs text-amber-300">No answer from this host: it is down, or it does
      not allow this dashboard. No fingerprint unlock until it answers; check it, or Change host.</p>}
    {fp?.kind === "unsupported" && passkeysSupported() && <p className="-mt-3 mb-4 text-xs text-white/40">This host has no
      fingerprint unlock (it needs a newer maw herdr serve).</p>}
    {!!passkeys && <button type="button" onClick={() => void fingerprint()} disabled={status === "checking"}
      className="mb-4 w-full rounded border border-cyan-400/40 bg-cyan-400/10 px-4 py-3 text-cyan-200 disabled:opacity-40">
      {status === "checking" ? "Checking…" : "Unlock with fingerprint"}</button>}
    <form onSubmit={submitToken} className="space-y-3">
      <input type="password" value={token} onChange={e => setToken(e.target.value)} autoComplete="off" autoFocus={!passkeys}
        disabled={status === "checking"} className="w-full rounded border border-white/10 bg-black/30 p-3" aria-label="Operator token"
        placeholder={passkeys ? "or the operator token" : "operator token"} />
      {fp?.kind === "ready" && <label className="flex items-center gap-2 text-xs text-white/60">
        <input type="checkbox" checked={register} onChange={e => setRegister(e.target.checked)} />
        {passkeys ? "Also register this device's fingerprint" : "Register this device's fingerprint after unlocking"}</label>}
      {status !== "locked" && status !== "checking" && <p className="text-xs text-red-400">{STATUS_TEXT[status]}</p>}
      {note && <p className="text-xs text-white/60">{note}</p>}
      <div className="flex gap-2"><button disabled={!token || status === "checking"} className="rounded border border-cyan-400/30 px-4 py-2 text-cyan-300 disabled:opacity-40">{status === "checking" ? "Checking…" : "Unlock"}</button>
        <button type="button" onClick={() => setSelectingHost(true)} className="px-3 text-xs text-white/40">Change host</button></div>
    </form>
  </GateFrame>;
}

export function mount(load: Loader) {
  createRoot(document.getElementById("root")!).render(OPEN_MODE ? <Application load={load} /> : <OperatorGate load={load} />);
}
