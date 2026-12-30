import { afterEach, describe, expect, test } from "bun:test";
import { withNames } from "./paneName";
import { placeOf, rememberSessionLabels } from "./sessionLabels";
import type { Session, Window } from "./types";

const pane = (index: number, name: string, agent?: string): Window => ({ index, name, active: false, agent });
const room = (name: string, label: string | undefined, ...windows: Window[]): Session => ({ name, label, windows });
const names = (...sessions: Session[]) => withNames(sessions).flatMap(s => s.windows.map(w => w.name));

describe("a name one knows", () => {
  test("the pane's own name stays, one without is called after its room", () => {
    expect(names(room("ZGVt/dzE", "demo-co/river-oracle", pane(1, "แม่บ้าน", "claude"), pane(2, "claude", "claude"), pane(3, "wA:p3", "codex"))))
      .toEqual(["แม่บ้าน", "river-oracle", "river-oracle 2"]);
  });
  test("twins are numbered over all rooms, and never take a name that somebody has", () => {
    expect(names(room("a/1", "one/tide-oracle", pane(1, "claude", "claude")), room("b/1", "two/tide-oracle", pane(1, "claude", "claude")), room("c/1", "two/x", pane(1, "Tide", "claude"))))
      .toEqual(["tide-oracle 2", "tide-oracle 3", "Tide"]);
  });
  test("a shell without a name is a shell, one with a name keeps it", () => {
    const shell = (name: string): Window => ({ index: 9, name, active: false, status: "unknown" });
    expect(names(room("a/1", "one/tide", shell("wA:ps")), room("b/1", "one/x", shell("logs")))).toEqual(["shell", "logs"]);
  });
  test("the names of an older server stay as they are", () => {
    expect(names(room("a/1", "one/tide", pane(1, "wA:p1")), room("01-neo", undefined, pane(0, "neo-oracle"), pane(1, "claude")))).toEqual(["wA:p1", "neo-oracle", "claude"]);
  });
  test("a second look changes nothing", () => {
    const once = withNames([room("a/1", "one/tide", pane(1, "claude", "claude"), pane(2, "claude", "claude"))]);
    expect(withNames(once)).toEqual(once);
  });
});

describe("a room is never called by its code", () => {
  afterEach(() => rememberSessionLabels([]));
  test("the label where the server sends one, else the tmux address as before", () => {
    rememberSessionLabels([{ name: "ZGVt/dzE", label: "demo-co/river-oracle" }]);
    expect(placeOf({ session: "ZGVt/dzE", target: "ZGVt/dzE:1" })).toBe("demo-co/river-oracle");
    expect(placeOf({ session: "01-neo", target: "01-neo:0" })).toBe("01-neo:0");
  });
});
