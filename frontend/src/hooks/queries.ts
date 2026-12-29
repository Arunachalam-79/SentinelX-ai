import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/api";
import type * as T from "../types";

const q = <R,>(key: unknown[], path: string, query?: Record<string, any>, opts: { refetch?: number; enabled?: boolean } = {}) =>
  useQuery<R>({ queryKey: key, queryFn: () => api<R>(path, { query }), refetchInterval: opts.refetch, enabled: opts.enabled ?? true, placeholderData: keepPreviousData });

export const useOverview = () => q<T.Overview>(["overview"], "/overview", undefined, { refetch: 30000 });
export const useThreatActivity = (range: string) => q<{ points: T.ThreatPoint[] }>(["activity", range], "/overview/threat-activity", { range }, { refetch: 60000 });
export const useGeo = () => q<T.Geo>(["geo"], "/overview/geo", undefined, { refetch: 45000 });
export const useEvents = (f: Record<string, any>) => q<{ total: number; items: T.SecEvent[] }>(["events", f], "/events", f);
export const useAlerts = (f: Record<string, any>) => q<{ items: T.Alert[] }>(["alerts", f], "/alerts", f);
export const useIncidents = (f: Record<string, any>) => q<{ total: number; categories: string[]; items: T.Incident[] }>(["incidents", f], "/incidents", f);
export const useIncident = (id: string) => q<T.IncidentDetail>(["incident", id], `/incidents/${id}`, undefined, { enabled: !!id });
export const useTimeline = (id: string) => q<{ items: T.TimelineItem[] }>(["timeline", id], `/incidents/${id}/timeline`);
export const useGraph = (id: string) => q<T.GraphData>(["graph", id], `/incidents/${id}/graph`);
export const useIdentities = (f: Record<string, any>) => q<{ items: T.Identity[] }>(["identities", f], "/identities", f);
export const useIdentity = (id: string) => q<any>(["identity", id], `/identities/${id}`);
export const useDevices = (f: Record<string, any>) => q<{ items: T.Device[] }>(["devices", f], "/devices", f);
export const useDevice = (id: string | null) => q<T.Device>(["device", id], `/devices/${id}`, undefined, { enabled: !!id });
export const useAgents = () => q<{ summary: { active: number; high_risk: number; blocked_actions: number; total: number }; items: T.Agent[] }>(["agents"], "/agents");
export const useAgent = (id: string) => q<any>(["agent", id], `/agents/${id}`);
export const useRules = () => q<{ items: T.Rule[] }>(["rules"], "/rules");
export const useResponses = (f: Record<string, any> = {}) => q<{ items: T.ResponseAction[]; catalog: Record<string, any> }>(["responses", f], "/responses", f);
export const useAudit = (f: Record<string, any>) => q<{ total: number; items: T.AuditEntry[] }>(["audit", f], "/audit", f);
export const useIntelRecent = () => q<{ items: any[] }>(["intel"], "/intel/recent");
export const useLabScenarios = () => q<any>(["lab"], "/lab/scenarios");

export function useAct<V = any, R = any>(fn: (v: V) => Promise<R>, invalidate: string[] = []) {
  const qc = useQueryClient();
  return useMutation<R, Error, V>({ mutationFn: fn, onSuccess: () => invalidate.forEach((k) => qc.invalidateQueries({ queryKey: [k] })) });
}
