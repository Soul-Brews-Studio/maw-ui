import { afterAll, expect, test } from "bun:test";
import { useFleetStore } from "./store";

const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
afterAll(() => { if (before) Object.defineProperty(globalThis, "localStorage", before); else delete (globalThis as { localStorage?: unknown }).localStorage; });

test("two agents of one name ask separately, and one answer leaves the other's question", () => {
  useFleetStore.setState({ asks: [] });
  const { addAsk, dismissByTarget } = useFleetStore.getState();
  addAsk({ oracle: "claude", target: "a:1", type: "input", message: "push?" });
  addAsk({ oracle: "claude", target: "b:1", type: "input", message: "which cover?" });
  addAsk({ oracle: "claude", target: "b:1", type: "input", message: "which cover shall it be?" });
  const open = () => useFleetStore.getState().asks.filter(a => !a.dismissed).map(a => a.target);
  expect(open()).toEqual(["b:1", "a:1"]);
  dismissByTarget("a:1");
  expect(open()).toEqual(["b:1"]);
});
