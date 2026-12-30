import { memo } from "react";
import type { AgentState, AgentEvent } from "../lib/types";
import { WAITS, COLOR, INK } from "../lib/paneState";

interface BottomStatsProps {
  agents: AgentState[];
  eventLog?: AgentEvent[];
}

export const BottomStats = memo(function BottomStats({ agents }: BottomStatsProps) {
  const busyCount = agents.filter((a) => a.status === "busy").length;
  const readyCount = agents.filter((a) => a.status === "ready").length;
  const waitCount = agents.filter((a) => a.status === "waiting").length;
  const idleCount = agents.filter((a) => a.status === "idle").length;

  return (
    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-6 px-6 py-2 rounded-xl bg-black/40 backdrop-blur border border-white/[0.04]">
      {waitCount > 0 && (
        <span className="flex items-center gap-1.5" style={{ color: WAITS.color }}>
          <span className="w-2 h-2 rounded-full" style={{ background: WAITS.color }} />
          <strong className="text-xs">{waitCount}</strong>
          <span className="text-[10px]">{waitCount === 1 ? "waits" : "wait"} for you</span>
        </span>
      )}
      <span className="flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full" style={{ background: COLOR.busy }} />
        <strong className="text-xs" style={{ color: INK.busy }}>{busyCount}</strong>
        <span className="text-[10px] text-white/50">busy</span>
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full" style={{ background: COLOR.ready }} />
        <strong className="text-xs" style={{ color: INK.ready }}>{readyCount}</strong>
        <span className="text-[10px] text-white/50">ready</span>
      </span>
      <span className="flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-white/30" />
        <strong className="text-white/50 text-xs">{idleCount}</strong>
        <span className="text-[10px] text-white/50">idle</span>
      </span>
      <div className="w-24 h-1.5 bg-white/10 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{
            width: `${Math.min(100, (busyCount / Math.max(1, agents.length)) * 100)}%`,
            background: COLOR.busy,
          }}
        />
      </div>
    </div>
  );
});
