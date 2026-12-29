# SentinelX AI

An AI-assisted security operations console: detect → score → correlate → explain → respond, with 3D visuals where they carry meaning.

* **Threat globe** – real continents, live attack arcs, click-to-focus sources
* **3D attack-path graph** – per-incident force-directed graph with animated pulses
* **AI-agent constellation** – every agent orbiting the policy engine, blocked actions in red
* **Sentinel core** – the 3D login scene
* Everything else is deliberately calm and dense: dark enterprise UI, severity always colour + icon + text, keyboard accessible, reduced-motion aware.

## Run it (2 minutes)

You need **Python 3.10+**. Node is *not* required: the UI is prebuilt in `frontend/dist`.

```bash
./start.sh          # macOS / Linux
start.bat           # Windows
```
Open **http://localhost:8000**

| Account | Password | Role |
|---|---|---|
| `analyst@sentinelx.demo` | `Sentinel#2026` | SOC analyst (can run the lab, approve actions) |
| `admin@sentinelx.demo` | `Sentinel#2026` + 6-digit code from `python scripts/totp.py` | Admin (edits rules, resets demo) |
| `viewer@sentinelx.demo` | `Sentinel#2026` | Read-only (proves server-side RBAC) |

Manual: `cd backend && pip install -r requirements.txt && python run.py`.
Develop: `make dev-api` and `make dev-ui` (Vite on :5173 proxies `/api` and the WebSocket to :8000).

## 3-minute demo
1. **Overview** – calm baseline, spin the globe, click a source.
2. **Synthetic Lab → Run full chain.** Events stream in live; alerts toast; one incident forms and escalates to *Potential Account Takeover*, risk ≈ 93.
3. **Open the incident** – timeline (17 failed logins collapse into one row), **Attack path · 3D**, risk breakdown, MITRE mapping.
4. **AI Analyst panel** – read the assessment, note the *untrusted content filtered* banner (a prompt-injection canary is planted in the brute-force events), ask “What changed from normal behavior?”.
5. **Approve** *Revoke session* → incident becomes *Contained* → **Audit trail** shows before/after state.
6. Sign in as **viewer** and try to approve: the API returns 403.
7. **Lab → AI agent violation** → FinanceBot blocked three times, incident created, **Agents** constellation updates.
Admins can **Reset demo data** in the Lab at any time.

## What is real and what is simulated
**Real:** the full pipeline (7 detectors, risk engine, correlation, approval-gated response, audit), auth (Argon2id, JWT, rotating refresh cookie, TOTP MFA), server-side RBAC, rate limiting, WebSocket streaming, an Isolation Forest model, 14 automated backend tests.

**Simulated / limited – please read:**
* All telemetry is synthetic, using RFC 5737 documentation IPs. Nothing touches the network.
* Response actions change state *inside this app only* (sessions, device trust, MFA flag, account flag, agent token).
* Threat intel is a local synthetic feed. No external lookups.
* The “AI analyst” defaults to a **deterministic, evidence-grounded local analyst**, not an LLM. An Ollama provider exists (`LLM_PROVIDER=ollama`) with schema validation and fallback, but it was **not tested** here.
* The anomaly model is trained on synthetic “normal” data and is **not evaluated against labelled data**; no accuracy claim is made. Its score is one input among several.
* SQLite + in-process event bus = single node. Postgres via `DATABASE_URL` and Redis pub/sub are natural next steps but **untested**. The `Dockerfile` is also **untested** (no Docker in the build sandbox).
* Demo only: published demo credentials, public demo TOTP secret, MFA secrets stored unencrypted. Set `DEMO_MODE=false`, supply real secrets, serve over HTTPS and set `COOKIE_SECURE=true` before any real use.
* Demo timestamps auto-shift forward on restart so charts always look current (disabled when `DEMO_MODE=false`).

## Tests
```bash
cd backend && python -m pytest -q     # 14 tests: auth, MFA, refresh rotation, RBAC, full chain, approval, WebSocket, AI intents
cd frontend && npm test               # severity banding
```
The UI was also exercised end-to-end in headless Chromium (login, every page, lab run, incident, graph, AI chat) with zero console errors.

## Layout
```
backend/app   core/ (config, security, bus)  db/  services/ (detection, risk, pipeline, ai, response)  api/  ml/  seed.py
frontend/src  components/{ui,security,dashboard,incidents,ai,response,three}  pages/  services/  stores/  hooks/
docs/         ARCHITECTURE.md  mitre-mapping.yaml
```
API docs: http://localhost:8000/docs
