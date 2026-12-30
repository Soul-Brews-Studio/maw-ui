import type { PasskeyHost } from "./passkey";

/** Nobody has chosen a server, and the address of this page does not look like one: ask, instead of asking for its key. */
export const mustAskWhich = (stored: string | null, page: { protocol: string; hostname: string }, own: PasskeyHost | null, ownPage: boolean): boolean =>
  !stored && !ownPage && page.protocol === "https:" && !/^(localhost|127\.|\[::1\])/.test(page.hostname) && !!own && own.kind !== "ready";
