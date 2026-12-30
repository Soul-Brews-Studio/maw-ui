import { expect, test } from "bun:test";
import { broadcastQuestion, canControl } from "./controls";

test("buttons that wake, stop or restart are for servers that know them", () => {
  expect(canControl({ agent: "claude" })).toBe(false);
  expect(canControl({ agent: undefined })).toBe(true);
});

test("a broadcast says to how many it goes, and what", () => {
  expect(broadcastQuestion(25, "stop at five")).toBe("Send this to 25 agents?\n\nstop at five");
  expect(broadcastQuestion(1, "x".repeat(300))).toBe(`Send this to 1 agent?\n\n${"x".repeat(200)}…`);
});
