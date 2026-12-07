import { describe, expect, test } from "bun:test";
import { isRemoteSource } from "./source";

describe("isRemoteSource", () => {
  test("a peer URL is remote", () => expect(isRemoteSource("https://peer.example:3457")).toBe(true));
  test('"local", empty and absent are local (maw herdr serve sends "local")', () => {
    for (const s of ["local", "", undefined, null]) expect(isRemoteSource(s)).toBe(false);
  });
});
