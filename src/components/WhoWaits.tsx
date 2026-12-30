import { memo, useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../lib/api";
import { subscribeCapture } from "../lib/capturePoller";
import { agentColor } from "../lib/constants";
import { WAITS } from "../lib/paneState";
import { keys } from "../lib/say";
import { placeOf } from "../lib/sessionLabels";
import type { AgentState, AskItem } from "../lib/types";
import { answer, says } from "../kit/answer.ts";
import { canPress } from "../kit/people.ts";
import { gist, pressable, type Gist } from "../kit/screen.ts";

export const whoWaits = (agents: AgentState[]): AgentState[] => agents.filter(a => a.status === "waiting");

/** Everything the inbox holds: who waits by the server's word, and what the feed told about anybody else. */
export const openAsks = (asks: AskItem[], agents: AgentState[]): AskItem[] => {
  const waiting = new Set(whoWaits(agents).map(a => a.target));
  return asks.filter(a => !a.dismissed && !waiting.has(a.target));
};

const look = async (target: string): Promise<string> => {
  const response = await apiFetch(`/api/capture?target=${encodeURIComponent(target)}`);
  if (!response.ok) throw Object.assign(new Error("capture"), { status: response.status });
  return (await response.json()).content ?? "";
};

/** One who waits: the question that stands on the screen, and its answers as buttons. */
const WaitCard = memo(function WaitCard({ agent, send, onOpen }: { agent: AgentState; send: (msg: object) => void; onOpen?: (agent: AgentState) => void }) {
  const [now, setNow] = useState<Gist | null>(null);
  const [note, setNote] = useState("");
  const [pressed, setPressed] = useState("");
  const mark = useRef<string | undefined>(undefined);
  const name = agent.name.replace(/-oracle$/, "").replace(/-/g, " ");
  const accent = agentColor(agent.name);

  useEffect(() => subscribeCapture(agent.target, text => {
    const next = gist(text);
    // a new question of the same agent: what was said about the last one is over
    if (next.ask?.mark !== mark.current) { mark.current = next.ask?.mark; setPressed(""); }
    setNow(next);
  }, 2000), [agent.target]);

  const ask = now?.ask;
  const answers = ask && canPress({ agent: agent.agent ?? null, readOnly: false }) ? pressable(ask) : [];

  const press = useCallback(async (digit: string) => {
    setNote(""); setPressed(digit);
    const result = await answer({ target: agent.target, agent: agent.agent ?? null, readOnly: false }, ask, digit, {
      look,
      press: async (target, sign) => { send(keys(target, sign)); },
    });
    if (result.sent) return setNote(`Sent: ${result.words}`);
    setPressed("");
    if (result.screen !== undefined) setNow(gist(result.screen));
    setNote(says(result.code, name));
  }, [agent.target, agent.agent, ask, name, send]);

  return (
    <article className="rounded-xl p-4 border" style={{ background: "rgba(255,255,255,0.03)", borderColor: `${WAITS.color}40` }} aria-label={`${name} waits for you`}>
      <div className="flex items-center gap-2 mb-2">
        <span className="text-[13px] font-semibold truncate" style={{ color: accent }}>{name}</span>
        <span className="text-[10px] font-mono text-white/40 truncate">{placeOf(agent)}</span>
        {onOpen && (
          <button className="ml-auto px-2.5 py-1.5 rounded-lg text-xs text-white/60 hover:text-white bg-white/[0.06] flex-shrink-0" onClick={() => onOpen(agent)}>
            Open
          </button>
        )}
      </div>
      {ask?.about && <p className="text-[12px] font-mono text-white/60 mb-1 whitespace-pre-wrap break-words line-clamp-4">{ask.about}</p>}
      <p className="text-[14px] text-white/90 mb-3 leading-relaxed break-words">
        {ask ? ask.question || "A question whose beginning is not on the screen" : now ? "Waits for you. The question cannot be read here." : "Looking at the screen…"}
      </p>
      {answers.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          {answers.map(o => (
            <button key={o.n} disabled={!!pressed} onClick={() => press(o.n)}
              className="flex items-baseline gap-2.5 min-h-11 px-3 py-2 rounded-lg text-left text-[13px] text-white/90 bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-40 disabled:cursor-default transition-colors">
              <span className="font-mono font-bold" style={{ color: WAITS.color }}>{o.n}</span>
              <span className="break-words min-w-0">{o.words}</span>
            </button>
          ))}
        </div>
      ) : ask && (
        <p className="text-[12px] text-white/50">
          {ask.boxes ? "Several may be ticked here, so one press cannot answer it. Open it." : "One press cannot answer this. Open it."}
        </p>
      )}
      {note && <p role="status" className="text-[12px] text-amber-300 mt-2">{note}</p>}
    </article>
  );
});

export function WhoWaits({ agents, send, onOpen }: { agents: AgentState[]; send: (msg: object) => void; onOpen?: (agent: AgentState) => void }) {
  return <>{whoWaits(agents).map(a => <WaitCard key={a.target} agent={a} send={send} onOpen={onOpen} />)}</>;
}
