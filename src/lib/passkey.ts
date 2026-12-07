// Fingerprint unlock for the operator gate (2026-12-07: "make it support finger print login! and register").
// The backend (maw herdr serve, mod.passkeys.ts) keeps the public keys and checks every ceremony; this side only
// runs navigator.credentials and hands the result over. Register needs the operator token (Bearer); login needs
// nothing and returns a session token (mps1_…) that unlocks the gate exactly like the operator token.
import { authenticateOperator, canonicalizeBackendOrigin, getActiveBackendOrigin, type OperatorAuthOutcome } from "./api";

const b64u = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0)).buffer;
};

export const passkeysSupported = () => typeof window !== "undefined" && "PublicKeyCredential" in window && !!navigator.credentials;

function origin(): string | null {
  const o = getActiveBackendOrigin();
  if (!o || canonicalizeBackendOrigin(o, window.location.protocol).mixedContent) return null;
  return o;
}

async function post(path: string, body: unknown, token?: string): Promise<{ status: number; data: Record<string, unknown> }> {
  const o = origin();
  if (!o) return { status: 0, data: { error: "no_host" } };
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const r = await fetch(`${o}/api/auth/passkey/${path}`, { method: "POST", headers, body: JSON.stringify(body ?? {}), credentials: "omit", redirect: "error", cache: "no-store" });
    let data: Record<string, unknown> = {};
    try { data = await r.json(); } catch { /* not JSON */ }
    return { status: r.status, data };
  } catch { return { status: 0, data: { error: "unavailable" } }; }
}

/** What the chosen host offers this dashboard for fingerprints, so the gate can say why there is no fingerprint button:
 *  "unreachable"  no answer at all: the host is down, a stale saved host, or it does not allow this dashboard's origin
 *  "unsupported"  it answers but has no passkey routes (an older maw herdr serve), or this browser has no WebAuthn
 *  "ready"        the number of passkeys it keeps for this dashboard (0: none registered yet) */
export type PasskeyHost = { kind: "ready"; count: number } | { kind: "unsupported" } | { kind: "unreachable" };

export async function passkeyHost(): Promise<PasskeyHost> {
  const r = await post("login/options", {});
  if (r.status === 0) return { kind: "unreachable" };
  if (r.status !== 200 || !Array.isArray(r.data.allowCredentials) || !passkeysSupported()) return { kind: "unsupported" };
  return { kind: "ready", count: r.data.allowCredentials.length };
}

type Outcome = { ok: true } | { ok: false; error: string };

/** Register this device's fingerprint (Touch ID, Windows Hello, a phone) with the operator token. */
export async function registerPasskey(token: string): Promise<Outcome> {
  if (!passkeysSupported()) return { ok: false, error: "passkeys_unsupported" };
  const opt = await post("register/options", {}, token);
  if (opt.status !== 200) return { ok: false, error: String(opt.data.error ?? `http_${opt.status}`) };
  const o = opt.data as { challenge: string; rp: PublicKeyCredentialRpEntity; user: { id: string; name: string; displayName: string };
    pubKeyCredParams: PublicKeyCredentialParameters[]; authenticatorSelection: AuthenticatorSelectionCriteria; timeout: number;
    excludeCredentials: { id: string; type: "public-key" }[] };
  let cred: PublicKeyCredential | null;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      challenge: fromB64u(o.challenge), rp: o.rp, user: { ...o.user, id: fromB64u(o.user.id) },
      pubKeyCredParams: o.pubKeyCredParams, authenticatorSelection: o.authenticatorSelection, attestation: "none", timeout: o.timeout,
      excludeCredentials: o.excludeCredentials.map(c => ({ type: c.type, id: fromB64u(c.id) })),
    } }) as PublicKeyCredential | null;
  } catch (e) { return { ok: false, error: (e as Error).name === "InvalidStateError" ? "already_registered" : "cancelled" }; }
  if (!cred) return { ok: false, error: "cancelled" };
  const res = cred.response as AuthenticatorAttestationResponse;
  const done = await post("register/verify", { id: cred.id, type: cred.type,
    response: { clientDataJSON: b64u(res.clientDataJSON), attestationObject: b64u(res.attestationObject) } }, token);
  return done.status === 200 ? { ok: true } : { ok: false, error: String(done.data.error ?? `http_${done.status}`) };
}

/** Unlock with the fingerprint: the backend checks it and returns a session token the gate then uses. */
export async function loginWithPasskey(signal?: AbortSignal): Promise<OperatorAuthOutcome | "cancelled" | "no_passkey"> {
  if (!passkeysSupported()) return "no_passkey";
  const opt = await post("login/options", {});
  const o = opt.data as { challenge?: string; rpId?: string; allowCredentials?: { id: string; type: "public-key" }[]; timeout?: number };
  if (opt.status !== 200 || !o.challenge || !o.allowCredentials?.length) return opt.status === 0 ? "unavailable" : "no_passkey";
  let cred: PublicKeyCredential | null;
  try {
    cred = await navigator.credentials.get({ signal, publicKey: {
      challenge: fromB64u(o.challenge), rpId: o.rpId, userVerification: "required", timeout: o.timeout,
      allowCredentials: o.allowCredentials.map(c => ({ type: c.type, id: fromB64u(c.id) })),
    } }) as PublicKeyCredential | null;
  } catch { return "cancelled"; }
  if (!cred) return "cancelled";
  const res = cred.response as AuthenticatorAssertionResponse;
  const done = await post("login/verify", { id: cred.id, type: cred.type, response: {
    clientDataJSON: b64u(res.clientDataJSON), authenticatorData: b64u(res.authenticatorData), signature: b64u(res.signature) } });
  if (done.status !== 200 || typeof done.data.token !== "string") return done.status === 0 ? "unavailable" : "unauthorized";
  return authenticateOperator(done.data.token, signal);
}
