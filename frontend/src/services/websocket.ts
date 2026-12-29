import { queryClient } from "../app/queryClient";
import { useAuth } from "../stores/auth";
import { useLive } from "../stores/live";
import { useUi } from "../stores/ui";
import type { SecEvent, WsMessage } from "../types";

let ws: WebSocket | null = null, timer: number | undefined, retry = 0, buffer: SecEvent[] = [], flush: number | undefined, inv: number | undefined, ping: number | undefined;
const pending = new Set<string>();

function invalidate(keys: string[]) {
  keys.forEach((k) => pending.add(k));
  window.clearTimeout(inv);
  inv = window.setTimeout(() => { pending.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] })); pending.clear(); }, 350);
}

function handle(m: WsMessage) {
  const ui = useUi.getState();
  switch (m.type) {
    case "event.new":
      buffer.push(m.data);
      window.clearTimeout(flush);
      flush = window.setTimeout(() => { useLive.getState().push(buffer); buffer = []; }, 220); // batch bursts
      invalidate(["overview", "geo", "activity", "events"]);
      break;
    case "alert.new":
      if (m.data.severity === "HIGH" || m.data.severity === "CRITICAL") ui.toast({ title: m.data.title, body: `${m.data.entity} · risk ${m.data.risk_score}`, severity: m.data.severity, href: "/alerts" });
      invalidate(["alerts", "overview", "audit", "rules"]);
      break;
    case "alert.updated":
      invalidate(["alerts", "overview"]);
      break;
    case "incident.new":
      ui.toast({ title: `Incident ${m.data.id} created`, body: m.data.title, severity: m.data.severity, href: `/incidents/${m.data.id}` });
      invalidate(["incidents", "incident", "overview", "audit", "responses", "agents", "identities"]);
      break;
    case "incident.updated":
      invalidate(["incidents", "incident", "timeline", "graph", "overview", "responses", "audit"]);
      break;
    case "risk.update":
      invalidate(["identities", "identity", "agents", "agent", "overview"]);
      break;
    case "response.update":
      invalidate(["responses", "incident", "audit", "devices", "identities", "agents"]);
      break;
    case "system.reset":
      queryClient.invalidateQueries();
      break;
  }
}

export function connect() {
  const token = useAuth.getState().token;
  if (!token || (ws && ws.readyState <= 1)) return;
  useLive.getState().setStatus("connecting");
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/v1/ws?token=${token}`);
  ws.onopen = () => { retry = 0; useLive.getState().setStatus("live"); window.clearInterval(ping); ping = window.setInterval(() => ws?.readyState === 1 && ws.send("ping"), 25000); };
  ws.onmessage = (e) => { try { handle(JSON.parse(e.data)); } catch { /* ignore malformed frame */ } };
  ws.onclose = () => {
    useLive.getState().setStatus("offline"); window.clearInterval(ping); ws = null;
    if (useAuth.getState().status === "authed") timer = window.setTimeout(() => { useAuth.getState().token && connect(); }, Math.min(15000, 1000 * 2 ** retry++));
  };
}
export function disconnect() { window.clearTimeout(timer); window.clearInterval(ping); ws?.close(); ws = null; }
