// Whom the words in a search field mean, in which order people stand, and who
// stands in a short row of those who are at it.

import { STATES } from "./states.ts";
import type { Person } from "./people.ts";

const ALSO: Record<Person["status"], string> = {
  blocked: "blocked waiting รอ", working: "working busy ทำงาน", done: "done เสร็จ", idle: "idle ว่าง", unknown: "",
};

const plain = (words: string) => words.normalize("NFC").toLowerCase();

/** Every word must stand somewhere: name, team, folder, topic, computer, engine or state, in both languages. */
export function matches(person: Person, query: string): boolean {
  const wanted = plain(query).split(/\s+/).filter(Boolean), look = STATES[person.status];
  const state = person.agent ? [ALSO[person.status], look.en, look.th] : ["shell"];
  const hay = plain([person.folder, person.name, person.label, person.team, person.host, person.agent,
    person.topic, ...state].filter(Boolean).join(" "));
  return wanted.every(word => hay.includes(word));
}

/** Who waits first; within a state the newest change first, then by name so nobody jumps about. */
export function inOrder<P extends Person>(people: P[], since: (person: P) => number | undefined | null = p => p.since): P[] {
  return [...people].sort((a, b) =>
    STATES[a.status].order - STATES[b.status].order
    || (since(b) ?? 0) - (since(a) ?? 0)
    || a.title.localeCompare(b.title)
    || a.target.localeCompare(b.target));
}

const LINGER_MS = 20_000;

/** What front() remembers between two looks. Keep one for each row: `const memory = frontMemory()`. */
export interface FrontMemory { row: string[]; left: Map<string, number>; shown: Person[] }
export const frontMemory = (): FrontMemory => ({ row: [], left: new Map(), shown: [] });

/**
 * Only those at work or waiting. The newest comes in at the front and pushes the
 * others back; at most `max`, then "+3" (`more`; `moreWaiting` of them wait).
 * Whoever stops stays for 20 s, so look again within that time. While `held`, the
 * pointer is over the row, and nothing in it moves, comes or goes.
 */
export function front<P extends Person>(people: P[], max = 6, memory = frontMemory(), { now = Date.now(), held = false } = {}):
{ shown: P[]; more: number; moreWaiting: number } {
  const byTarget = new Map(people.map(person => [person.target, person]));
  const atIt = (person: P | undefined) => !!person?.agent && (person.status === "working" || person.status === "blocked");
  const stay = memory.row.filter(target => {
    if (atIt(byTarget.get(target))) { memory.left.delete(target); return true; }
    if (!byTarget.has(target)) { memory.left.delete(target); return false; }
    if (!memory.left.has(target)) memory.left.set(target, now);
    if (now - memory.left.get(target)! < LINGER_MS) return true;
    memory.left.delete(target);
    return false;
  });
  const known = new Set(stay);
  const fresh = people.filter(person => atIt(person) && !known.has(person.target))
    .sort((a, b) => (b.since ?? 0) - (a.since ?? 0) || a.target.localeCompare(b.target)).map(person => person.target);
  memory.row = [...fresh, ...stay];
  const shown = held ? (memory.shown as P[]).map(person => byTarget.get(person.target) ?? person)
    : memory.row.slice(0, max).map(target => byTarget.get(target)!);
  memory.shown = shown;
  const seen = new Set(shown.map(person => person.target));
  const rest = people.filter(person => atIt(person) && !seen.has(person.target));
  return { shown, more: rest.length, moreWaiting: rest.filter(person => person.status === "blocked").length };
}
