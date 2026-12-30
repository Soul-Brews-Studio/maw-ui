import type { Session, Window } from "./types";

/** A pane nobody named is called after its agent ("claude") or its id ("wK:pQ"). */
const nameless = (w: Window): boolean => w.name === w.agent || /^w\w+:p\w+$/.test(w.name);
const key = (name: string): string => name.toLowerCase().replace(/-oracle$/, "");

/**
 * Everybody under a name one knows: the pane's own, else the last part of the room's ("demo-co/river-oracle" is
 * "river-oracle"), and a number for twins. Only agents of a server that tells who is one; tmux names stay as they are.
 */
export function withNames(sessions: Session[]): Session[] {
  const open = (w: Window) => !!w.agent && nameless(w);
  const taken = new Set(sessions.flatMap(s => s.windows.filter(w => !open(w)).map(w => key(w.name))));
  return sessions.map(s => {
    const room = s.label?.split("/").pop()?.trim();
    if (!room || !s.windows.some(open)) return s;
    return { ...s, windows: s.windows.map(w => {
      if (!open(w)) return w;
      let name = room;
      for (let n = 2; taken.has(key(name)); n++) name = `${room} ${n}`;
      taken.add(key(name));
      return { ...w, name };
    }) };
  });
}
