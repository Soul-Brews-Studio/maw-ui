import { afterEach, describe, expect, test } from "bun:test";
import { hasWords, holdsBack, keys, line, rememberStates, reply } from "./say";

const herdr = (status: string) => rememberStates([{ name: "a/1", windows: [{ index: 1, name: "River", active: true, status, agent: "claude" }] }]);
afterEach(() => rememberStates([]));

describe("maw herdr serve: force is an Enter", () => {
  test("a line is submitted", () => {
    herdr("idle");
    expect(line("a/1:1", "hello")).toEqual({ type: "send", target: "a/1:1", text: "hello", force: true });
  });
  test("a key is that key alone", () => {
    herdr("working");
    for (const key of ["\x1b", "\x1b[A", "\t", "\x03", "\r"]) expect(keys("a/1:1", key, true)).toEqual({ type: "send", target: "a/1:1", text: key });
  });
  test("a shortcut that ends in Enter is a line", () => {
    herdr("idle");
    expect(keys("a/1:1", "/recap\r")).toEqual({ type: "send", target: "a/1:1", text: "/recap", force: true });
  });
  test("an answer is one digit with nothing after it, and words are held back", () => {
    herdr("blocked");
    expect(line("a/1:1", "2")).toEqual({ type: "send", target: "a/1:1", text: "2" });
    expect(holdsBack("a/1:1", "yes please")).toBe(true);
    expect(holdsBack("a/1:1", "2")).toBe(false);
    herdr("idle");
    expect(holdsBack("a/1:1", "yes please")).toBe(false);
  });
  test("buttons that type words are known from keys", () => {
    expect(["/recap\r", "exit\r", "\x1b", "\r", "\t", "\x03", "2"].map(hasWords)).toEqual([true, true, false, false, false, false, false]);
  });
  test("a reply is one message", () => {
    herdr("idle");
    const sent: object[] = [];
    reply(m => sent.push(m), "a/1:1", "done");
    expect(sent).toEqual([{ type: "send", target: "a/1:1", text: "done", force: true }]);
  });
});

test("an older server gets, byte for byte, what it got before", async () => {
  rememberStates([{ name: "01-neo", windows: [{ index: 0, name: "neo-oracle", active: true }] }]);
  expect(line("01-neo:0", "hello")).toEqual({ type: "send", target: "01-neo:0", text: "hello" });
  expect(line("01-neo:0", "hello", true)).toEqual({ type: "send", target: "01-neo:0", text: "hello", force: true });
  expect(keys("01-neo:0", "\x1b", true)).toEqual({ type: "send", target: "01-neo:0", text: "\x1b", force: true });
  expect(keys("01-neo:0", "y\r")).toEqual({ type: "send", target: "01-neo:0", text: "y\r" });
  const sent: object[] = [];
  reply(m => sent.push(m), "01-neo:0", "y");
  await new Promise(r => setTimeout(r, 80));
  expect(sent).toEqual([{ type: "send", target: "01-neo:0", text: "y" }, { type: "send", target: "01-neo:0", text: "\r" }]);
});
