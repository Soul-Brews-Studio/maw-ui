import { expect, test } from "bun:test";
import { wrong } from "../kit/check.mjs";

// The kit is made in maw-bridge/kit and copied with kit/give.sh; a change belongs there, never into this copy.
test("the kit is an unchanged copy", () => expect(wrong()).toEqual([]));
