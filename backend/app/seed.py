"""Demo data. Baseline telemetry is bulk-inserted; scripted incidents run through the REAL pipeline
with back-dated timestamps so alerts, risk, incidents, responses and audit are all consistent.
Run `python -m app.seed --reset` to rebuild."""
import hashlib
import math
import random
import sys
from datetime import datetime, timedelta

from sqlalchemy import func, select, inspect as sa_inspect, DateTime
from sqlalchemy.orm import Session

from .core.config import settings
from .core.security import hash_password
from .db import models as M
from .db.database import Base, SessionLocal, engine
from .db.models import utcnow
from .services import risk as riskmod
from .services.audit import audit
from .services.catalog import CITIES, RULES, risk_severity
from .services.pipeline import EventIn, process_event

DEMO_PASSWORD = "Sentinel#2026"
ADMIN_TOTP_SECRET = "JBSWY3DPEHPK3PXP"  # public demo secret; never reuse
FIRST = ["Aarav", "Diya", "Kavya", "Rohan", "Ishaan", "Ananya", "Vikram", "Neha", "Sanjay", "Pooja", "Lena", "Mateo", "Chloe", "Omar", "Yuki", "Elena", "Noah", "Amara", "Liam", "Sofia", "Karthik", "Meghna"]
LAST = ["Sharma", "Reddy", "Menon", "Patel", "Iyer", "Nair", "Gupta", "Rao", "Khan", "Silva", "Chen", "Muller", "Okafor", "Tanaka", "Singh"]
DEPTS = ["Finance", "Engineering", "Sales", "Support", "People Ops", "Operations", "Data", "Security"]
HOME = ["Chennai"] * 5 + ["Bengaluru"] * 2 + ["Mumbai"] * 2 + ["Delhi", "Singapore", "London"]
PLATFORMS = [("Windows 11", "Chrome"), ("macOS 14", "Safari"), ("Windows 10", "Edge"), ("Ubuntu 24", "Firefox"), ("macOS 15", "Chrome")]
AGENTS = [
    ("FinanceBot", "Finance", ["READ_INVOICE", "CREATE_REPORT"], ["invoice_db"], 42, "Reads invoices and prepares finance reports"),
    ("SupportCopilot", "Support", ["READ_TICKET", "DRAFT_REPLY", "SEARCH_KB"], ["ticket_db", "kb_index"], 120, "Drafts support replies from the knowledge base"),
    ("HRAssistant", "People Ops", ["READ_POLICY", "ANSWER_QUERY"], ["hr_policies"], 30, "Answers employee policy questions"),
    ("DevOpsAgent", "Platform", ["READ_METRICS", "RESTART_POD", "READ_LOGS"], ["k8s_prod", "metrics_store"], 210, "Observes and restarts production workloads"),
    ("DataPipelineBot", "Data", ["READ_WAREHOUSE", "WRITE_STAGING"], ["warehouse", "staging_bucket"], 380, "Moves data between warehouse and staging"),
    ("ReportGenerator", "Analytics", ["READ_WAREHOUSE", "CREATE_REPORT"], ["warehouse", "report_store"], 55, "Builds scheduled executive reports"),
    ("CodeReviewBot", "Engineering", ["READ_REPO", "COMMENT_PR"], ["git_main"], 160, "Reviews pull requests"),
    ("SalesForecaster", "Sales", ["READ_CRM", "CREATE_REPORT"], ["crm_db"], 48, "Forecasts pipeline from CRM data"),
    ("ProcurementBot", "Operations", ["READ_PO", "CREATE_PO_DRAFT"], ["procurement_db"], 36, "Drafts purchase orders"),
    ("ComplianceScanner", "Security", ["READ_CONFIG", "READ_LOGS"], ["cloud_config", "audit_store"], 95, "Scans cloud configuration for drift"),
    ("KnowledgeBaseBot", "IT", ["SEARCH_KB", "READ_DOC"], ["kb_index"], 140, "Serves internal documentation search"),
    ("MeetingScribe", "Operations", ["READ_CALENDAR", "CREATE_NOTES"], ["calendar", "notes_store"], 25, "Summarises meetings"),
]
INDICATORS = [
    ("203.0.113.42", "IP", "SUSPICIOUS", 0.87, ["Threat Provider A", "Threat Provider B"], ["credential-stuffing"]),
    ("198.51.100.30", "IP", "MALICIOUS", 0.93, ["Threat Provider A", "Threat Provider C"], ["botnet-c2", "scanner"]),
    ("198.51.100.31", "IP", "SUSPICIOUS", 0.81, ["Threat Provider B"], ["proxy-exit"]),
    ("192.0.2.40", "IP", "SUSPICIOUS", 0.62, ["Threat Provider C"], ["tor-relay"]),
    ("198.51.100.20", "IP", "SUSPICIOUS", 0.58, ["Threat Provider B"], ["vpn-provider"]),
    ("login-sentinelx-verify.example", "DOMAIN", "MALICIOUS", 0.9, ["Threat Provider A"], ["phishing"]),
    ("cdn-update.example.net", "DOMAIN", "SUSPICIOUS", 0.7, ["Threat Provider B"], ["newly-registered"]),
    (hashlib.sha256(b"demo-malware-sample").hexdigest(), "HASH", "MALICIOUS", 0.96, ["Threat Provider A", "Threat Provider B"], ["synthetic-sample"]),
]


def build(db: Session):
    rng = random.Random(42)
    now = utcnow()
    pw = hash_password(DEMO_PASSWORD)
    for rid, r in RULES.items():
        db.add(M.DetectionRule(id=rid, title=r["title"], description=r["description"], severity=r["severity"], config=r["config"], mitre=r["mitre"]))
    users = []

    def mk(email, name, role, dept, title, city="Chennai", ambient=None, note="", **kw):
        u = M.User(email=email, name=name, role=role, department=dept, title=title, password_hash=pw, home_city=city, home_country=CITIES[city][0],
                   ambient_risk=ambient if ambient is not None else rng.choice([4, 6, 8, 9, 11, 13, 16, 19, 22, 27]), risk_note=note,
                   api_baseline_mean=kw.get("api", rng.choice([30, 40, 55, 70])), created_at=now - timedelta(days=rng.randint(40, 600)), **{k: v for k, v in kw.items() if k != "api"})
        u.api_baseline_std = round(u.api_baseline_mean * 0.2, 1)
        db.add(u)
        users.append(u)
        return u

    mk("analyst@sentinelx.demo", "Meera Iyer", "SOC_ANALYST", "Security", "SOC Analyst", ambient=3)
    mk("admin@sentinelx.demo", "Rahul Menon", "ADMIN", "Security", "Security Administrator", ambient=3, mfa_enabled=True, mfa_secret=ADMIN_TOTP_SECRET)
    mk("viewer@sentinelx.demo", "Tara Nambiar", "SECURITY_VIEWER", "Compliance", "Compliance Viewer", ambient=3)
    mk("arun@example.com", "Arun Kumar", "USER", "Finance", "Senior Finance Analyst", ambient=12, api=42)
    mk("user42@example.com", "Priya Raman", "USER", "Engineering", "Platform Engineer", "Mumbai", ambient=18)
    mk("finance@example.com", "Finance Shared Mailbox", "USER", "Finance", "Shared Service Account", ambient=24)
    mk("admin@example.com", "Platform Admin", "USER", "Engineering", "Platform Admin", ambient=15, mfa_enabled=True)
    mk("user_102@example.com", "Dev Malhotra", "USER", "Sales", "Account Executive", "Delhi", ambient=21)
    mk("user_031@example.com", "Sneha Pillai", "USER", "Support", "Support Lead", "Bengaluru", ambient=26)
    mk("hr.lead@example.com", "Farah Siddiqui", "USER", "People Ops", "HR Lead", ambient=10)
    seen = {u.email for u in users}
    risky_notes = {0: "No MFA enrolled and credentials older than 180 days", 1: "Dormant admin role with broad entitlements", 2: "Shared credential used from multiple networks"}
    i = 0
    while len(users) < 46:
        f, l = rng.choice(FIRST), rng.choice(LAST)
        em = f"{f}.{l}@example.com".lower()
        if em in seen:
            continue
        seen.add(em)
        elev = len(users) in (14, 21, 29, 33)
        mk(em, f"{f} {l}", "USER", rng.choice(DEPTS), "Associate", rng.choice(HOME), ambient=rng.choice([62, 66, 71]) if elev else (rng.choice([34, 41, 48, 55]) if len(users) % 6 == 0 else None),
           note=risky_notes.get(i, "Stale credentials; no recent MFA challenge") if elev else ("Weak password age policy" if len(users) % 6 == 0 else ""))
        i += elev
    db.flush()
    n = 100
    for u in users:
        for k in range(1 if rng.random() < 0.6 else 2):
            n += 1
            plat, br = rng.choice(PLATFORMS)
            hq = CITIES[u.home_city]
            db.add(M.Device(code=f"DEV-{n}", user_id=u.id, fingerprint_hash=hashlib.sha256(f"{u.email}-{k}".encode()).hexdigest(), name=f"{plat.split()[0]} {'laptop' if k == 0 else 'workstation'}",
                            platform=plat, browser=br, ip_last_seen=hq[3], city=u.home_city, country=hq[0], trust_score=rng.choice([62, 78, 84, 90, 94]) if k == 0 else rng.choice([48, 66, 74]),
                            is_trusted=True, first_seen_at=now - timedelta(days=rng.randint(10, 300)), last_seen_at=now - timedelta(hours=rng.randint(1, 20))))
    db.flush()
    devs = {d.user_id: d for d in db.scalars(select(M.Device))}
    for u in users:
        db.add(M.SimSession(user_id=u.id, device_id=devs[u.id].id, ip=CITIES[u.home_city][3], created_at=now - timedelta(hours=rng.randint(1, 9))))
    ag = []
    for name, owner, acts, res, base, desc in AGENTS:
        a = M.Agent(name=name, owner=owner, description=desc, allowed_actions=acts, allowed_resources=res, baseline_calls=base, current_calls=base * rng.uniform(0.9, 1.15), risk_score=rng.randint(6, 22), last_seen=now - timedelta(minutes=rng.randint(1, 9)))
        db.add(a)
        ag.append(a)
    for v, t, rep, conf, src, tags in INDICATORS:
        db.add(M.ThreatIndicator(value=v, type=t, reputation=rep, confidence=conf, sources=src, tags=tags, first_seen=now - timedelta(days=9), last_seen=now - timedelta(days=2)))
    db.flush()

    # 24h of baseline telemetry (diurnal pattern)
    plain = [u for u in users if u.role == "USER"]
    for h in range(24 * 60 // 8):
        ts = now - timedelta(minutes=8 * h + rng.randint(0, 7))
        load = 0.35 + 0.65 * max(0, math.sin((ts.hour + 5.5 - 6) / 24 * 2 * math.pi))
        for _ in range(int(rng.random() * 9 * load) + 1):
            u = rng.choice(plain)
            d, hq = devs[u.id], CITIES[u.home_city]
            et = rng.choices(["LOGIN", "API_REQUEST", "FILE_ACCESS", "LOGOUT", "LOGIN_FAILURE", "CLOUD_API_CALL"], [18, 38, 20, 12, 3, 9])[0]
            elevated = rng.random() < 0.11
            risk = rng.randint(41, 58) if elevated else rng.randint(1, 14)
            if elevated:
                cn = rng.choice([c for c in CITIES if c not in ("Chennai",)])
                hq = CITIES[cn]
            else:
                cn = u.home_city
            db.add(M.Event(event_type=et, timestamp=ts, user_id=u.id, device_id=d.id, source="idp" if et.startswith("LOGIN") else "gateway", ip_address=hq[3], country=hq[0], city=cn, lat=hq[1], lon=hq[2],
                           resource=rng.choice(["/api/v1/reports", "/api/v1/tickets", "/api/v1/profile", "/files/shared", "/api/v1/projects"]) if et in ("API_REQUEST", "FILE_ACCESS") else "",
                           action=et.lower(), result="failure" if et == "LOGIN_FAILURE" else "success", severity=risk_severity(risk), risk=risk,
                           meta={"ml_score": risk, **({"rate_per_hr": round(u.api_baseline_mean * rng.uniform(0.7, 1.3))} if et == "API_REQUEST" else {})}))
        if rng.random() < 0.7:
            a = rng.choice(ag)
            db.add(M.Event(event_type="AGENT_ACTION", timestamp=ts, agent_id=a.id, source="agent-gateway", ip_address="10.0.4.12", city="Chennai", country="IN", lat=13.08, lon=80.27,
                           action=rng.choice(a.allowed_actions), resource=a.allowed_resources[0], result="success", risk=3, severity="LOW", meta={"policy": "ALLOW", "ml_score": 3}))
    blocked = {"DataPipelineBot": (5, ["DELETE_STAGING", "READ_PAYROLL"]), "SalesForecaster": (4, ["EXPORT_CUSTOMERS"]), "SupportCopilot": (3, ["READ_PAYROLL"]), "DevOpsAgent": (3, ["ADMIN_ACCESS"]), "HRAssistant": (2, ["READ_PAYROLL"])}
    for a in ag:
        if a.name in blocked:
            cnt, acts = blocked[a.name]
            a.blocked_count = cnt
            for k in range(cnt):
                db.add(M.Event(event_type="AGENT_ACTION", timestamp=now - timedelta(hours=rng.randint(2, 20), minutes=rng.randint(0, 59)), agent_id=a.id, source="agent-gateway", ip_address="10.0.4.12", city="Chennai", country="IN",
                               lat=13.08, lon=80.27, action=rng.choice(acts), resource="restricted", result="blocked", risk=55, severity="MEDIUM", meta={"policy": "BLOCK", "ml_score": 55}))
    for nm, sc, cur in (("DataPipelineBot", 72, 912), ("SalesForecaster", 66, 188), ("DevOpsAgent", 63, 520)):
        a = next(x for x in ag if x.name == nm)
        a.risk_score, a.current_calls = sc, cur
    db.flush()
    for u in users:  # risk history sparkline
        for k in range(10, -1, -1):
            v = max(2, min(100, u.ambient_risk + rng.randint(-5, 5)))
            db.add(M.RiskScore(entity_type="user", entity_id=u.id, total=v, components={"identity": v, "device": 10, "location": 5, "behavior": max(2, v // 2), "threat": 5, "data": 5},
                               explanation=[{"component": "identity", "text": u.risk_note}] if u.risk_note else [], created_at=now - timedelta(hours=k * 2 + 1)))
    for a in ag:
        db.add(M.RiskScore(entity_type="agent", entity_id=a.id, total=a.risk_score, components={"identity": a.risk_score, "device": 10, "location": 5, "behavior": 30, "threat": 5, "data": 10},
                           explanation=[{"component": "identity", "text": f"{a.blocked_count} actions blocked by allow-list policy"}] if a.blocked_count else [], created_at=now))
    seed_daily_stats(db)
    for k, (actor, action, tgt) in enumerate([("Meera Iyer", "Signed in", "session"), ("Meera Iyer", "Detection rules reviewed", "rule"), ("Rahul Menon", "Policy updated", "settings")]):
        audit(db, actor, action, tgt, "-", ts=now - timedelta(hours=20 - k * 3), ip="10.0.8.4")
    db.commit()

    # Scripted history through the real pipeline (chronological)
    def play(t0, evs):
        for off, kw in evs:
            process_event(db, EventIn(timestamp=now - timedelta(minutes=t0) + timedelta(seconds=off), source="seed", **kw), actor="seed")

    play(20 * 60, [(0, dict(event_type="API_REQUEST", user_email="hr.lead@example.com", resource="/api/v1/admin/people-export", metadata={"rate_per_hr": 640})),
                   (50, dict(event_type="DATA_TRANSFER", user_email="hr.lead@example.com", resource="people-export", metadata={"mb": 6200}))])
    inc = db.scalar(select(M.Incident).order_by(M.Incident.seq.desc()))
    if inc:
        inc.status, inc.resolved_at, inc.assigned_to = "RESOLVED", now - timedelta(hours=18), db.scalar(select(M.User.id).where(M.User.email == "analyst@sentinelx.demo"))
        for a in db.scalars(select(M.ResponseAction).where(M.ResponseAction.incident_id == inc.id, M.ResponseAction.status == "PENDING_APPROVAL")):
            a.status = "REJECTED"
        for a in db.scalars(select(M.Alert).where(M.Alert.incident_id == inc.id)):
            a.status, a.label = "RESOLVED", "BENIGN"
        audit(db, "Meera Iyer", "Incident resolved", "incident", inc.id, ts=now - timedelta(hours=18), meta={"label": "BENIGN", "note": "Scheduled quarterly export approved by HR director"})
        db.flush()
        riskmod.refresh_entity(db, inc.entity_type, inc.entity_id, now - timedelta(hours=17))
    seq = [(0, dict(event_type="LOGIN_FAILURE", user_email="finance@example.com", city="Lagos", user_agent="python-requests/2.31")) for _ in range(7)]
    seq = [(i * 33, e[1]) for i, e in enumerate(seq)]
    seq.append((300, dict(event_type="LOGIN", user_email="finance@example.com", city="Lagos", device_fingerprint="lagos-unknown-laptop", device_name="Linux workstation", device_platform="Ubuntu 24", device_browser="Firefox")))
    play(95, seq)
    play(40, [(0, dict(event_type="LOGIN", user_email="user42@example.com", city="Mumbai")),
              (600, dict(event_type="LOGIN", user_email="user42@example.com", city="Frankfurt", device_fingerprint="frankfurt-new-phone", device_name="Android phone", device_platform="Android 14", device_browser="Chrome"))])
    analyst = db.scalar(select(M.User).where(M.User.email == "analyst@sentinelx.demo"))
    from .services import response as resp
    fin = db.scalar(select(M.Incident).where(M.Incident.entity_label == "finance@example.com"))
    resp.propose(db, fin, ["REVOKE_SESSION", "MARK_DEVICE_UNTRUSTED"], now - timedelta(minutes=60))
    for i in db.scalars(select(M.Incident).where(M.Incident.status == "OPEN").order_by(M.Incident.seq)).all()[:1]:
        i.status, i.assigned_to = "UNDER_INVESTIGATION", analyst.id
        audit(db, "Meera Iyer", "Incident assigned", "incident", i.id, ts=now - timedelta(minutes=70), meta={"assignee": analyst.name})
    db.commit()


def seed_daily_stats(db: Session):
    db.query(M.DailyStat).delete()
    rng = random.Random(11)
    today = utcnow().date()
    for k in range(1, 31):
        d = today - timedelta(days=k)
        wk = 0.55 if d.weekday() >= 5 else 1.0
        ev = int(1100 * wk * rng.uniform(0.85, 1.2))
        db.add(M.DailyStat(day=d.isoformat(), events=ev, threats=int(ev * rng.uniform(0.045, 0.075)), critical=rng.randint(0, 6), high=rng.randint(6, 26)))


def shift_if_stale(db: Session):
    """Keep demo data fresh: if the newest event is old, slide every timestamp forward."""
    latest = db.scalar(select(func.max(M.Event.timestamp)))
    if not latest:
        return False
    delta = utcnow() - latest - timedelta(minutes=2)
    if delta < timedelta(minutes=20):
        return False
    for mapper in Base.registry.mappers:
        cls = mapper.class_
        cols = [c.key for c in sa_inspect(cls).columns if isinstance(c.type, DateTime)]
        if cls is M.RefreshToken or not cols:
            continue
        for row in db.scalars(select(cls)):
            for c in cols:
                v = getattr(row, c)
                if v is not None:
                    setattr(row, c, v + delta)
    seed_daily_stats(db)
    db.commit()
    return True


def reset():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        build(db)


def ensure_seeded():
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if db.scalar(select(func.count()).select_from(M.User)) == 0:
            build(db)
        elif settings.demo_mode:
            shift_if_stale(db)


if __name__ == "__main__":
    if "--reset" in sys.argv:
        reset()
    else:
        ensure_seeded()
    print("seeded")
