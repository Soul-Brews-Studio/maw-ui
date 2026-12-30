// maw herdr serve names a session by an id (base64url of herdr session / workspace) and sends a readable `label`
// beside it. Most views name a room through roomStyle(name) with only the name at hand (agents carry just their
// session's name), so the labels live here, filled from every sessions push.
const labels = new Map<string, string>();

export function rememberSessionLabels(sessions: readonly { name: string; label?: string }[]): void {
  for (const s of sessions) {
    const label = typeof s.label === "string" ? s.label.trim() : "";
    if (label) labels.set(s.name, label); else labels.delete(s.name);
  }
}

export const sessionLabel = (name: string): string | undefined => labels.get(name);

/** Where somebody sits, for the eye: the room's label, else the tmux address as before. */
export const placeOf = (a: { session: string; target: string }): string => sessionLabel(a.session) ?? a.target;
