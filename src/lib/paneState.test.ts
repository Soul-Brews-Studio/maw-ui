import { beforeEach, describe, expect, test } from "bun:test";
import { COLOR, isShell, roomState, statesOf } from "./paneState";
import { STATES } from "../kit/states.ts";
import { useFeedStatusStore } from "./feedStatusStore";
import { selectBroadcastAgents } from "../components/FleetGrid";
import type { AgentState, Session, Window } from "./types";

const pane = (index: number, status?: string, agent?: string): Window => ({ index, name: agent ?? "zsh", active: false, status, agent });
const room = (...windows: Window[]): Session => ({ name: "demo/w1", windows });
const store = () => useFeedStatusStore.getState();

beforeEach(() => { store().hear({}); useFeedStatusStore.setState({ statuses: {} }); });

describe("the state comes with the list", () => {
  test("agents of one name each have their own state; a shell has none", () => {
    expect(statesOf([room(pane(1, "working", "claude"), pane(2, "blocked", "claude"), pane(3, "done", "claude"), pane(4, "idle", "codex"), pane(5, "unknown"))]))
      .toEqual({ "demo/w1:1": "busy", "demo/w1:2": "waiting", "demo/w1:3": "ready", "demo/w1:4": "idle" });
    expect(isShell(pane(5, "unknown"))).toBe(true);
  });

  test("nothing guessed from the feed overrules the server", () => {
    store().hear({ "a:1": "waiting" });
    store().setStatus("a:1", "ready");
    expect(store().getStatus("a:1")).toBe("waiting");
  });

  test("a change is told once, and the first sight of somebody is not a change", () => {
    expect(store().hear({ "a:1": "idle" })).toEqual([]);
    expect(store().hear({ "a:1": "busy" })).toEqual([{ target: "a:1", from: "idle", to: "busy" }]);
    expect(store().hear({ "a:1": "busy" })).toEqual([]);
  });

  test("who has gone is forgotten", () => {
    store().hear({ "a:1": "busy" });
    store().hear({});
    expect(store().statuses["a:1"]).toBeUndefined();
  });

  test("an older server that says nothing keeps the old way: all panes shown, the feed decides", () => {
    const old = room({ index: 0, name: "neo-oracle", active: true });
    expect(isShell(old.windows[0])).toBe(false);
    store().hear(statesOf([old]));
    store().setStatus("demo/w1:0", "busy");
    expect(store().getStatus("demo/w1:0")).toBe("busy");
  });
});

test("a broadcast reaches who is free, never who waits for an answer", () => {
  const who = (name: string, status: AgentState["status"], agent?: string): AgentState => ({ target: name, name, session: "s", windowIndex: 0, active: false, preview: "", status, agent });
  const all = [who("free", "idle", "claude"), who("done", "ready", "claude"), who("asks", "waiting", "claude"), who("works", "busy", "claude"), who("asleep", "idle")];
  expect(selectBroadcastAgents(all, false).map(a => a.name)).toEqual(["free", "done"]);
  expect(selectBroadcastAgents(all, true).map(a => a.name)).toEqual(["free", "done", "works", "asleep"]);
});

test("the four colours are the kit's, and red is for errors only", () => {
  expect(COLOR).toEqual({ waiting: STATES.blocked.dark, busy: STATES.working.dark, ready: STATES.done.dark, idle: STATES.idle.dark, crashed: "#ef4444" });
});
test("a room shows who waits before who works", () => {
  expect(roomState([{ status: "ready" }, { status: "busy" }, { status: "waiting" }])).toBe("waiting");
  expect(roomState([{ status: "idle" }, { status: "ready" }])).toBe("ready");
  expect(roomState([])).toBe("idle");
});
