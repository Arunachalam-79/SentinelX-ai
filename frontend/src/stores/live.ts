import { create } from "zustand";
import type { SecEvent } from "../types";

interface LiveState {
  events: SecEvent[]; fresh: Set<string>; status: "connecting" | "live" | "offline"; labRuns: Record<string, SecEvent[]>;
  push: (batch: SecEvent[]) => void; setStatus: (s: LiveState["status"]) => void; seed: (e: SecEvent[]) => void;
}
export const useLive = create<LiveState>((set) => ({
  events: [], fresh: new Set(), status: "connecting", labRuns: {},
  seed: (events) => set((s) => (s.events.length ? s : { events })),
  push: (batch) => set((s) => {
    const seen = new Set(s.events.map((e) => e.id));
    const add = batch.filter((e) => !seen.has(e.id)).reverse();
    const labRuns = { ...s.labRuns };
    for (const e of add) if (e.run_id) labRuns[e.run_id] = [e, ...(labRuns[e.run_id] ?? [])];
    return { events: [...add, ...s.events].slice(0, 150), fresh: new Set(add.map((e) => e.id)), labRuns };
  }),
  setStatus: (status) => set({ status }),
}));
