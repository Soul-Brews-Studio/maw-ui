import { expect, test } from "bun:test";
import { mustAskWhich } from "./whichServer";

const hosted = { protocol: "https:", hostname: "god.example.com" };
test("a hosted page that is no server asks which one", () => {
  expect(mustAskWhich(null, hosted, { kind: "unsupported" }, false)).toBe(true);
  expect(mustAskWhich(null, hosted, { kind: "unreachable" }, false)).toBe(true);
});
test("it does not ask while it looks, nor when the page itself is the server, nor when one is chosen", () => {
  expect(mustAskWhich(null, hosted, null, false)).toBe(false);
  expect(mustAskWhich(null, hosted, { kind: "ready", count: 0 }, false)).toBe(false);
  expect(mustAskWhich(null, hosted, { kind: "unsupported" }, true)).toBe(false);
  expect(mustAskWhich("https://box.example.com", hosted, { kind: "unreachable" }, false)).toBe(false);
});
test("a page served from this computer never asks", () => {
  for (const hostname of ["localhost", "127.0.0.1"]) expect(mustAskWhich(null, { protocol: "https:", hostname }, { kind: "unsupported" }, false)).toBe(false);
  expect(mustAskWhich(null, { protocol: "http:", hostname: "box" }, { kind: "unreachable" }, false)).toBe(false);
});
