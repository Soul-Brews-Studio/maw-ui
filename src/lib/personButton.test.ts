import { expect, test } from "bun:test";
import { personButton, personLabel } from "./personButton";

const river = { name: "river-oracle", status: "waiting" as const };
const key = (key: string, own = true) => { const el = {}; let kept = false; return { e: { key, target: own ? el : {}, currentTarget: el, preventDefault() { kept = true; }, stopPropagation() {} } as never, kept: () => kept }; };

test("a person says name and state", () => {
  expect(personLabel(river)).toBe("river, waits for you");
  expect(personButton({ name: "Quill", status: "busy" })["aria-label"]).toBe("Quill, works");
});
test("Enter and Space open; other keys, and keys pressed on something inside, do not", () => {
  let opened = 0;
  const { onKeyDown } = personButton(river, () => { opened++; });
  for (const k of [key("Enter"), key(" ")]) { onKeyDown(k.e); expect(k.kept()).toBe(true); }
  for (const k of [key("a"), key("Tab"), key("Enter", false)]) { onKeyDown(k.e); expect(k.kept()).toBe(false); }
  expect(opened).toBe(2);
});
