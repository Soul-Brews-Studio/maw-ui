import type { AgentState } from "./types";

/**
 * Wake, sleep, stop and restart belong to servers that run agents in tmux. maw herdr serve, which tells the kind of
 * every agent, knows no sleep, stop or restart, and its wake is for an empty pane, not for somebody who is free:
 * there the buttons would only promise something, or do it to the wrong one.
 */
export const canControl = (a: Pick<AgentState, "agent">): boolean => !a.agent;

/** What a broadcast asks before it goes out: how many, and what. */
export const broadcastQuestion = (count: number, text: string): string =>
  `Send this to ${count} agent${count === 1 ? "" : "s"}?\n\n${text.length > 200 ? `${text.slice(0, 200)}…` : text}`;
