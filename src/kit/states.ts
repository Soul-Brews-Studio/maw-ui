// The states of an agent: their order, their words, their colours. The same on every page.
// The colours are marks (a lamp, a tick, a lantern), not the colour of small words on white.

export type State = "blocked" | "working" | "done" | "idle" | "unknown";
export type Lang = "en" | "th";

export interface StateLook {
  order: number;
  en: string; th: string;
  /** Short enough for a column. */
  tag: { en: string; th: string };
  light: string; dark: string;
}

export const STATES: Record<State, StateLook> = {
  blocked: { order: 0, en: "waits for you", th: "รอคุณ", tag: { en: "waits", th: "รอคุณ" }, light: "#D9480F", dark: "#FF7A2F" },
  working: { order: 1, en: "works", th: "กำลังทำ", tag: { en: "works", th: "กำลังทำ" }, light: "#E0A12C", dark: "#E5B454" },
  done: { order: 2, en: "finished", th: "เสร็จแล้ว", tag: { en: "finished", th: "เสร็จแล้ว" }, light: "#2C9AA6", dark: "#5CC3CE" },
  idle: { order: 3, en: "free", th: "ว่าง", tag: { en: "free", th: "ว่าง" }, light: "#CFCECA", dark: "#4A4A4A" },
  // No answer: grey, with the time of the last word, never drawn as if alive.
  unknown: { order: 4, en: "no word", th: "ไม่มีข่าว", tag: { en: "no word", th: "ไม่มีข่าว" }, light: "#9A9A98", dark: "#77777A" },
};

/** Any word a server may send becomes one of the five; one we do not know is no word. */
export const stateOf = (value: unknown): State =>
  typeof value === "string" && Object.hasOwn(STATES, value) ? value as State : "unknown";

/** "no word since 04:31", for whoever does not answer any more. `last` in milliseconds. */
export function noWord(last: number | null | undefined, lang: Lang = "en"): string {
  if (!last) return STATES.unknown[lang];
  const at = new Date(last), two = (n: number) => String(n).padStart(2, "0");
  return `${STATES.unknown[lang]}${lang === "th" ? "ตั้งแต่ " : " since "}${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** { "--state-blocked": "#FF7A2F", … } */
export const stateVars = (theme: "light" | "dark"): Record<string, string> =>
  Object.fromEntries(Object.entries(STATES).map(([state, look]) => [`--state-${state}`, look[theme]]));

/** The same as a style sheet: light, dark by the system, and fixed by data-theme on <html>. */
export function stateCSS(): string {
  const body = (theme: "light" | "dark") =>
    Object.entries(stateVars(theme)).map(([name, colour]) => `${name}:${colour}`).join(";");
  return `:root{${body("light")}}`
    + `@media (prefers-color-scheme:dark){:root{${body("dark")}}}`
    + `:root[data-theme="light"]{${body("light")}}:root[data-theme="dark"]{${body("dark")}}`;
}
