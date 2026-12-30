import { create } from "zustand";
import type { PaneStatus } from "./types";

interface FeedStatusStore {
  /** target → PaneStatus */
  statuses: Record<string, PaneStatus>;
  setStatus: (target: string, status: PaneStatus) => void;
  getStatus: (target: string) => PaneStatus;
  /** targets whose state the server tells itself: nothing guessed from the feed overrules it */
  said: ReadonlySet<string>;
  /** the states of one sessions push; answers what changed for agents that were known before */
  hear: (states: Record<string, PaneStatus>) => StateChange[];
}

export interface StateChange { target: string; from: PaneStatus; to: PaneStatus }

export const useFeedStatusStore = create<FeedStatusStore>()((set, get) => ({
  statuses: {},
  setStatus: (target, status) => set((s) => {
    if (s.said.has(target) || s.statuses[target] === status) return s;
    return { statuses: { ...s.statuses, [target]: status } };
  }),
  getStatus: (target) => get().statuses[target] || "idle",
  said: new Set(),
  hear: (states) => {
    const { statuses, said } = get(), changes: StateChange[] = [], next = { ...statuses };
    let changed = false;
    for (const target of said) if (!(target in states)) { delete next[target]; changed = true; }
    for (const [target, to] of Object.entries(states)) {
      const from = statuses[target];
      if (from === to && said.has(target)) continue;
      if (from !== to) next[target] = to;
      if (said.has(target)) changes.push({ target, from, to });
      changed = true;
    }
    if (changed) set({ statuses: next, said: new Set(Object.keys(states)) });
    return changes;
  },
}));

/** Hook: subscribe to a single agent's status (no re-render from other agents) */
export function useAgentStatus(target: string): PaneStatus {
  return useFeedStatusStore((s) => s.statuses[target] || "idle");
}

/** Hook: get live status for an agent object (replaces stale agent.status) */
export function useLiveStatus(agent: { target: string }): PaneStatus {
  return useFeedStatusStore((s) => s.statuses[agent.target] || "idle");
}

/** Hook: subscribe to ALL statuses — use for aggregate counts (dashboard, fleet) */
export function useAllStatuses(): Record<string, PaneStatus> {
  return useFeedStatusStore((s) => s.statuses);
}
