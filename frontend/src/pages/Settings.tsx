import { KeyRound, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Card, CardHeader, PageHeader } from "../components/ui";
import { EntityAvatar } from "../components/security";
import { useAct } from "../hooks/queries";
import { api } from "../services/api";
import { useAuth } from "../stores/auth";
import { useUi } from "../stores/ui";

export default function Settings() {
  const user = useAuth((s) => s.user)!; const setSession = useAuth((s) => s.setSession); const token = useAuth((s) => s.token)!; const toast = useUi((s) => s.toast);
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null); const [code, setCode] = useState(""); const [err, setErr] = useState("");
  const start = useAct(() => api<{ secret: string; otpauth_uri: string }>("/auth/mfa/setup", { method: "POST", body: {} }));
  const enable = useAct((c: string) => api<typeof user>("/auth/mfa/enable", { body: { code: c } }));
  return (<>
    <PageHeader title="Settings" sub="Your profile, sign-in security and how this deployment is configured." />
    <div className="grid max-w-5xl gap-5 lg:grid-cols-2">
      <Card spot={false} className="card-pad"><CardHeader title="Profile" /><div className="flex items-center gap-4"><EntityAvatar name={user.name} size={52} /><div><div className="text-base font-semibold">{user.name}</div><div className="text-[13px] text-dim">{user.email}</div></div></div>
        <dl className="mt-5 space-y-2.5 border-t border-line pt-4 text-[13px]">{[["Role", ({ ADMIN: "Administrator", SOC_ANALYST: "SOC analyst", SECURITY_VIEWER: "Security viewer", USER: "User" } as Record<string, string>)[user.role]], ["Title", user.title], ["Can approve actions", user.can_respond ? "Yes" : "No (read-only)"], ["Can edit rules", user.is_admin ? "Yes" : "No"]].map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-mute">{k}</dt><dd className="text-ink">{v}</dd></div>)}</dl></Card>
      <Card spot={false} className="card-pad"><CardHeader title="Two-step verification" icon={<KeyRound size={16} className="text-primary" />} sub="Protect your console access with an authenticator app" />
        {user.mfa_enabled ? <div className="flex items-center gap-2 text-ok"><ShieldCheck size={18} />MFA is enabled for this account.</div> : !setup ? <button className="btn-primary" onClick={() => start.mutate(undefined as never, { onSuccess: setSetup, onError: (e) => toast({ title: "Could not start setup", body: e.message }) })}>Set up MFA</button> : (
          <div className="space-y-3 text-[13px]"><p className="text-dim">Add this key to your authenticator app, then enter the 6-digit code.</p><div className="mono break-all rounded-lg border border-line bg-bg/60 p-3 text-ink select-all">{setup.secret}</div><details className="text-xs text-mute"><summary className="cursor-pointer">otpauth URI</summary><div className="mono mt-1 break-all">{setup.otpauth_uri}</div></details>
            <div className="flex gap-2"><input className="input mono !w-36 text-center tracking-[.3em]" maxLength={6} inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="Verification code" placeholder="000000" />
              <button className="btn-primary" disabled={code.length !== 6} onClick={() => { setErr(""); enable.mutate(code, { onSuccess: (u) => { setSession(token, u); setSetup(null); toast({ title: "MFA enabled" }); }, onError: (e) => setErr(e.message) }); }}>Verify and enable</button></div>{err && <div role="alert" className="text-danger">{err}</div>}</div>)}</Card>
      <Card spot={false} className="card-pad lg:col-span-2"><CardHeader title="Deployment" sub="What this build does and does not connect to" />
        <ul className="grid gap-x-8 gap-y-2.5 text-[13px] sm:grid-cols-2">{[["Telemetry", "Synthetic events only"], ["Threat intelligence", "Local synthetic feed (no external calls)"], ["AI analyst", "Local deterministic analyst; Ollama optional via LLM_PROVIDER"], ["Anomaly model", "Isolation Forest on synthetic baseline"], ["Response actions", "Simulated, approval-gated, fully audited"], ["Session", "Access token in memory; refresh token in httpOnly cookie"]].map(([k, v]) => <li key={k} className="flex justify-between gap-4 border-b border-line/60 pb-2"><span className="text-mute">{k}</span><span className="text-right text-ink">{v}</span></li>)}</ul></Card>
    </div></>);
}
