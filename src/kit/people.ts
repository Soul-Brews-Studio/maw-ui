// The server's answer (/api/sessions, or a push of the socket) made into people.
//
// Address of an agent: `session:window`. Conversation: `id`. Never act on a row
// number or a name. Fields are only ever added: whatever an older server leaves
// out is null here, and every page works without it.

import { stateOf, type State } from "./states.ts";

export interface RawWindow {
  index: number; name: string; active?: boolean;
  cwd?: string; status?: string; agent?: string;
  id?: string; topic?: string; since?: number; readOnly?: boolean;
}
export interface RawSession {
  name: string; windows?: RawWindow[]; source?: string;
  label?: string; host?: string; readOnly?: boolean;
}

export interface Person {
  /** The address, the same string on every page and in `who=`. */
  target: string;
  session: string;
  window: number;
  name: string;
  /** The engine it runs on; null: a shell, not a person. */
  agent: string | null;
  folder: string | null;
  cwd: string | null;
  /** From the server's `status` and nothing else. */
  status: State;
  active: boolean;
  /** What a person calls it: its own name, else the space of the label, else the folder. */
  title: string;
  /** Tells those with the same title apart: its topic, else a number. Null when the title is enough. */
  twin: string | null;
  label: string | null;
  team: string | null;
  /** The computer it lives on, when that is not the one the server runs on. */
  host: string | null;
  topic: string | null;
  /** When its state last changed, in seconds. */
  since: number | null;
  /** The conversation, for a link into Oracle Desk. */
  id: string | null;
  /** It may be looked at, but not typed to. */
  readOnly: boolean;
}

const words = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/** "http://mba" and "mba" are the computer mba; "local" is the server's own. */
function hostOf(session: RawSession): string | null {
  const name = words(session.host) ?? words(session.source);
  return !name || name === "local" ? null : name.replace(/^https?:\/\//, "");
}

/**
 * The folder is what a person recognises. Session names arrive base64url-encoded
 * from herdr; a worktree keeps its slug, which is the useful half.
 */
const folderOf = (cwd: string | null): string | null => cwd?.replace(/\/+$/, "").split("/").pop() || null;

export function toPeople(sessions: RawSession[]): Person[] {
  return tellApart(sessions.flatMap(session => {
    // the server writes "team/space"; the space is nearly always the folder again
    const label = words(session.label), slash = label?.indexOf("/") ?? -1;
    return (session.windows ?? []).map((window): Person => {
      const cwd = words(window.cwd), folder = folderOf(cwd), engine = words(window.agent), name = words(window.name) ?? "";
      // the engine or the code of the pane is no name
      const bare = !name || name === engine || /^\w+:p\w+$/.test(name), space = label?.slice(slash + 1).trim();
      return {
        target: `${session.name}:${window.index}`, session: session.name, window: window.index,
        name: bare ? "" : name, agent: engine, folder, cwd,
        status: stateOf(window.status), active: !!window.active,
        title: (bare ? "" : name) || space || folder || engine || "shell", twin: null,
        label: label && slash >= 0 ? label.slice(slash + 1) : label,
        team: label && slash > 0 ? label.slice(0, slash) : null,
        host: hostOf(session), topic: words(window.topic),
        since: typeof window.since === "number" ? window.since : null,
        id: words(window.id), readOnly: !!(window.readOnly ?? session.readOnly),
      };
    });
  }));
}

/** Of several with one title each gets its topic, when no other has the same; else the second is "2". */
function tellApart(people: Person[]): Person[] {
  const same = new Map<string, Person[]>();
  // a shell beside its agent is no twin of it
  for (const person of people) {
    const key = `${person.agent ? "agent" : "shell"} ${person.title}`;
    same.set(key, [...same.get(key) ?? [], person]);
  }
  for (const twins of same.values()) {
    if (twins.length < 2) continue;
    // by address, so that a number does not wander when the server lists them in another order
    twins.sort((a, b) => a.session.localeCompare(b.session) || a.window - b.window);
    twins.forEach((person, i) => {
      const own = person.topic && !twins.some(other => other !== person && other.topic === person.topic);
      person.twin = own ? person.topic : i ? String(i + 1) : null;
    });
  }
  return people;
}

/** A shell has nobody in it. */
export const isShell = (person: Pick<Person, "agent">): boolean => !person.agent;

/** Digits were tried with Claude Code only, so only Claude gets them. */
export const canPress = (person: Pick<Person, "agent" | "readOnly">): boolean =>
  !person.readOnly && /claude/i.test(person.agent ?? "");

/**
 * Opens that very chat in Oracle Desk, or Oracle One; both know a conversation as
 * "s:" and its id. Null when the server gave no conversation.
 */
export const deskLink = (person: Pick<Person, "id">, app: "oracle-desk" | "oracle-one" = "oracle-desk"): string | null =>
  person.id && /^[\w-]{1,128}$/.test(person.id) ? `${app}://chat/${encodeURIComponent(`s:${person.id}`)}` : null;

export interface Face { letters: string; colour: string }

/**
 * A face for whoever has no picture: one colour for one name, on every page and
 * every computer, dull enough that nobody takes it for a state. White letters
 * read on all of them. One letter of a Thai name, for two make another word.
 */
export function face(person: Pick<Person, "title">): Face {
  const name = person.title.normalize("NFC").toLowerCase().replace(/[-_ ]oracle\b/, "");
  let hash = 2166136261;
  for (const sign of name) hash = Math.imul(hash ^ sign.codePointAt(0)!, 16777619);
  const parts = name.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  // a Thai vowel that is written first is no first letter: แม่บ้าน is ม
  const first = (part: string | undefined) => part?.replace(/^[เ-ไ]/, "").match(/[\p{L}\p{N}]/u)?.[0] ?? "";
  const one = first(parts[0]), letters = /[฀-๿]/.test(one) ? one : one + first(parts.slice(1).find(part => !/^[฀-๿]/.test(part)));
  return { letters: letters.toUpperCase() || "?", colour: `hsl(${(hash >>> 0) % 360} 28% 36%)` };
}
