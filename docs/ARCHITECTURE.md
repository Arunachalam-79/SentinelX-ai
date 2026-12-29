# Architecture

```
Synthetic Lab / POST /events
          │
          ▼
   Ingestion + normalisation ──► device resolve (fingerprint hashed, never stored raw)
          │                     └► Isolation-Forest anomaly score (0-100)
          ▼
   Detectors (7 rules, thresholds editable by admins)
          │  alerts are merged per entity/rule inside a 15-minute window
          ▼
   Risk engine ── identity 20 · device 15 · location 15 · behaviour 25 · threat-intel 15 · data 10
          │        + corroboration uplift (up to +6) + severity floors; every point has a text explanation
          ▼
   Correlation ── alerts + events for one entity inside 30 min → one incident (title / category / MITRE derived from the signal set)
          │
          ├─► AI analyst (local deterministic provider; optional Ollama) → validated JSON, allow-listed actions only
          └─► Response policy: low impact auto-runs · high impact waits for analyst approval · everything audited with before/after
          ▼
   WebSocket broadcast → React Query invalidation + live feed + toasts
```

## Security decisions
- Argon2id passwords; access JWT (15 min, memory only) + rotating refresh token in an httpOnly SameSite=Strict cookie with reuse detection.
- Server-side RBAC on every route (`ADMIN > SOC_ANALYST > SECURITY_VIEWER`). The UI hides controls too, but the API is the authority.
- Login rate limiting and lockout; generic credential errors; constant-time dummy verify for unknown users.
- CSP, nosniff, frame-deny, no-referrer headers. No external scripts, fonts or images are loaded.
- Event text is untrusted: it is sanitised, length-capped and scanned for instruction-like content before reaching the analyst. The model has no tools; recommended actions are intersected with an allow-list and executed only by the policy engine.
- Threat-intel lookups are synthetic; no API keys exist in the browser.

## Where to extend
| Want to… | Edit |
|---|---|
| add a detector | `backend/app/services/detection.py` (+ rule metadata in `catalog.py`) |
| add a response action | `backend/app/services/response.py` and `frontend/src/components/response/index.tsx` (`ACTION_META`) |
| use a real LLM | set `LLM_PROVIDER=ollama`; see `services/ai.py` |
| scale beyond one node | swap `core/bus.py` for Redis pub/sub and set `DATABASE_URL` to Postgres |
