import type { Session } from "./types";

/**
 * What a person types, on its way to an agent. Two kinds of servers read the same message differently:
 *  - maw herdr serve types the text as it is, and presses Enter after it only with `force`. A key with `force`
 *    therefore gets an Enter behind it, and a line without it stays in the box.
 *  - older servers press Enter after a line by themselves; there `force` only overrules their guard for busy panes.
 * The first kind tells a state for every pane, so the list says which one a target belongs to.
 */
const states = new Map<string, string>();

export function rememberStates(sessions: readonly Session[]): void {
  states.clear();
  for (const s of sessions) for (const w of s.windows) if (typeof w.status === "string") states.set(`${s.name}:${w.index}`, w.status);
}

/** A question stands on the screen: words typed now would choose an answer, a single key is how one answers. */
export const asks = (target: string): boolean => states.get(target) === "blocked";
const DIGIT = /^[0-9]$/;
export const isAnswer = (text: string): boolean => DIGIT.test(text.trim());
/** "/recap" and "exit" are words, Esc and Tab are keys: a question offers no button that types words into it. */
export const hasWords = (text: string): boolean => /[a-z]\r$/i.test(text);
/** Words for somebody who waits for an answer must not be sent. */
export const holdsBack = (target: string, text: string): boolean => asks(target) && !!text.trim() && !isAnswer(text);

export interface SendMessage { type: "send"; target: string; text: string; force?: true }

/** One line, and Enter. Somebody who asks gets the bare digit: the answer needs no Enter, and one would answer the next question too. */
export function line(target: string, text: string, force = false): SendMessage {
  if (!states.has(target)) return { type: "send", target, text, ...(force ? { force: true } : {}) };
  const body = text.replace(/[\r\n]+$/, "");
  if (!body) return { type: "send", target, text: "\r" };
  return asks(target) && isAnswer(body) ? { type: "send", target, text: body.trim() } : { type: "send", target, text: body, force: true };
}

/** Keys, just as they are. A shortcut such as "/recap" with its Enter is a line. */
export function keys(target: string, text: string, force = false): SendMessage {
  if (!states.has(target)) return { type: "send", target, text, ...(force ? { force: true } : {}) };
  return /[^\r\n][\r\n]+$/.test(text) ? line(target, text) : { type: "send", target, text };
}

/** A reply in the inbox or a row: older servers get the line and its Enter one after the other, as before. */
export function reply(send: (msg: object) => void, target: string, text: string): void {
  send(line(target, text));
  if (!states.has(target)) setTimeout(() => send({ type: "send", target, text: "\r" }), 50);
}
