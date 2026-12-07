/**
 * Centralized API host resolution — local.drizzle.studio pattern.
 */

const STORAGE_KEY = "maw-host";
const RECENT_KEY = "maw-host-recent";

/**
 * Build-time only — never a runtime or server-reported signal.
 *
 * Set at build time (`VITE_OPEN_MODE=1 vite build`) for deployments that
 * deliberately run without operator auth. Vite statically replaces
 * `import.meta.env.VITE_*`, so the default gated build compiles this to
 * `false` and the auth checks below become unconditional — the open path is
 * not present in that bundle at all.
 */
export const OPEN_MODE = import.meta.env.VITE_OPEN_MODE === "1";

// The W3C secure-contexts spec exempts loopback addresses from mixed-content
// blocking: browsers treat http://localhost, http://127.0.0.0/8, and
// http://[::1] as "potentially trustworthy" regardless of the page's own
// scheme, because they are reachable only from the same machine. This is
// narrower than isPrivateHost() below (which also covers 10.x/192.168.x/.local
// for the Chrome PNA targetAddressSpace header) — those DO still need HTTPS
// or explicit PNA opt-in and are not exempt here.
function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "[::1]" || host === "::1" || /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}

/** Pure trust boundary for every backend origin used by operator auth. */
export function canonicalizeBackendOrigin(
  input: string,
  pageProtocol: string,
): { exactOrigin: string; mixedContent: boolean } {
  const value = input.trim();
  if (!value || value.startsWith("//") || /[@?#]/.test(value) || !/^(?:https?:\/\/)?[^/\\]+\/?$/i.test(value)) throw new Error("invalid_backend_origin");
  const hasScheme = /^https?:\/\//i.test(value);
  const schemeLike = /^[a-z][a-z\d+.-]*:/i.test(value);
  if (schemeLike && !hasScheme && !/^[^/?#]+:\d+\/?$/.test(value)) throw new Error("invalid_backend_origin");
  let url: URL;
  try { url = new URL(hasScheme ? value : `https://${value}`); }
  catch { throw new Error("invalid_backend_origin"); }
  if ((url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("invalid_backend_origin");
  }
  return {
    exactOrigin: url.origin,
    mixedContent: pageProtocol === "https:" && url.protocol === "http:" && !isLoopbackHostname(url.hostname),
  };
}

const pageLocation = () => typeof window === "undefined" ? null : window.location;
const storage = () => typeof localStorage === "undefined" ? null : localStorage;
// One-click links: #token=<value> in the fragment (never sent to any server). Token only: the
// backend host is never taken from a URL (see the ?host= inventory test: an attacker-named origin
// would receive the operator token). The fragment is wiped at once; the token waits in memory and
// is offered only to the host the operator already chose.
//
// #host=<origin> (2026-12-07, one link for a phone or a new browser): a link may also NAME a host, but naming is
// not choosing. The gate shows that host on a "Connect to …?" screen and switches only when the operator clicks
// Connect (mount.tsx) — the deliberate human step #111 requires; nothing is stored or sent before that click.
let fragmentToken = "";
let fragmentHost = "";
(() => {
  const loc = pageLocation();
  if (!loc || !loc.hash) return;
  const tokenMatch = /(?:^#|&)token=([^&]+)/.exec(loc.hash);
  const hostMatch = /(?:^#|&)host=([^&]+)/.exec(loc.hash);
  if (!tokenMatch && !hostMatch) return;
  try { window.history.replaceState(window.history.state, "", loc.pathname + loc.search); } catch { /* history blocked */ }
  try { if (tokenMatch) fragmentToken = decodeURIComponent(tokenMatch[1]); } catch { /* malformed: ignored */ }
  try {
    if (hostMatch) {
      const named = canonicalizeBackendOrigin(decodeURIComponent(hostMatch[1]), loc.protocol);
      if (!named.mixedContent) fragmentHost = named.exactOrigin;
    }
  } catch { /* not a valid origin: ignored */ }
})();
/** The token from a one-click link, once; empty after the first call. */
export function takeFragmentToken(): string { const token = fragmentToken; fragmentToken = ""; return token; }
/** The host a link named (canonical origin), once; the gate asks before using it. */
export function takeFragmentHost(): string { const host = fragmentHost; fragmentHost = ""; return host; }
let hostParam = storage()?.getItem(STORAGE_KEY) ?? null;

function activeBackendOrigin(): string | null {
  const input = hostParam ?? pageLocation()?.origin ?? "http://localhost";
  try { return canonicalizeBackendOrigin(input, pageLocation()?.protocol ?? "http:").exactOrigin; }
  catch { return null; }
}

export function getActiveBackendOrigin(): string | null { return activeBackendOrigin(); }

type OperatorCredential = { exactOrigin: string; token: string; generation: number };
export type OperatorAuthOutcome = "authenticated" | "unauthorized" | "forbidden" | "unavailable"
  | "invalid_response" | "aborted" | "stale";

let operatorCredential: OperatorCredential | null = null;
let operatorGeneration = 0;
const operatorListeners = new Set<() => void>();

function candidateHeaders(token: string): Headers | null {
  const bytes = new TextEncoder().encode(token).byteLength;
  if (!token.trim() || bytes > 4096) return null;
  try {
    const headers = new Headers({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });
    return headers.get("Authorization") === `Bearer ${token}` ? headers : null;
  } catch { return null; }
}

function invalidateOperatorCredential(expected?: OperatorCredential): void {
  if (expected && operatorCredential !== expected) return;
  operatorGeneration++;
  if (!operatorCredential) return;
  operatorCredential = null;
  operatorListeners.forEach(listener => listener());
}

export function clearOperatorCredential(): void { invalidateOperatorCredential(); }
export function hasOperatorCredential(): boolean { return operatorCredential !== null; }
export function subscribeOperatorCredential(listener: () => void): () => void {
  operatorListeners.add(listener);
  return () => { operatorListeners.delete(listener); };
}

export async function authenticateOperator(token: string, signal?: AbortSignal): Promise<OperatorAuthOutcome> {
  invalidateOperatorCredential();
  const generation = operatorGeneration;
  const exactOrigin = activeBackendOrigin();
  const headers = candidateHeaders(token);
  const current = () => generation === operatorGeneration && activeBackendOrigin() === exactOrigin;
  if (!exactOrigin || !headers) return "invalid_response";
  if (canonicalizeBackendOrigin(exactOrigin, pageLocation()?.protocol ?? "http:").mixedContent) return "invalid_response";
  const init: RequestInit & { targetAddressSpace?: "loopback" | "local" } = {
    method: "POST", headers, body: '{"path":"/ws"}', credentials: "omit", redirect: "error",
    cache: "no-store", signal,
  };
  if (isPrivateHost()) init.targetAddressSpace = new URL(exactOrigin).hostname.toLowerCase() === "localhost"
    || new URL(exactOrigin).hostname === "127.0.0.1" ? "loopback" : "local";
  let response: Response;
  try { response = await fetch(`${exactOrigin}/api/auth/ws-ticket`, init); }
  catch (error) {
    if (!current()) return "stale";
    return signal?.aborted || (error && typeof error === "object" && "name" in error && error.name === "AbortError")
      ? "aborted" : "unavailable";
  }
  if (!current()) return "stale";
  if (response.status === 401) return "unauthorized";
  if (response.status === 403) return "forbidden";
  if (response.status >= 500) return "unavailable";
  const jsonType = /^application\/json(?:\s*;|$)/i.test(response.headers.get("Content-Type") ?? "");
  const noStore = (response.headers.get("Cache-Control") ?? "").split(",")
    .some(directive => directive.trim().toLowerCase() === "no-store");
  if (response.status !== 200 || !jsonType || !noStore) return "invalid_response";
  let proof: unknown;
  try { proof = await response.json(); }
  catch { return current() ? "invalid_response" : "stale"; }
  if (!current()) return "stale";
  if (!proof || typeof proof !== "object" || Array.isArray(proof)
      || Object.keys(proof).sort().join() !== "protocol,ticket") return "invalid_response";
  const value = proof as { protocol?: unknown; ticket?: unknown };
  if (value.protocol !== "maw.ws.v1" || typeof value.ticket !== "string"
      || !/^mwt1_[0-9a-f]{64}$/.test(value.ticket)) return "invalid_response";
  operatorCredential = { exactOrigin, token, generation };
  operatorListeners.forEach(listener => listener());
  return "authenticated";
}

/** WebSocket subprotocol maw-rs echoes back on an accepted ticketed upgrade. */
export const WS_PROTOCOL = "maw.ws.v1";

/**
 * Mint a fresh one-use WebSocket ticket for `path`.
 *
 * Browsers cannot set arbitrary headers on a WebSocket handshake, so maw-rs
 * takes the credential as a subprotocol value instead: the client opens with
 * ["maw.ws.v1", "<ticket>"] and the server echoes back only "maw.ws.v1".
 * Tickets are one-use and origin-bound, so every connect AND reconnect needs
 * a fresh one — never cache the result of this call.
 *
 * Returns null when there is no verified credential for the active origin, or
 * when the mint is refused/malformed. Callers must treat null as "connect
 * unticketed" and let the server decide, rather than blocking the connection:
 * a maw-rs old enough to predate ticketing accepts an unticketed upgrade.
 */
/**
 * Open a WebSocket to `path`, carrying a fresh one-use ticket when we hold a
 * verified operator credential.
 *
 * Every `/ws*` consumer must go through this rather than constructing a socket
 * directly — a token-configured maw serve refuses any Origin-bearing upgrade
 * that arrives without a ticket, and browsers always send Origin. The
 * source-inventory test in apiMigration.test.ts enforces that.
 */
export async function openWs(path: string): Promise<WebSocket> {
  const ticket = await mintWsTicket(path);
  return ticket
    ? new WebSocket(wsUrl(path), [WS_PROTOCOL, ticket])
    : new WebSocket(wsUrl(path));
}

export async function mintWsTicket(path: string): Promise<string | null> {
  const credential = operatorCredential;
  if (!credential) return null;
  const generation = credential.generation;
  let response: Response;
  try {
    response = await apiFetch("/api/auth/ws-ticket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
  } catch { return null; }
  // A credential change mid-flight invalidates this ticket's binding.
  if (operatorCredential !== credential || operatorCredential.generation !== generation) return null;
  if (!response.ok) return null;
  let proof: unknown;
  try { proof = await response.json(); }
  catch { return null; }
  if (!proof || typeof proof !== "object" || Array.isArray(proof)) return null;
  const value = proof as { protocol?: unknown; ticket?: unknown };
  if (value.protocol !== WS_PROTOCOL || typeof value.ticket !== "string"
      || !/^mwt1_[0-9a-f]{64}$/.test(value.ticket)) return null;
  return value.ticket;
}

/** Whether we're running in remote mode */
// live bindings: a gate that connects to a host a link named (mount.tsx) switches without a reload
export let isRemote = !!hostParam;

/** Where the active host came from (always "config" or "local" after redirect) */
export const hostSource: "config" | "local" =
  storage()?.getItem(STORAGE_KEY) ? "config" : "local";

/** Raw active host value (from URL or config) */
export let activeHost: string | null = hostParam;

/** Read stored host from config */
export function getStoredHost(): string | null {
  return storage()?.getItem(STORAGE_KEY) ?? null;
}

/** Save host to config + add to recent list */
export function setStoredHost(host: string): void {
  const next = canonicalizeBackendOrigin(host, pageLocation()?.protocol ?? "http:");
  clearOperatorCredential();
  hostParam = next.exactOrigin;
  isRemote = true;
  activeHost = hostParam;
  storage()?.setItem(STORAGE_KEY, next.exactOrigin);
  addRecentHost(next.exactOrigin);
}

/** Clear stored host (revert to local) */
export function clearStoredHost(): void {
  clearOperatorCredential();
  hostParam = null;
  isRemote = false;
  activeHost = null;
  storage()?.removeItem(STORAGE_KEY);
}

/** Get recent hosts list */
export function getRecentHosts(): string[] {
  try {
    return JSON.parse(storage()?.getItem(RECENT_KEY) || "[]");
  } catch { return []; }
}

function addRecentHost(host: string): void {
  const recent = getRecentHosts().filter(h => h !== host);
  recent.unshift(host);
  storage()?.setItem(RECENT_KEY, JSON.stringify(recent.slice(0, 8)));
}

/** Resolved {protocol, host:port} from `hostParam`, or null if same-origin. */
function resolveHost(): { httpProto: string; wsProto: string; host: string } | null {
  if (!hostParam) return null;
  const origin = canonicalizeBackendOrigin(hostParam, pageLocation()?.protocol ?? "http:").exactOrigin;
  const url = new URL(origin);
  return { httpProto: url.protocol, wsProto: url.protocol === "https:" ? "wss:" : "ws:", host: url.host };
}

/** Build full URL for fetch() calls */
export function apiUrl(path: string): string {
  const r = resolveHost();
  if (!r) return path;
  return `${r.httpProto}//${r.host}${path}`;
}

/** WebSocket URL */
export function wsUrl(path: string): string {
  const r = resolveHost();
  if (!r) {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${location.host}${path}`;
  }
  return `${r.wsProto}//${r.host}${path}`;
}

// ────────────────────────────────────────────────────────────────────────
// apiFetch — circuit-breaker wrapper around fetch.
//
// Why: when host is unreachable (LAN down, Chrome PNA blocking HTTP from an
// HTTPS context, DNS gone) the dashboard's six pollers will fire thousands of
// requests/minute, all failing silently. apiFetch trips a circuit after N
// consecutive failures and short-circuits further calls for OPEN_MS, with one
// half-open probe to test recovery. Health is exposed so the UI can banner.
// ────────────────────────────────────────────────────────────────────────

const FAIL_THRESHOLD = 5;
const OPEN_MS = 30_000;

type Health = {
  healthy: boolean;          // false once circuit trips
  consecutiveFails: number;
  openUntil: number;         // timestamp; 0 when closed
  lastError: string | null;
};

let healthSnapshot: Health = { healthy: true, consecutiveFails: 0, openUntil: 0, lastError: null };
const listeners = new Set<() => void>();

function commit(next: Partial<Health>) {
  const merged = { ...healthSnapshot, ...next };
  if (merged.healthy === healthSnapshot.healthy
      && merged.consecutiveFails === healthSnapshot.consecutiveFails
      && merged.openUntil === healthSnapshot.openUntil
      && merged.lastError === healthSnapshot.lastError) return;
  healthSnapshot = merged;
  listeners.forEach(l => l());
}

export function getHttpHealth(): Health {
  return healthSnapshot;
}

export function subscribeHttpHealth(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/** Force-close the circuit (e.g. after user changes host). */
export function resetHttpHealth(): void {
  commit({ healthy: true, consecutiveFails: 0, openUntil: 0, lastError: null });
}

// Is the active host private (LAN / localhost / .local)?
// Chrome 142+ requires targetAddressSpace: 'local' on such fetches from HTTPS.
function isPrivateHost(): boolean {
  const r = resolveHost();
  if (!r) return false;
  const host = r.host.split(":")[0].toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  return false;
}

/**
 * Drop-in fetch wrapper. Same signature, plus:
 *   - Trips a circuit breaker after FAIL_THRESHOLD consecutive failures
 *   - Adds targetAddressSpace: 'local' for private-network hosts (Chrome PNA)
 *   - While circuit is open, throws immediately (one probe per OPEN_MS allowed)
 *
 * Callers should still .catch — this never resolves on circuit-open.
 */
export async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  if (!path.startsWith("/api/") || path.includes("\\")) throw new Error("invalid_api_path");
  const activeOrigin = activeBackendOrigin();
  if (!activeOrigin) throw new Error("invalid_backend_origin");
  const resolved = new URL(path, `${activeOrigin}/`);
  if (resolved.origin !== activeOrigin || !resolved.pathname.startsWith("/api/") || resolved.hash) {
    throw new Error("invalid_api_path");
  }
  let suppliedHeaders: Headers;
  try { suppliedHeaders = new Headers(init?.headers); }
  catch { throw new Error("invalid_request_headers"); }
  if (suppliedHeaders.has("Authorization") || suppliedHeaders.has("X-Maw-Token")) {
    throw new Error("caller_auth_forbidden");
  }
  const requestCredential = operatorCredential?.exactOrigin === resolved.origin ? operatorCredential : null;
  // Fail closed in the gated build: no verified credential, no request.
  //
  // OPEN_MODE builds deliberately compile the operator gate out, so a
  // credential is never installed and this check would reject every one of the
  // ~50 apiFetch call sites — capture previews, dashboard, config, search,
  // worktrees, uploads. WebSocket features kept working (they never touch
  // apiFetch), so the app looked alive while every HTTP-backed panel sat empty.
  // Same shape as #111: two individually-correct changes failing only in
  // combination. The flag is build-time and statically replaced, so the gated
  // build still contains the unconditional throw.
  if (!OPEN_MODE && !requestCredential) throw new Error("operator_auth_required");
  const requestToken = requestCredential?.token ?? null;
  if (requestToken) suppliedHeaders.set("Authorization", `Bearer ${requestToken}`);
  const url = resolved.toString();
  const now = Date.now();

  // Circuit open: allow exactly one probe per OPEN_MS; reject the rest.
  if (!healthSnapshot.healthy && now < healthSnapshot.openUntil) {
    throw new Error("circuit_open");
  }

  // Chrome PNA: opt the request into the local-network address space when the
  // active host is private. Older Chromes ignore the option; newer ones use it
  // to drive the permission prompt instead of a hard block.
  const finalInit: RequestInit & { targetAddressSpace?: "loopback" | "local" | "private" } = {
    ...init,
    headers: suppliedHeaders,
    credentials: "omit",
    redirect: "error",
  };
  if (isPrivateHost()) {
    const r = resolveHost();
    const h = r?.host.split(":")[0].toLowerCase() ?? "";
    finalInit.targetAddressSpace =
      h === "localhost" || h === "127.0.0.1" ? "loopback" : "local";
  }

  try {
    const res = await fetch(url, finalInit);
    if (res.status === 401 && requestCredential) invalidateOperatorCredential(requestCredential);
    // 5xx is still a "real" failure for breaker purposes; 4xx is not.
    if (res.status >= 500) throw new Error(`http_${res.status}`);
    // Success → reset.
    if (!healthSnapshot.healthy || healthSnapshot.consecutiveFails > 0) {
      commit({ healthy: true, consecutiveFails: 0, openUntil: 0, lastError: null });
    }
    return res;
  } catch (err) {
    if (err && typeof err === "object" && "name" in err && err.name === "AbortError") {
      const safeAbort = new Error("request_aborted");
      safeAbort.name = "AbortError";
      throw safeAbort;
    }
    const fails = healthSnapshot.consecutiveFails + 1;
    const raw = err instanceof Error ? err.message : String(err);
    const msg = requestToken ? "api_fetch_failed" : raw;
    const safeError = requestToken ? new Error(msg) : err;
    if (fails >= FAIL_THRESHOLD) {
      commit({ healthy: false, consecutiveFails: fails, openUntil: now + OPEN_MS, lastError: msg });
    } else {
      commit({ consecutiveFails: fails, lastError: msg });
    }
    throw safeError;
  }
}

/** Convenience: apiFetch + .json(), returns null on any failure. */
export async function apiFetchJson<T = any>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const r = await apiFetch(path, init);
    if (!r.ok) return null;
    return await r.json() as T;
  } catch { return null; }
}
