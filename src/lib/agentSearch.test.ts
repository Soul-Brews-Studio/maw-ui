import { afterEach, expect, test } from "bun:test";
import { findAgents } from "./agentSearch";
import { rememberSessionLabels } from "./sessionLabels";
import type { AgentState } from "./types";

const who = (name: string, status: AgentState["status"], session = "a/1", source?: string): AgentState => ({ target: `${session}:${name}`, name, session, windowIndex: 1, active: false, preview: "", status, source });
const all = [who("River", "idle"), who("Quill", "busy", "b/1"), who("แม่บ้าน", "waiting", "b/1"), who("Atlas", "ready", "c/1", "http://attic:3456")];
const names = (query: string) => findAgents(all, query).map(a => a.name);
afterEach(() => rememberSessionLabels([]));

test("without words: who waits first, then who works", () => expect(names("")).toEqual(["แม่บ้าน", "Quill", "Atlas", "River"]));
test("by room, computer and state, in English and Thai", () => {
  rememberSessionLabels([{ name: "b/1", label: "demo-co/kitchen-oracle" }]);
  expect(names("kitchen")).toEqual(["แม่บ้าน", "Quill"]);
  expect(names("kitchen works")).toEqual(["Quill"]);
  expect(names("attic")).toEqual(["Atlas"]);
  expect(names("waits")).toEqual(["แม่บ้าน"]);
  expect(names("รอคุณ")).toEqual(["แม่บ้าน"]);
});
