import { create } from "zustand";
import { persist, createJSONStorage, type StateStorage } from "zustand/middleware";
import { apiFetch, hasOperatorCredential, subscribeOperatorCredential } from "./api";

export interface RecentEntry {
  name: string;
  session: string;
  target: string;
  lastBusy: number;
}

import type { AskItem, BoardItem, BoardField, ScanResult, ScanMineResult, TimelineItem, PulseBoard, TaskActivity, TaskLogSummary, Project, ProjectTask } from "./types";

export interface DispatchStatus {
  step: "routing" | "done" | "error";
  oracle?: string;
  oracleName?: string;
  target?: string;
  message?: string;
  error?: string;
  task?: string;
  ts: number;
}

interface FleetStore {
  // Recently active: target → agent metadata + timestamp
  recentMap: Record<string, RecentEntry>;
  markBusy: (agents: { target: string; name: string; session: string }[], at?: number) => void;
  pruneRecent: () => void;

  // Slept agents (Ctrl+C'd from UI — grey + collapsed until wake/busy)
  sleptTargets: string[];
  markSlept: (target: string) => void;
  clearSlept: (target: string) => void;

  // UI preferences
  sortMode: "active" | "name";
  setSortMode: (mode: "active" | "name") => void;
  grouped: boolean;
  toggleGrouped: () => void;
  density: "cozy" | "compact";
  toggleDensity: () => void;
  collapsed: string[];
  toggleCollapsed: (key: string) => void;
  muted: boolean;
  toggleMuted: () => void;
  stageMode: "stage" | "pitch";
  toggleStageMode: () => void;

  // Route persistence
  lastView: string;
  setLastView: (view: string) => void;

  // Dispatch log (BoB task routing)
  dispatchLog: DispatchStatus[];
  addDispatchStatus: (status: Omit<DispatchStatus, "ts">) => void;

  // Inbox asks
  asks: AskItem[];
  addAsk: (ask: Omit<AskItem, "id" | "ts">) => void;
  dismissAsk: (id: string) => void;
  dismissByOracle: (oracle: string) => void;
  dismissByTarget: (target: string) => void;

  // Board state (non-persisted)
  boardItems: BoardItem[];
  boardFields: BoardField[];
  boardLoading: boolean;
  boardFilter: string;
  boardSubView: "board" | "timeline" | "scan" | "activity" | "pulse" | "projects";
  scanResults: ScanResult[];
  scanMineResults: ScanMineResult[];
  timelineData: TimelineItem[];
  setBoardItems: (items: BoardItem[]) => void;
  setBoardFields: (fields: BoardField[]) => void;
  setBoardLoading: (loading: boolean) => void;
  setBoardFilter: (filter: string) => void;
  setBoardSubView: (view: "board" | "timeline" | "scan" | "activity" | "pulse" | "projects") => void;
  setScanResults: (results: ScanResult[]) => void;
  setScanMineResults: (results: ScanMineResult[]) => void;
  setTimelineData: (data: TimelineItem[]) => void;

  // Pulse state (non-persisted)
  pulseBoard: PulseBoard | null;
  setPulseBoard: (data: PulseBoard) => void;

  // Task log state (non-persisted)
  selectedTaskId: string | null;
  setSelectedTaskId: (id: string | null) => void;
  taskActivities: TaskActivity[];
  setTaskActivities: (activities: TaskActivity[]) => void;
  addTaskActivity: (activity: TaskActivity) => void;
  taskLogSummaries: Record<string, TaskLogSummary>;
  setTaskLogSummaries: (summaries: Record<string, TaskLogSummary>) => void;

  // Project state (non-persisted)
  projectBoardProjects: (Project & { enrichedTasks: (ProjectTask & { boardItem?: BoardItem })[] })[];
  projectBoardUnassigned: BoardItem[];
  projectBoardFields: BoardField[];
  setProjectBoard: (data: { projects: any[]; unassigned: BoardItem[]; fields?: BoardField[] }) => void;

  // Supervisor state (non-persisted)
  supervisorTracked: any[];
  setSupervisorTracked: (tracked: any[]) => void;
}

const RECENT_TTL = 30 * 60 * 1000; // 30 minutes

// --- Hybrid storage: localStorage for instant hydration + server for cross-device sync ---

let writeTimer: ReturnType<typeof setTimeout> | null = null;
let pendingWrite: string | null = null;
let lastServerWrite: string | null = null;
let syncActive = false;
let syncController: AbortController | null = null;

function flushWrite() {
  if (!syncActive || pendingWrite === null) return;
  const body = pendingWrite;
  pendingWrite = null;
  apiFetch(`/api/ui-state`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body, signal: syncController?.signal,
  }).catch(() => {}); // fire-and-forget
}

let lastSyncTime = 0;
const SYNC_INTERVAL = 5_000;

/** Sync server state into localStorage, then rehydrate Zustand. */
function syncFromServer(name: string) {
  if (!syncActive) return;
  const controller = syncController;
  // Hidden tabs don't need cross-device updates — resync on return
  if (typeof document !== "undefined" && document.hidden) return;
  const now = Date.now();
  if (now - lastSyncTime < SYNC_INTERVAL) return;
  lastSyncTime = now;
  apiFetch("/api/ui-state", { signal: controller?.signal }).then(async (res) => {
    if (!syncActive || syncController !== controller) return;
    if (!res.ok) return;
    const data = await res.json();
    if (!data || Object.keys(data).length === 0) return;
    const existing = localStorage.getItem(name);
    const parsed = existing ? (() => { try { return JSON.parse(existing); } catch { return null; } })() : null;
    // recentMap is localStorage-only (never POSTed) — compare and merge
    // without it, or every sync would look like a diff and wipe it
    const { recentMap: localRecent, ...localState } = parsed?.state ?? {};
    const { recentMap: _serverRecent, ...serverState } = data;
    if (JSON.stringify(serverState) !== JSON.stringify(localState)) {
      const ver = parsed?.version ?? 3;
      localStorage.setItem(name, JSON.stringify({ state: { ...serverState, recentMap: localRecent }, version: ver }));
      useFleetStore.persist.rehydrate();
    }
  }).catch(() => {});
}

let syncScheduled = false;

const hybridStorage: StateStorage = {
  getItem: (name) => {
    // Return localStorage synchronously → instant hydration
    // Then background-sync from server for cross-device updates (debounced:
    // getItem() fires on every store read, so without this flag a single
    // render cycle can queue hundreds of redundant setTimeout calls — #67)
    if (syncActive && !syncScheduled) {
      syncScheduled = true;
      setTimeout(() => { syncScheduled = false; syncFromServer(name); }, 0);
    }
    return localStorage.getItem(name);
  },
  setItem: (name, value) => {
    // Write to localStorage immediately (instant on next refresh)
    localStorage.setItem(name, value);
    if (!syncActive) return;
    // Debounced write to server (cross-device sync). recentMap churns on
    // every feed event, which kept this debounce permanently hot (1 POST/s
    // per tab on a busy fleet) — compare/send the state WITHOUT recentMap
    // and skip the POST when nothing else changed. recentMap stays
    // localStorage-only.
    try {
      const { state } = JSON.parse(value);
      const { recentMap: _recentMap, ...serverState } = state;
      const body = JSON.stringify(serverState);
      if (body === lastServerWrite) return;
      lastServerWrite = body;
      pendingWrite = body;
      if (writeTimer) clearTimeout(writeTimer);
      writeTimer = setTimeout(flushWrite, 1000);
    } catch {}
  },
  removeItem: (name) => {
    localStorage.removeItem(name);
    if (!syncActive) return;
    apiFetch(`/api/ui-state`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}", signal: syncController?.signal,
    }).catch(() => {});
  },
};

// --- Asks persistence (separate from ui-state) ---
let askSaveTimer: ReturnType<typeof setTimeout> | null = null;
function persistAsks(asks: AskItem[]) {
  if (!syncActive) return;
  if (askSaveTimer) clearTimeout(askSaveTimer);
  askSaveTimer = setTimeout(() => {
    apiFetch(`/api/asks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(asks), signal: syncController?.signal,
    }).catch(() => {});
  }, 1000);
}

export const useFleetStore = create<FleetStore>()(
  persist(
    (set, get) => ({
      recentMap: {},
      markBusy: (agents, at) => set((s) => {
        const ts = at ?? Date.now();
        const next = { ...s.recentMap };
        let changed = false;
        for (const a of agents) {
          const prev = next[a.target];
          // Only update if new timestamp is more recent
          if (!prev || prev.lastBusy < ts || prev.name !== a.name || prev.session !== a.session) {
            next[a.target] = { name: a.name, session: a.session, target: a.target, lastBusy: ts };
            changed = true;
          }
        }
        return changed ? { recentMap: next } : s;
      }),
      pruneRecent: () => set((s) => {
        const now = Date.now();
        const next: Record<string, RecentEntry> = {};
        let changed = false;
        for (const [k, v] of Object.entries(s.recentMap)) {
          if (now - v.lastBusy < RECENT_TTL) next[k] = v;
          else changed = true;
        }
        return changed ? { recentMap: next } : s;
      }),

      sleptTargets: [],
      markSlept: (target) => set((s) => ({
        sleptTargets: s.sleptTargets.includes(target) ? s.sleptTargets : [...s.sleptTargets, target],
      })),
      clearSlept: (target) => set((s) => ({
        sleptTargets: s.sleptTargets.filter(t => t !== target),
      })),

      sortMode: "active",
      setSortMode: (mode) => set({ sortMode: mode }),
      grouped: true,
      toggleGrouped: () => set((s) => ({ grouped: !s.grouped })),
      density: "cozy",
      toggleDensity: () => set((s) => ({ density: s.density === "cozy" ? "compact" : "cozy" })),
      collapsed: [],
      toggleCollapsed: (key) => set((s) => ({
        collapsed: s.collapsed.includes(key)
          ? s.collapsed.filter(k => k !== key)
          : [...s.collapsed, key],
      })),
      muted: false,
      toggleMuted: () => set((s) => ({ muted: !s.muted })),
      stageMode: "stage",
      toggleStageMode: () => set((s) => ({ stageMode: s.stageMode === "pitch" ? "stage" : "pitch" })),

      lastView: "mission",
      setLastView: (view) => set({ lastView: view }),

      // Dispatch log
      dispatchLog: [],
      addDispatchStatus: (status) => set((s) => {
        const entry: DispatchStatus = { ...status, ts: Date.now() };
        const next = [...s.dispatchLog, entry].slice(-20);
        return { dispatchLog: next };
      }),

      // Inbox asks
      asks: [],
      addAsk: (ask) => set((s) => {
        const existing = s.asks.find((a) => !a.dismissed && (ask.target && a.target ? a.target === ask.target : a.oracle === ask.oracle));
        if (existing) {
          // Update message if new one is longer (Stop event has the real question)
          if (ask.message.length > existing.message.length) {
            const next = s.asks.map((a) => a.id === existing.id ? { ...a, message: ask.message, type: ask.type } : a);
            persistAsks(next);
            return { asks: next };
          }
          return s;
        }
        const item: AskItem = { ...ask, id: `${ask.target || ask.oracle}-${Date.now()}`, ts: Date.now() };
        const next = [item, ...s.asks].slice(0, 50);
        persistAsks(next);
        return { asks: next };
      }),
      dismissAsk: (id) => set((s) => {
        const next = s.asks.map((a) => (a.id === id ? { ...a, dismissed: true } : a));
        persistAsks(next);
        return { asks: next };
      }),
      dismissByOracle: (oracle) => set((s) => {
        const hasPending = s.asks.some((a) => a.oracle === oracle && !a.dismissed);
        if (!hasPending) return s;
        const next = s.asks.map((a) => (a.oracle === oracle && !a.dismissed ? { ...a, dismissed: true } : a));
        persistAsks(next);
        return { asks: next };
      }),

      dismissByTarget: (target) => set((s) => {
        if (!s.asks.some((a) => a.target === target && !a.dismissed)) return s;
        const next = s.asks.map((a) => (a.target === target && !a.dismissed ? { ...a, dismissed: true } : a));
        persistAsks(next);
        return { asks: next };
      }),

      // Board state (non-persisted)
      boardItems: [],
      boardFields: [],
      boardLoading: false,
      boardFilter: "",
      boardSubView: "board",
      scanResults: [],
      scanMineResults: [],
      timelineData: [],
      setBoardItems: (items) => set({ boardItems: items }),
      setBoardFields: (fields) => set({ boardFields: fields }),
      setBoardLoading: (loading) => set({ boardLoading: loading }),
      setBoardFilter: (filter) => set({ boardFilter: filter }),
      setBoardSubView: (view) => set({ boardSubView: view }),
      setScanResults: (results) => set({ scanResults: results }),
      setScanMineResults: (results) => set({ scanMineResults: results }),
      setTimelineData: (data) => set({ timelineData: data }),

      // Pulse state
      pulseBoard: null,
      setPulseBoard: (data) => set({ pulseBoard: data }),

      // Task log state
      selectedTaskId: null,
      setSelectedTaskId: (id) => set({ selectedTaskId: id }),
      taskActivities: [],
      setTaskActivities: (activities) => set({ taskActivities: activities }),
      addTaskActivity: (activity) => set((s) => ({
        taskActivities: s.selectedTaskId === activity.taskId
          ? [...s.taskActivities, activity]
          : s.taskActivities,
      })),
      taskLogSummaries: {},
      setTaskLogSummaries: (summaries) => set({ taskLogSummaries: summaries }),

      // Project state
      projectBoardProjects: [],
      projectBoardUnassigned: [],
      projectBoardFields: [],
      setProjectBoard: (data) => set({
        projectBoardProjects: data.projects || [],
        projectBoardUnassigned: data.unassigned || [],
        projectBoardFields: data.fields || [],
      }),

      // Supervisor state
      supervisorTracked: [],
      setSupervisorTracked: (tracked) => set({ supervisorTracked: tracked }),
    }),
    {
      name: "maw.fleet",
      version: 3,
      storage: createJSONStorage(() => hybridStorage),
      partialize: (s) => ({
        recentMap: s.recentMap,
        sortMode: s.sortMode,
        grouped: s.grouped,
        density: s.density,
        collapsed: s.collapsed,
        muted: s.muted,
        stageMode: s.stageMode,
        sleptTargets: s.sleptTargets,
        lastView: s.lastView,
      }),
      migrate: (persisted: unknown, version: number) => {
        const state = persisted as Record<string, unknown>;
        if (version < 1 && state.recentMap) {
          // v0→v1: recentMap was Record<string, number>, migrate to Record<string, RecentEntry>
          const old = state.recentMap as Record<string, unknown>;
          const next: Record<string, RecentEntry> = {};
          for (const [k, v] of Object.entries(old)) {
            if (typeof v === "number") continue;
            if (v && typeof v === "object" && "lastBusy" in v) next[k] = v as RecentEntry;
          }
          state.recentMap = next;
        }
        if (version < 2) {
          // v1→v2: recentMap keys used session:windowName, now use session:windowIndex
          // Drop stale entries — they'll repopulate with correct format
          state.recentMap = {};
        }
        if (version < 3) {
          // v2→v3: default stageMode to "stage" (was "pitch")
          state.stageMode = "stage";
        }
        return state;
      },
    }
  )
);

function startStoreSync() {
  if (syncActive) return;
  syncActive = true;
  syncController = new AbortController();
  lastSyncTime = 0;
  syncFromServer("maw.fleet");
  const controller = syncController;
  apiFetch("/api/asks", { signal: controller.signal })
    .then((r) => r.json())
    .then((data: AskItem[]) => {
      if (syncActive && syncController === controller && Array.isArray(data) && data.length > 0) {
        useFleetStore.setState({ asks: data });
      }
    })
    .catch(() => {});
}

function stopStoreSync() {
  syncActive = false;
  syncController?.abort();
  syncController = null;
  if (writeTimer) clearTimeout(writeTimer);
  if (askSaveTimer) clearTimeout(askSaveTimer);
  writeTimer = askSaveTimer = null;
  pendingWrite = null;
  lastServerWrite = null;
  syncScheduled = false;
}

if (typeof document !== "undefined") {
  subscribeOperatorCredential(() => hasOperatorCredential() ? startStoreSync() : stopStoreSync());
  if (hasOperatorCredential()) startStoreSync();
}

export const RECENT_TTL_MS = RECENT_TTL;
