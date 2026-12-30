// What a terminal says in one line, read out of the lines the server streams
// anyway: what somebody does, since when, and what they ask.
//
// The shapes come from the real Claude Code (2.1.358). A question looks like
//
//   ────────────────────────────
//     Ask · Cover
//
//     Which of the three covers shall it be?
//     ❯ 1. The blue one
//          Calm, reads well from far away.
//       2. The orange one
//     ↑/↓ to navigate · enter to select · esc to cancel

// It says what a terminal shows, never what state somebody is in: that comes
// from the server's `status` alone.

import type { Lang } from "./states.ts";

/** An answer. `n` is its digit; empty when the list has none and is walked with the arrows. */
export interface Option { n: string; words: string }

export interface Ask {
  question: string;
  /** What stands above the question: the command to allow, the header of the question. */
  about: string;
  options: Option[];
  /** Boxes to tick: a digit only ticks one, so it cannot be answered with one press. */
  boxes: boolean;
  /**
   * False when its beginning lies above the lines we were given: the first
   * answers, or the command that "Do you want to proceed?" is about. The rule
   * that Claude Code draws over every question is the proof that nothing is missing.
   */
  whole: boolean;
  /**
   * A fingerprint of the words before secrets were masked. Two commands that
   * differ only in a masked key look the same, and are not.
   */
  mark: string;
}

export interface Gist {
  line: string; time?: string; ask?: Ask;
  /** The command, when the question says nothing without it; it stands in the line too. */
  about?: string;
}

const RULE = /^\s*─{8,}/;
const DASHES = /^\s*╌{8,}/;
const OPTION = /^(\s*(?:[❯›>]\s*)?)(\d)\.\s+(\S.*?)\s*$/;
const BOX = /^\[[^\]]?\]\s*/;
const HINT = /\besc to (cancel|exit|go back)\b|\benter to (select|confirm)\b|\bto navigate\b/i;
const SPINNER = /^\s*[✻✽✶✳✢·*●⏺]\s+(.+?)…\s*\(((?:\d+[dhms]\s*)+)/;
const ENDED = /^\s*[✻✽✶✳✢·*●⏺]\s+\S+ for .*?\bdone (\d{1,2}):(\d{2})\s*([AP]M)?/i;
const SAID = /^\s*[⏺●•]\s+(\S.*?)\s*$/;
/** Claude Code draws a bar before each line that it quotes. */
const BAR = /^\s*│ ?/;
/** The clock of a question that ends by itself: "… block this request in 1:59, to …". */
const CLOCK = /(automatically\s+block\s+this\s+request)\s+in\s+[\d:]+[hms]?/g;
/** An answer that opens a text field: the digit alone does not answer. */
const OWN_WORDS = /^type something\b/i;

/** The same screen a second later is the same screen: a running clock is no news. */
export const still = (text: string) => text.replace(CLOCK, "$1 soon");

const ANSI = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])|\x9b[0-?]*[ -/]*[@-~]/g;
const CONTROL = /[\x00-\x08\x0b-\x1f\x7f]/g;
const HIDDEN = "[hidden]";

/** Colours and control signs off; the words stay as they are. */
export const plainText = (text: string) => text.replace(ANSI, "").replace(CONTROL, "");

/** Common keys and passwords masked. The best we can, not a promise. */
export function mask(text: string): string {
  return text
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, HIDDEN)
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, `$1 ${HIDDEN}`)
    .replace(/([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+@/gi, `$1${HIDDEN}@`)
    .replace(/\b(?:sk|pk|rk)[-_][\w-]{12,}|\bgh[pousr]_\w{12,}|\bgithub_pat_\w{12,}|\bxox[a-z]-[\w-]{10,}|\bAKIA[A-Z0-9]{16}\b|\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*/g, HIDDEN)
    .replace(/((?:token|password|passwd|secret|api[_-]?key|access[_-]?key)["']?\s*(?:=|:)\s*["']?|--(?:token|password|secret|api-key)[ =]["']?)(?!\[hidden\])[^\s"'$]{4,}/gi, `$1${HIDDEN}`);
}

/** cyrb53: enough to tell two questions apart, and nobody reads a key out of it. */
function print(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

const indent = (line: string) => line.length - line.trimStart().length;

const ask = (question: string, about: string, options: Option[], boxes: boolean, whole: boolean): Ask => {
  question = still(question); about = still(about);
  return {
    question: mask(question), about: mask(about), boxes, whole,
    options: options.map(({ n, words }) => ({ n, words: mask(words) })),
    mark: print([about, question, ...options.map(o => o.n + o.words)].join("\n")),
  };
};

// paragraphs stay apart: "Bash command · Make a folder · mkdir made-up-folder"
const plain = (part: string[]) => part.map(line => (DASHES.test(line) ? "" : line.replace(BAR, "").trim())).join("\n")
  .split(/\n{2,}/).map(words => words.replace(/\n/g, " ").trim()).filter(Boolean).join(" · ");

/** "Trust this folder?": answers without digits, walked with the arrows. Shown, never pressed. */
function readList(lines: string[]): Ask | undefined {
  if (!HINT.test(lines.at(-1) ?? "")) return;
  const top = lines.findLastIndex(line => RULE.test(line));
  const at = lines.findLastIndex(line => /^\s*[❯›]\s+\S/.test(line));
  if (top < 0 || at < top) return;
  let first = at, end = at;
  while (first - 1 > top && lines[first - 1].trim()) first--;
  while (end + 1 < lines.length - 1 && lines[end + 1].trim()) end++;
  const said = plain(lines.slice(top + 1, first)).split(" · ");
  if (!said[0]) return;
  const options = lines.slice(first, end + 1).map(line => ({ n: "", words: line.replace(/^\s*[❯›]?\s*/, "").trim() }));
  return ask(said[0], said.slice(1).join(" · "), options, false, true);
}

export function readAsk(text: string): Ask | undefined {
  const lines = plainText(text).replace(/\s+$/, "").split("\n");
  const last = lines.findLastIndex(line => OPTION.test(line));
  if (last < 0) return readList(lines);
  // Below the last answer stand only its description and the hint. An input box
  // there means the numbers are an ordinary list in what somebody said.
  const below = lines.slice(last + 1);
  if (below.some(line => RULE.test(line) || /^\s*[❯›>](?!\s+(?:Submit|Next)\s*$)/.test(line))) return readList(lines);
  if (!below.some(line => HINT.test(line))) return;

  const options: Option[] = [];
  let boxes = false, first = last, want = 0;
  for (let i = last; i >= 0; i--) {
    const hit = OPTION.exec(lines[i]);
    if (hit && (want === 0 || Number(hit[2]) === want)) {
      if (BOX.test(hit[3])) boxes = true;
      options.unshift({ n: hit[2], words: hit[3].replace(BOX, "") });
      first = i;
      want = Number(hit[2]) - 1;
      if (want === 0) break;
    } else if (lines[i].trim() && !RULE.test(lines[i]) && indent(lines[i]) < 4) break;
  }
  const numbered = options[0].n === "1";

  let end = first - 1;
  while (numbered && end >= 0 && !lines[end].trim()) end--;
  let start = end;
  while (numbered && start > 0 && lines[start - 1].trim() && !RULE.test(lines[start - 1]) && !DASHES.test(lines[start - 1])) start--;
  const question = numbered && end >= 0 && !RULE.test(lines[end]) ? plain(lines.slice(start, end + 1)) : "";
  const top = lines.slice(0, Math.max(start, 0)).findLastIndex(line => RULE.test(line));
  return ask(question, top >= 0 ? plain(lines.slice(top + 1, start)) : "", options, boxes, numbered && top >= 0);
}

/** The answers one press can give. */
export const pressable = (ask: Ask): Option[] =>
  ask.boxes || !ask.whole ? [] : ask.options.filter(option => option.n && !OWN_WORDS.test(option.words));

/** Two screens show the same question when all of its words are the same. */
export const sameAsk = (a: Ask | undefined, b: Ask | undefined): boolean =>
  !!a && !!b && a.mark === b.mark;

/** What a step of Claude Code is in plain words: "Edit(pages/front.ts)" is "Editing front.ts". */
const EDIT = ["Editing", "กำลังแก้"], RUN = ["Running a command", "กำลังรันคำสั่ง"], SEARCH = ["Searching", "กำลังค้น"];
const PAGE = ["Reading a page", "กำลังอ่านหน้าเว็บ"], HELPERS = ["Directing helpers", "กำลังสั่งผู้ช่วย"];
const VERBS: Record<string, string[]> = {
  Read: ["Reading", "กำลังอ่าน"], Write: ["Writing", "กำลังเขียน"],
  Edit: EDIT, Update: EDIT, MultiEdit: EDIT, NotebookEdit: EDIT,
  Bash: RUN, BashOutput: ["Watching a command", "กำลังดูคำสั่งที่รันอยู่"],
  Grep: SEARCH, Search: SEARCH, Glob: ["Looking for files", "กำลังหาไฟล์"],
  Fetch: PAGE, WebFetch: PAGE, WebSearch: ["Searching the web", "กำลังค้นเว็บ"],
  Task: HELPERS, Agent: HELPERS, Workflow: ["Directing a team", "กำลังสั่งทีม"],
  TodoWrite: ["Planning", "กำลังวางแผน"], Skill: ["Using a skill", "กำลังใช้สกิล"],
};
const FILES = /^(Read|Edit|Update|MultiEdit|Write|NotebookEdit)$/;

function step(words: string, lang: Lang): string {
  const call = /^([A-Z][A-Za-z]+)\((.*?)\)?$/.exec(words), verb = call && Object.hasOwn(VERBS, call[1]) ? VERBS[call[1]] : null;
  if (!call || !verb) return words;
  const file = FILES.test(call[1]) ? call[2].split(/[/\\]/).at(-1)!.split(/[\s,]/)[0] : "";
  return [verb[lang === "th" ? 1 : 0], file].filter(Boolean).join(" ");
}

/** One line of what somebody does or asks, and since when. */
export function gist(text: string | undefined, now = new Date(), lang: Lang = "en"): Gist {
  if (!text) return { line: "" };
  const ask = readAsk(text);
  if (ask) {
    // "Do you want to proceed?" says nothing without the command it is about.
    const bare = !ask.question || /^do you want to (proceed|make this edit|continue)/i.test(ask.question);
    return bare && ask.about ? { line: `${ask.about} · ${ask.question}`, about: ask.about, ask } : { line: ask.question, ask };
  }
  const lines = plainText(text).replace(/\s+$/, "").split("\n");
  const said = lines.findLastIndex(line => SAID.test(line) && !SPINNER.test(line) && !ENDED.test(line));
  let words = "";
  if (said >= 0) {
    words = SAID.exec(lines[said])![1];
    // a sentence that was wrapped goes on, indented, on the next lines
    for (let i = said + 1; i < lines.length && /^\s{2,}[^\s⎿│]/.test(lines[i]) && words.length < 160; i++) words += ` ${lines[i].trim()}`;
    words = mask(step(words.replace(/ · \d+[hms]$/, ""), lang));
  }
  const spin = lines.map(line => SPINNER.exec(line)).findLast(hit => !!hit);
  if (spin) {
    // "Garnishing" is only a mood; "Editing pages/front.ts" is news
    return { line: spin[1].includes(" ") || !words ? mask(spin[1]) : words, time: short(seconds(spin[2])) };
  }
  const ended = lines.map(line => ENDED.exec(line)).findLast(hit => !!hit);
  if (!ended) return { line: words };
  const hour = ended[3] ? Number(ended[1]) % 12 + (/pm/i.test(ended[3]) ? 12 : 0) : Number(ended[1]);
  const ago = (now.getHours() * 60 + now.getMinutes() - hour * 60 - Number(ended[2]) + 1440) % 1440;
  return { line: words, time: short(ago * 60) };
}

const UNIT: Record<string, number> = { d: 86400, h: 3600, m: 60, s: 1 };
const seconds = (words: string) =>
  [...words.matchAll(/(\d+)([dhms])/g)].reduce((sum, [, n, unit]) => sum + Number(n) * UNIT[unit], 0);

export const short = (s: number): string =>
  s < 60 ? `${Math.max(0, Math.floor(s))}s` : s < 3600 ? `${Math.floor(s / 60)}m`
    : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
