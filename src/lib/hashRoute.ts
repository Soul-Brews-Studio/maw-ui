/** "#office/แม่บ้าน" or "#fleet/river-oracle 2": the browser writes such names encoded, and they must be found again. */
export function parseHash(raw: string): { view: string; agentName: string | null } {
  const [view, ...rest] = raw.split("/");
  let agentName = rest[0] || null;
  try { if (agentName) agentName = decodeURIComponent(agentName); } catch { /* a stray "%": take it as it stands */ }
  return { view: view || "mission", agentName };
}
