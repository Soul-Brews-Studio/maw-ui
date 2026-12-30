import { expect, test } from "bun:test";
import { openAsks, whoWaits } from "./WhoWaits";
import type { AgentState, AskItem } from "../lib/types";

const agent = (target: string, status: AgentState["status"]): AgentState => ({ target, name: "claude", session: "s", windowIndex: 0, active: false, preview: "", status, agent: "claude" });
const ask = (target: string, dismissed = false): AskItem => ({ id: target, oracle: "claude", target, type: "input", message: "", ts: 0, dismissed });

test("the red number counts who waits once, and keeps what the feed told about others", () => {
  const agents = [agent("a:1", "waiting"), agent("b:1", "busy")];
  expect(whoWaits(agents).map(a => a.target)).toEqual(["a:1"]);
  expect(openAsks([ask("a:1"), ask("b:1"), ask("c:1", true)], agents).map(a => a.target)).toEqual(["b:1"]);
});
