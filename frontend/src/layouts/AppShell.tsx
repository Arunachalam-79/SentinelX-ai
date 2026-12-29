import { AnimatePresence, motion } from "framer-motion";
import { Activity, Bell, Bot, BrainCircuit, ChevronsLeft, ChevronsRight, FileClock, FlaskConical, Fingerprint, Globe2, LayoutDashboard, LogOut, Menu, Radar, Search, Settings, ShieldAlert, ShieldCheck, Siren, SlidersHorizontal, X, Zap } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { CommandPalette } from "../components/ui/CommandPalette";
import { Tooltip, Sk } from "../components/ui";
import { EntityAvatar } from "../components/security";
import { useOverview } from "../hooks/queries";
import { logout } from "../services/auth";
import { connect, disconnect } from "../services/websocket";
import { useAuth } from "../stores/auth";
import { useLive } from "../stores/live";
import { useUi } from "../stores/ui";
import { SEV_CLASS } from "../utils/severity";
import { ToastHost } from "../components/ui/Toasts";

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true }, { to: "/events", label: "Live Events", icon: Activity },
  { to: "/alerts", label: "Alerts", icon: Bell, badge: "alerts" }, { to: "/incidents", label: "Incidents", icon: Siren, badge: "incidents" },
  { to: "/identities", label: "Identities", icon: Fingerprint }, { to: "/devices", label: "Devices", icon: Radar },
  { to: "/agents", label: "AI Agents", icon: Bot }, { to: "/analyst", label: "AI Analyst", icon: BrainCircuit, ai: true },
  { to: "/response", label: "Response Center", icon: Zap, badge: "approvals" }, { to: "/intel", label: "Threat Intel", icon: Globe2 },
  { to: "/rules", label: "Detection Rules", icon: SlidersHorizontal }, { to: "/audit", label: "Audit Trail", icon: FileClock },
  { to: "/lab", label: "Synthetic Lab", icon: FlaskConical }, { to: "/settings", label: "Settings", icon: Settings },
];

const ROLE_LABEL: Record<string, string> = { ADMIN: "Administrator", SOC_ANALYST: "SOC analyst", SECURITY_VIEWER: "Security viewer", USER: "User" };
function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="flex h-16 items-center gap-2.5 px-4">
      <div className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-primary/40 bg-primary/10"><ShieldCheck size={18} className="text-primary" /><span className="absolute inset-0 rounded-lg shadow-glow opacity-60" /></div>
      {!collapsed && <div className="leading-tight"><div className="font-semibold tracking-tight">SentinelX <span className="ai-text">AI</span></div><div className="text-[10px] uppercase tracking-[.14em] text-mute">Security Operations</div></div>}
    </div>
  );
}

function SideNav({ collapsed, onNav }: { collapsed: boolean; onNav?: () => void }) {
  const { data } = useOverview();
  const counts: Record<string, number | undefined> = { alerts: data?.kpis.active_threats.value, incidents: data?.open_incidents, approvals: data?.pending_approvals };
  return (
    <nav aria-label="Primary" className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-2">
      {NAV.map((n) => {
        const c = n.badge ? counts[n.badge] : undefined;
        const link = (
          <NavLink key={n.to} to={n.to} end={n.end} onClick={onNav}
            className={({ isActive }) => clsx("group relative flex h-10 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors", isActive ? "bg-primary/10 text-ink" : "text-dim hover:bg-hover hover:text-ink")}>
            {({ isActive }) => (<>
              {isActive && <motion.span layoutId="nav-active" className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-primary" />}
              <n.icon size={17} className={clsx("shrink-0", isActive ? "text-primary" : n.ai ? "text-ai" : "text-mute group-hover:text-dim")} aria-hidden />
              {!collapsed && <span className="flex-1 truncate">{n.label}</span>}
              {!collapsed && !!c && <span className={clsx("mono rounded-md px-1.5 text-[11px]", n.badge === "approvals" ? "bg-warn/15 text-warn" : "bg-elevated text-dim")}>{c}</span>}
              {collapsed && !!c && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary" />}
            </>)}
          </NavLink>
        );
        return collapsed ? <Tooltip key={n.to} text={n.label}>{link}</Tooltip> : link;
      })}
    </nav>
  );
}

export function AppShell() {
  const { sidebarCollapsed: collapsed, toggleSidebar, mobileNav, setMobileNav, setSearch } = useUi();
  const user = useAuth((s) => s.user)!; const status = useLive((s) => s.status); const nav = useNavigate(); const loc = useLocation(); const { data } = useOverview();
  useEffect(() => { connect(); return () => disconnect(); }, []);
  useEffect(() => { setMobileNav(false); window.scrollTo(0, 0); }, [loc.pathname, setMobileNav]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch(true); } }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [setSearch]);
  const env = data?.kpis.environment_risk;
  return (
    <div className="min-h-full">
      <div className="app-backdrop" aria-hidden />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-bg">Skip to content</a>
      <aside className={clsx("fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-sidebar/95 backdrop-blur transition-[width] duration-200 lg:flex", collapsed ? "w-[72px]" : "w-[248px]")}>
        <Brand collapsed={collapsed} /><SideNav collapsed={collapsed} />
        <div className="border-t border-line p-2.5">
          <button onClick={toggleSidebar} className="btn-ghost w-full !justify-start" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? <ChevronsRight size={16} /> : <><ChevronsLeft size={16} />Collapse</>}</button>
          <div className={clsx("mt-1 flex items-center gap-2.5 rounded-lg p-2", collapsed && "justify-center")}>
            <EntityAvatar name={user.name} size={32} />
            {!collapsed && <div className="min-w-0 leading-tight"><div className="truncate text-[13px] font-medium">{user.name}</div><div className="truncate text-[11px] text-mute">{ROLE_LABEL[user.role]}</div></div>}
          </div>
        </div>
      </aside>
      <AnimatePresence>{mobileNav && (
        <div className="fixed inset-0 z-50 lg:hidden"><motion.div className="absolute inset-0 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileNav(false)} />
          <motion.aside className="absolute inset-y-0 left-0 flex w-[270px] flex-col border-r border-line bg-sidebar" initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: "spring", damping: 32, stiffness: 320 }}>
            <div className="flex items-center justify-between pr-3"><Brand collapsed={false} /><button className="btn-ghost !px-2" onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18} /></button></div>
            <SideNav collapsed={false} onNav={() => setMobileNav(false)} />
          </motion.aside></div>)}</AnimatePresence>

      <div className={clsx("transition-[padding] duration-200", collapsed ? "lg:pl-[72px]" : "lg:pl-[248px]")}>
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-bg/80 px-4 backdrop-blur-md md:px-6">
          <button className="btn-ghost !px-2 lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={19} /></button>
          <button onClick={() => setSearch(true)} className="group flex h-10 w-full max-w-xl items-center gap-2.5 rounded-lg border border-line-strong bg-surface/70 px-3 text-left text-[13px] text-mute transition-colors hover:border-mute" aria-label="Search identities, incidents, devices, IPs">
            <Search size={16} /><span className="flex-1 truncate">Search identities, devices, IPs, incidents…</span><kbd className="mono hidden rounded border border-line-strong px-1.5 text-[11px] text-mute sm:block">Ctrl K</kbd>
          </button>
          <div className="ml-auto flex items-center gap-2 md:gap-3">
            {env && <div className={clsx("hidden items-center gap-2 rounded-lg border px-2.5 py-1.5 md:flex", SEV_CLASS[env.severity].border, SEV_CLASS[env.severity].bg)} title="Environment risk"><ShieldAlert size={14} className={SEV_CLASS[env.severity].text} /><span className="text-[11px] text-dim">Environment</span><span className={clsx("mono text-[13px] font-semibold", SEV_CLASS[env.severity].text)}>{env.value}</span></div>}
            <div className="flex items-center gap-2 text-xs" role="status" aria-live="polite">
              <span className="relative flex h-2 w-2">{status === "live" && <span className="absolute inline-flex h-full w-full animate-ping2 rounded-full bg-ok" />}<span className={clsx("relative inline-flex h-2 w-2 rounded-full", status === "live" ? "bg-ok" : status === "connecting" ? "bg-warn" : "bg-danger")} /></span>
              <span className="hidden text-dim sm:inline">{status === "live" ? "Live" : status === "connecting" ? "Connecting" : "Reconnecting"}</span>
            </div>
            <button className="btn-ghost !px-2.5" onClick={async () => { await logout(); nav("/login"); }} aria-label="Sign out"><LogOut size={16} /><span className="hidden md:inline">Sign out</span></button>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1600px] px-4 py-6 md:px-8 md:py-8">
          <Suspense fallback={<div className="space-y-4"><Sk className="h-9 w-64" /><Sk className="h-4 w-96" /><div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Sk key={i} className="h-32" />)}</div></div>}>
            <motion.div key={loc.pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }}><Outlet /></motion.div>
          </Suspense>
        </main>
      </div>
      <CommandPalette /><ToastHost />
    </div>
  );
}
