import { STATES } from "../kit/states.ts";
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

/** One colour means the same on every page of ours: the four come from the kit. Red is for real errors only. */
export const COLOR: Record<PaneStatus, string> = {
  waiting: STATES.blocked.dark, busy: STATES.working.dark, ready: STATES.done.dark, idle: STATES.idle.dark, crashed: "#ef4444",
};
/** Behind a word in that colour. The mark for "idle" is too dark to read as a word, so its words are a light grey. */
export const TINT = Object.fromEntries(Object.entries(COLOR).map(([s, c]) => [s, s === "idle" ? "rgba(255,255,255,0.05)" : `${c}22`])) as Record<PaneStatus, string>;
export const INK: Record<PaneStatus, string> = { ...COLOR, idle: "#94A3B8" };

/** What a room shows: who waits comes before who works, then who has finished. */
export const roomState = (agents: readonly { status: PaneStatus }[]): PaneStatus =>
  (["waiting", "busy", "crashed", "ready"] as const).find(s => agents.some(a => a.status === s)) ?? "idle";

export const WAITS = { color: COLOR.waiting, bg: TINT.waiting, label: STATES.blocked.en } as const;
export const statusWord = (status: PaneStatus): string => status === "waiting" ? WAITS.label : status;
