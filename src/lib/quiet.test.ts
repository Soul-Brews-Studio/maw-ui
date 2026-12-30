import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../index.css", import.meta.url), "utf8");
test("figures move in steps, and not at all for whoever wants no movement", () => {
  expect(css).toMatch(/svg \[style\*="animation"\][^}]*steps\(/);
  expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \*, ::before, ::after \{ animation: none !important/);
});
test("nobody at work turns thin as a coin", () => expect(css).not.toContain("scaleX(0.15)"));
