import type { PaneStatus, Session, Window } from "./types";

/** What the server itself says about an agent (maw herdr serve, `status` of a window), in the words of the views. */
const SAID: Record<string, PaneStatus> = { working: "busy", blocked: "waiting", done: "ready", idle: "idle" };

/** undefined: an older server that says nothing; then the feed decides, as before. */
export const stateOf = (w: Window): PaneStatus | undefined => typeof w.status !== "string" ? undefined : SAID[w.status] ?? "idle";

/** A server that tells states also tells which panes hold an agent. One without is a plain shell, not a person. */
export const isShell = (w: Window): boolean => typeof w.status === "string" && !w.agent?.trim();

/** target -> state, for every agent the server speaks for */
export function statesOf(sessions: readonly Session[]): Record<string, PaneStatus> {
  const said: Record<string, PaneStatus> = {};
  for (const s of sessions) for (const w of s.windows) {
    const state = isShell(w) ? undefined : stateOf(w);
    if (state) said[`${s.name}:${w.index}`] = state;
  }
  return said;
}

/** One agent may fill several windows of one name, so the stage shows a name once. A server that tells who is an agent
 *  has no such doubles: there two of one name are two. */
export const sameOne = (a: { name: string; target: string; agent?: string }): string => a.agent ? a.target : a.name;

/** "waits for the person" looks the same on every view: apart from busy (amber) and ready (green) */
export const WAITS = { color: "#ff5252", bg: "#ff525225", label: "waits for you" } as const;
export const statusWord = (status: PaneStatus): string => status === "waiting" ? WAITS.label : status;
