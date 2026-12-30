import type { KeyboardEvent } from "react";
import { STATES } from "../kit/states.ts";
import type { AgentState, PaneStatus } from "./types";

const WORD: Record<PaneStatus, string> = { waiting: STATES.blocked.en, busy: STATES.working.en, ready: STATES.done.en, idle: STATES.idle.en, crashed: "crashed" };
export const personLabel = (a: Pick<AgentState, "name" | "status">): string => `${a.name.replace(/-oracle$/, "").replace(/-/g, " ")}, ${WORD[a.status]}`;

/**
 * Everybody is a button that says name and state; Enter and Space open. Spread it on whatever is clicked with the
 * mouse (also a part of a drawing). Without `act` the key does what a click in the middle would do.
 */
export function personButton(agent: Pick<AgentState, "name" | "status">, act?: () => void) {
  return {
    role: "button" as const, tabIndex: 0, "aria-label": personLabel(agent),
    onKeyDown: (e: KeyboardEvent<Element>) => {
      if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      e.stopPropagation();
      if (act) return act();
      const r = e.currentTarget.getBoundingClientRect();
      e.currentTarget.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }));
    },
  };
}
