// One answer to one question: look again, compare, send one digit and nothing
// after it. The page brings the two hands, `look` and `press`; this holds the rule.

import { canPress, type Person } from "./people.ts";
import { pressable, readAsk, sameAsk, type Ask } from "./screen.ts";
import type { Lang } from "./states.ts";

export interface Hands {
  /** The whole screen as it is now: GET /api/capture?target=… */
  look: (target: string) => Promise<string>;
  /** One sign into the pane, without Enter: {type:"send",target,text:digit} on the open socket. */
  press: (target: string, digit: string) => Promise<void>;
}

export type Answered =
  | { sent: true; words: string }
  /** `screen`: what stands there now, when that is why nothing was sent. Show it. */
  | { sent: false; code: string; screen?: string };

const pressing = new Set<string>();

/** `shown` is the question the person had in front of the eyes, not one read afresh. */
export async function answer(person: Pick<Person, "target" | "agent" | "readOnly">, shown: Ask | undefined,
  digit: string, hands: Hands): Promise<Answered> {
  const { target } = person;
  if (!canPress(person)) return { sent: false, code: "not_from_here" };
  const option = shown && /^[1-9]$/.test(digit) ? pressable(shown).find(o => o.n === digit) : undefined;
  if (!option) return { sent: false, code: "no_such_answer" };
  if (pressing.has(target)) return { sent: false, code: "already_pressing" };
  pressing.add(target);
  try {
    // A digit that comes late lands in the input box, or answers the next question.
    const screen = await hands.look(target);
    if (!sameAsk(shown, readAsk(screen))) return { sent: false, code: "question_changed", screen };
    await hands.press(target, digit);
    return { sent: true, words: option.words };
  } catch (error) {
    return { sent: false, code: codeOf(error) };
  } finally { pressing.delete(target); }
}

/** The word a server's refusal goes by: `code` of the error, its status 401, or its message. */
export function codeOf(error: unknown): string {
  const { code, status, message } = (error ?? {}) as { code?: unknown; status?: unknown; message?: unknown };
  if (status === 401) return "key_needed";
  return typeof code === "string" && code ? code : typeof message === "string" ? message : "";
}

type Sentence = (who: string) => [en: string, th: string];
const KEY: Sentence = () => ["This needs the key.", "ต้องใส่กุญแจก่อน"];
const GONE: Sentence = who => [`${who} is no longer there. Nothing was sent.`, `${who} ไม่อยู่ตรงนั้นแล้ว ยังไม่ได้ส่งอะไรไป`];

const SENTENCES: Record<string, Sentence> = {
  key_needed: KEY,
  operator_token_required_for_writes: KEY,
  target_changed: GONE,
  target_not_found: GONE,
  target_blocked: who => [`${who} waits for an answer to its question. Answer that first.`, `${who} รอคำตอบอยู่ ตอบคำถามนั้นก่อน`],
  composer_not_empty: who => [`Somebody has begun to type to ${who}. Nothing was sent.`, `มีคนกำลังพิมพ์ถึง ${who} อยู่ ยังไม่ได้ส่งอะไรไป`],
  target_not_agent: who => [`${who} is a shell, not an agent. Nothing was sent.`, `${who} เป็นเชลล์ ไม่ใช่เอเจนต์ ยังไม่ได้ส่งอะไรไป`],
  question_changed: who => [`${who} no longer asks that. Nothing was sent.`, `${who} ไม่ได้ถามข้อนี้แล้ว ยังไม่ได้ส่งอะไรไป`],
  not_from_here: who => [`${who} cannot be answered from here. Nothing was sent.`, `ตอบ ${who} จากหน้านี้ไม่ได้ ยังไม่ได้ส่งอะไรไป`],
  no_such_answer: who => [`One press cannot answer that for ${who}. Nothing was sent.`, `กดครั้งเดียวตอบข้อนี้ของ ${who} ไม่ได้ ยังไม่ได้ส่งอะไรไป`],
  already_pressing: who => [`An answer to ${who} is already on its way.`, `คำตอบกำลังไปถึง ${who} อยู่`],
  line_closed: () => ["The line to the server is not open. Nothing was sent.", "ยังต่อกับเซิร์ฟเวอร์ไม่ได้ ยังไม่ได้ส่งอะไรไป"],
  no_reply: who => [`The server did not say whether it reached ${who}. Look before you press again.`, `เซิร์ฟเวอร์ไม่ได้บอกว่าถึง ${who} หรือไม่ ดูหน้าจอก่อนกดซ้ำ`],
};

/** Why it was not taken, in a sentence one can act on. */
export function says(code: string, who: string, lang: Lang = "en"): string {
  const sentence = Object.hasOwn(SENTENCES, code) ? SENTENCES[code](who)
    : [`The server did not take it for ${who}.`, `เซิร์ฟเวอร์ไม่รับคำสั่งนี้สำหรับ ${who}`];
  return sentence[lang === "th" ? 1 : 0];
}
