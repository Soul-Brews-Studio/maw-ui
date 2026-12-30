import { expect, test } from "bun:test";
import { parseHash } from "./hashRoute";

test("a link finds a name with a space or in Thai again", () => {
  for (const name of ["River", "river-oracle 2", "แม่บ้าน"]) expect(parseHash(new URL(`http://x/#office/${name}`).hash.slice(1))).toEqual({ view: "office", agentName: name });
});
test("no agent, no view, a stray percent sign", () => {
  expect(parseHash("fleet")).toEqual({ view: "fleet", agentName: null });
  expect(parseHash("")).toEqual({ view: "mission", agentName: null });
  expect(parseHash("fleet/50%")).toEqual({ view: "fleet", agentName: "50%" });
});
