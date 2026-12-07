import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import * as api from "./api";
import { passkeyHost } from "./passkey";

// The gate shows "Unlock with fingerprint" only for a host that answers with passkeys. A browser whose saved host is
// stale (2026-12-07: Comet still pointed at a local port nothing listened on) must hear "unreachable", not "0".
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const originalCredentials = Object.getOwnPropertyDescriptor(globalThis.navigator, "credentials");
const originalFetch = globalThis.fetch;
const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
  getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => { stored.set(k, v); }, removeItem: (k: string) => { stored.delete(k); },
} });
const browser = (webauthn: boolean) => {
  Object.defineProperty(globalThis, "window", { configurable: true,
    value: { location: new URL("https://ui.example/app"), ...(webauthn ? { PublicKeyCredential: function PublicKeyCredential() {} } : {}) } });
  Object.defineProperty(globalThis.navigator, "credentials", { configurable: true, value: webauthn ? {} : undefined });
};
let seen: string[] = [];
const answer = (reply: () => Response | Promise<Response>) => {
  globalThis.fetch = (async (url: string | URL | Request) => { seen.push(String(url)); return reply(); }) as typeof fetch;
};
const json = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => { stored.clear(); seen = []; browser(true); api.clearStoredHost(); api.setStoredHost("https://box.example:3457"); });
afterAll(() => {
  globalThis.fetch = originalFetch;
  api.clearStoredHost();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow); else delete (globalThis as { window?: unknown }).window;
  if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage); else delete (globalThis as { localStorage?: unknown }).localStorage;
  if (originalCredentials) Object.defineProperty(globalThis.navigator, "credentials", originalCredentials);
  else delete (globalThis.navigator as { credentials?: unknown }).credentials;
});

describe("passkeyHost", () => {
  test("asks the chosen host, and counts its passkeys", async () => {
    answer(() => json(200, { challenge: "c", allowCredentials: [{ id: "a", type: "public-key" }] }));
    expect(await passkeyHost()).toEqual({ kind: "ready", count: 1 });
    expect(seen).toEqual(["https://box.example:3457/api/auth/passkey/login/options"]);
  });
  test("a host with passkey routes and none registered is ready with 0", async () => {
    answer(() => json(200, { challenge: "", allowCredentials: [] }));
    expect(await passkeyHost()).toEqual({ kind: "ready", count: 0 });
  });
  test("no answer at all (nothing listening, or CORS refused) is unreachable, not 0", async () => {
    answer(() => { throw new TypeError("Failed to fetch"); });
    expect(await passkeyHost()).toEqual({ kind: "unreachable" });
  });
  test("an older server without passkey routes is unsupported", async () => {
    answer(() => json(404, { error: "not_found" }));
    expect(await passkeyHost()).toEqual({ kind: "unsupported" });
  });
  test("a browser without WebAuthn is unsupported even when the host has passkeys", async () => {
    browser(false);
    answer(() => json(200, { challenge: "c", allowCredentials: [{ id: "a", type: "public-key" }] }));
    expect(await passkeyHost()).toEqual({ kind: "unsupported" });
  });
});
