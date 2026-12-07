// A session or agent's `source` is a peer URL, or "local", or absent (types.ts). Only a peer URL is remote.
// maw herdr serve sends source: "local" on every session; reading that as remote hid every room of the Office under
// the "local" filter while the agents (already normalised in useSessions) stayed: a blank Office with "3 rooms".
export const isRemoteSource = (source?: string | null): source is string => !!source && source !== "local";
