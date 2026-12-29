import { motion } from "framer-motion";
import { Eye, EyeOff, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { SentinelCore } from "../components/three/SentinelCore";
import { login, verifyMfa } from "../services/auth";
import { useAuth } from "../stores/auth";

const DEMO = [["analyst@sentinelx.demo", "SOC Analyst"], ["admin@sentinelx.demo", "Admin · MFA"], ["viewer@sentinelx.demo", "Viewer · read-only"]];
const DEMO_PW = "Sentinel#2026";

export default function Login() {
  const status = useAuth((s) => s.status); const setSession = useAuth((s) => s.setSession); const nav = useNavigate(); const loc = useLocation();
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [show, setShow] = useState(false); const [err, setErr] = useState(""); const [busy, setBusy] = useState(false);
  const [mfa, setMfa] = useState<string | null>(null); const [code, setCode] = useState(""); const codeRef = useRef<HTMLInputElement>(null);
  const dest = (loc.state as any)?.from ?? "/";
  useEffect(() => { if (mfa) codeRef.current?.focus(); }, [mfa]);
  if (status === "authed") return <Navigate to={dest} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(""); setBusy(true);
    try { const r = await login(email.trim(), pw); if ("mfa_required" in r && r.mfa_required) setMfa(r.mfa_token); else if ("access_token" in r) { setSession(r.access_token, r.user); nav(dest, { replace: true }); } }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  const verify = async (c: string) => {
    if (!mfa || c.length !== 6) return; setErr(""); setBusy(true);
    try { const r = await verifyMfa(mfa, c); setSession(r.access_token, r.user); nav(dest, { replace: true }); } catch (x) { setErr((x as Error).message); setCode(""); codeRef.current?.focus(); } finally { setBusy(false); }
  };
  return (
    <div className="relative grid min-h-full overflow-hidden lg:grid-cols-[1.15fr_1fr]">
      <div className="app-backdrop" aria-hidden />
      <section className="relative hidden lg:block" aria-label="SentinelX AI">
        <div className="absolute inset-0"><SentinelCore /></div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-12 xl:p-16 bg-gradient-to-t from-bg via-bg/70 to-transparent">
          <div className="label mb-3 !text-primary">AI-native security operations</div>
          <h2 className="max-w-lg text-[34px] font-semibold leading-[1.12] tracking-tight">See the attack forming<br />before it lands.</h2>
          <p className="mt-3 max-w-md text-dim">Correlate identity, device, API and AI-agent signals into one explainable risk score, then respond with approvals your team controls.</p>
        </div>
      </section>
      <section className="relative grid place-items-center px-5 py-10">
        <div className="absolute inset-0 -z-0 lg:hidden opacity-40"><SentinelCore /></div>
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .5, ease: "easeOut" }} className="relative z-10 w-full max-w-[400px] rounded-2xl border border-line-strong bg-surface/85 p-7 shadow-2xl backdrop-blur-xl">
          <div className="mb-6 flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl border border-primary/40 bg-primary/10 shadow-glow"><ShieldCheck size={20} className="text-primary" /></div>
            <div><div className="text-lg font-semibold tracking-tight">SentinelX <span className="ai-text">AI</span></div><div className="text-xs text-mute">Secure access to your SOC console</div></div></div>
          {!mfa ? (
            <form onSubmit={submit} className="space-y-4" noValidate>
              <div><label htmlFor="email" className="mb-1.5 block text-xs font-medium text-dim">Work email</label><input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} className="input !h-11" placeholder="you@company.com" autoFocus /></div>
              <div><label htmlFor="pw" className="mb-1.5 block text-xs font-medium text-dim">Password</label>
                <div className="relative"><input id="pw" type={show ? "text" : "password"} autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} className="input !h-11 pr-11" placeholder="••••••••••" />
                  <button type="button" onClick={() => setShow(!show)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-mute hover:text-ink" aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></div>
              {err && <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[13px] text-danger">{err}</div>}
              <button className="btn-primary !h-11 w-full" disabled={busy || !email || !pw}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Lock size={15} />}{busy ? "Signing in" : "Sign in"}</button>
              <div className="border-t border-line pt-4"><div className="mb-2 text-xs text-mute">Demo accounts · password <code className="rounded bg-elevated px-1.5 py-0.5 text-dim">{DEMO_PW}</code></div>
                <div className="flex flex-wrap gap-2">{DEMO.map(([e, l]) => <button key={e} type="button" className="chip transition-colors hover:border-primary/60 hover:text-ink" onClick={() => { setEmail(e); setPw(DEMO_PW); }}>{l}</button>)}</div></div>
            </form>
          ) : (
            <div className="space-y-4">
              <div><div className="font-medium">Two-step verification</div><p className="mt-1 text-[13px] text-dim">Enter the 6-digit code from your authenticator app.</p></div>
              <input ref={codeRef} inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} aria-label="6-digit verification code" onChange={(e) => { const v = e.target.value.replace(/\D/g, ""); setCode(v); if (v.length === 6) verify(v); }} className="input mono !h-14 text-center !text-2xl tracking-[.6em]" placeholder="······" />
              {err && <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[13px] text-danger">{err}</div>}
              <p className="text-xs text-mute">Demo admin: run <code>python scripts/totp.py</code> for the current code.</p>
              <button className="btn-ghost w-full" onClick={() => { setMfa(null); setCode(""); setErr(""); }}>Back to sign in</button>
            </div>)}
        </motion.div>
      </section>
    </div>
  );
}
