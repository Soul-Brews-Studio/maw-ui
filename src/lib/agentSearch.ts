import { STATES, type State } from "../kit/states.ts";
import { sessionLabel } from "./sessionLabels";
import type { AgentState, PaneStatus } from "./types";

const STATE: Record<PaneStatus, State> = { waiting: "blocked", busy: "working", ready: "done", idle: "idle", crashed: "unknown" };
const MORE: Record<PaneStatus, string> = { waiting: "waiting blocked", busy: "busy", ready: "ready done", idle: "idle", crashed: "crashed error" };
const plain = (text: string) => text.normalize("NFC").toLowerCase();

/** Everything one may look for somebody by: name, room, folder, computer and state, in both languages. */
const about = (a: AgentState): string => plain([a.name, a.session, a.target, a.project, sessionLabel(a.session), a.cwd?.split("/").pop(),
  a.source ?? "local", a.agent, a.status, STATES[STATE[a.status]].en, STATES[STATE[a.status]].th, MORE[a.status]].filter(Boolean).join(" "));

/** Who waits first, then who works, then who has finished; within a state the order one knows stays. */
export const whoFirst = (agents: AgentState[]): AgentState[] => {
  const rank = (a: AgentState) => a.status === "crashed" ? 0.5 : STATES[STATE[a.status]].order;
  return [...agents].sort((a, b) => rank(a) - rank(b));
};

export function findAgents(agents: AgentState[], query: string): AgentState[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return whoFirst(words.length ? agents.filter(a => { const all = about(a); return words.every(w => all.includes(w)); }) : agents);
}
