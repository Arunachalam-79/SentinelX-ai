import { QueryClientProvider } from "@tanstack/react-query";
import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "../layouts/AppShell";
import { bootstrap } from "../services/auth";
import { useAuth } from "../stores/auth";
import { queryClient } from "./queryClient";

const page = (f: () => Promise<{ default: React.ComponentType }>) => lazy(f);
const Login = page(() => import("../pages/Login")), Overview = page(() => import("../pages/Overview")), Events = page(() => import("../pages/Events")), Alerts = page(() => import("../pages/Alerts")),
  Incidents = page(() => import("../pages/Incidents")), IncidentDetail = page(() => import("../pages/IncidentDetail")), Identities = page(() => import("../pages/Identities")), IdentityDetail = page(() => import("../pages/IdentityDetail")),
  Devices = page(() => import("../pages/Devices")), Agents = page(() => import("../pages/Agents")), AgentDetail = page(() => import("../pages/AgentDetail")), AIAnalyst = page(() => import("../pages/AIAnalyst")),
  ResponseCenter = page(() => import("../pages/ResponseCenter")), ThreatIntel = page(() => import("../pages/ThreatIntel")), Rules = page(() => import("../pages/Rules")), Audit = page(() => import("../pages/Audit")),
  Lab = page(() => import("../pages/Lab")), Settings = page(() => import("../pages/Settings")), NotFound = page(() => import("../pages/NotFound"));

function Guard() {
  const status = useAuth((s) => s.status); const loc = useLocation();
  if (status === "unknown") return <div className="grid min-h-screen place-items-center"><div className="h-9 w-9 animate-spin rounded-full border-2 border-line-strong border-t-primary" role="status" aria-label="Loading" /></div>;
  if (status === "anon") return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return <AppShell />;
}
export default function App() {
  useEffect(() => { bootstrap(); }, []);
  return (
    <QueryClientProvider client={queryClient}><BrowserRouter>
      <Suspense fallback={null}><Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Guard />}>
          <Route index element={<Overview />} /><Route path="events" element={<Events />} /><Route path="alerts" element={<Alerts />} />
          <Route path="incidents" element={<Incidents />} /><Route path="incidents/:id" element={<IncidentDetail />} />
          <Route path="identities" element={<Identities />} /><Route path="identities/:id" element={<IdentityDetail />} />
          <Route path="devices" element={<Devices />} /><Route path="agents" element={<Agents />} /><Route path="agents/:id" element={<AgentDetail />} />
          <Route path="analyst" element={<AIAnalyst />} /><Route path="response" element={<ResponseCenter />} /><Route path="intel" element={<ThreatIntel />} />
          <Route path="rules" element={<Rules />} /><Route path="audit" element={<Audit />} /><Route path="lab" element={<Lab />} /><Route path="settings" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes></Suspense>
    </BrowserRouter></QueryClientProvider>
  );
}
