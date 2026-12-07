import { describe, expect, test } from "bun:test";
import { rememberSessionLabels, sessionLabel } from "./sessionLabels";
import { roomStyle } from "./constants";

describe("session labels", () => {
  test("a room is named by the backend label, not its id", () => {
    rememberSessionLabels([{ name: "Z292ZXJub3Itc2lt/dzI", label: "governor-sim/w2" }]);
    expect(sessionLabel("Z292ZXJub3Itc2lt/dzI")).toBe("governor-sim/w2");
    expect(roomStyle("Z292ZXJub3Itc2lt/dzI").label).toBe("Governor-sim/w2");
  });
  test("no label (an older backend) keeps the old naming", () => {
    rememberSessionLabels([{ name: "01-neo" }]);
    expect(roomStyle("01-neo").label).toBe("Neo");
  });
  test("a label that went away is forgotten", () => {
    rememberSessionLabels([{ name: "x/y", label: "box/main" }]);
    rememberSessionLabels([{ name: "x/y", label: "  " }]);
    expect(sessionLabel("x/y")).toBeUndefined();
  });
});
