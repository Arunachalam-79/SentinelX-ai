"""Pluggable detectors. Each returns a Detection or None. Time is always relative to the event's own
timestamp, so replayed/back-dated telemetry behaves exactly like live telemetry."""
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import select, func
from sqlalchemy.orm import Session

from ..db.models import Agent, Device, Event, User
from .catalog import ROLE_LEVEL, haversine


@dataclass
class Detection:
    rule_id: str
    title: str
    description: str
    severity: str
    confidence: float
    count: int = 1


@dataclass
class Ctx:
    db: Session
    ev: Event
    user: User | None
    agent: Agent | None
    device: Device | None
    new_device: bool
    cfg: dict  # rule_id -> config


class Detector:
    rule_id = ""

    def detect(self, c: Ctx) -> Detection | None:  # pragma: no cover
        raise NotImplementedError


class BruteForce(Detector):
    rule_id = "BRUTE_FORCE_001"

    def detect(self, c):
        if not c.user or c.ev.event_type not in ("LOGIN_FAILURE", "MFA_FAILURE"):
            return None
        cfg = c.cfg[self.rule_id]
        since = c.ev.timestamp - timedelta(minutes=cfg["window_min"])
        n = c.db.scalar(select(func.count()).select_from(Event).where(
            Event.user_id == c.user.id, Event.event_type.in_(("LOGIN_FAILURE", "MFA_FAILURE")),
            Event.timestamp >= since, Event.timestamp <= c.ev.timestamp))
        if n < cfg["threshold"]:
            return None
        return Detection(self.rule_id, "Brute force attempt detected",
                         f"{n} failed authentication attempts for {c.user.email} within {cfg['window_min']} minutes from {c.ev.ip_address}.",
                         "HIGH", min(0.99, 0.72 + 0.015 * n), n)


class ImpossibleTravel(Detector):
    rule_id = "IMPOSSIBLE_TRAVEL_001"

    def detect(self, c):
        if not c.user or c.ev.event_type != "LOGIN" or c.ev.result != "success" or c.ev.lat is None:
            return None
        cfg = c.cfg[self.rule_id]
        prev = c.db.scalars(select(Event).where(
            Event.user_id == c.user.id, Event.event_type == "LOGIN", Event.result == "success", Event.id != c.ev.id,
            Event.timestamp < c.ev.timestamp, Event.timestamp >= c.ev.timestamp - timedelta(hours=8)).order_by(Event.timestamp.desc())).first()
        if not prev or prev.lat is None:
            return None
        km = haversine(prev.lat, prev.lon, c.ev.lat, c.ev.lon)
        hrs = max((c.ev.timestamp - prev.timestamp).total_seconds() / 3600, 1 / 120)
        speed = km / hrs
        if km < cfg["min_distance_km"] or speed < cfg["min_speed_kmh"]:
            return None
        conf = 0.78 + (0.1 if c.new_device else 0)
        return Detection(self.rule_id, "Impossible travel detected",
                         f"Login from {prev.city} then {c.ev.city} ({round(km)} km) in {round(hrs * 60)} min implies ~{round(speed)} km/h. VPN use can cause false positives; corroborate with device and MFA signals.",
                         "HIGH", min(conf, 0.95))


class NewDevice(Detector):
    rule_id = "NEW_DEVICE_001"

    def detect(self, c):
        if not c.user or not c.new_device or c.ev.event_type != "LOGIN" or c.ev.result != "success":
            return None
        cfg = c.cfg[self.rule_id]
        fails = c.db.scalar(select(func.count()).select_from(Event).where(
            Event.user_id == c.user.id, Event.event_type == "LOGIN_FAILURE",
            Event.timestamp >= c.ev.timestamp - timedelta(minutes=30), Event.timestamp <= c.ev.timestamp))
        foreign = bool(c.ev.country and c.ev.country != c.user.home_country)
        sev = "HIGH" if (foreign or fails >= cfg["escalate_after_failures"]) else "MEDIUM"
        why = []
        if foreign:
            why.append(f"unusual location ({c.ev.city})")
        if fails >= cfg["escalate_after_failures"]:
            why.append(f"{fails} failures preceded the success")
        return Detection(self.rule_id, "New device detected",
                         f"First sign-in from {c.device.name if c.device else 'unknown device'} for {c.user.email}" + (": " + ", ".join(why) + "." if why else "."),
                         sev, 0.9 if sev == "HIGH" else 0.7)


class PrivEsc(Detector):
    rule_id = "PRIV_ESC_001"

    def detect(self, c):
        if not c.user or c.ev.event_type not in ("ROLE_CHANGED", "PERMISSION_CHANGED"):
            return None
        m = c.ev.meta
        old, new = m.get("old_role", "USER"), m.get("new_role", "USER")
        if ROLE_LEVEL.get(new, 0) <= ROLE_LEVEL.get(old, 0) and not m.get("permissions_added"):
            return None
        sus = c.new_device or c.ev.country != c.user.home_country or m.get("initiator") == c.user.email
        return Detection(self.rule_id, "Privilege escalation detected",
                         f"{c.user.email} changed from {old} to {new}" + (f"; +{len(m['permissions_added'])} permissions" if m.get("permissions_added") else "") + (". Initiated from the same identity." if m.get("initiator") == c.user.email else "."),
                         "CRITICAL", 0.94 if sus else 0.8)


class ApiAnomaly(Detector):
    rule_id = "API_ANOMALY_001"

    def detect(self, c):
        if c.ev.event_type != "API_REQUEST" or "rate_per_hr" not in c.ev.meta:
            return None
        cfg = c.cfg[self.rule_id]
        rate = float(c.ev.meta["rate_per_hr"])
        if c.user:
            mean, std, who = c.user.api_baseline_mean, c.user.api_baseline_std, c.user.email
        elif c.agent:
            mean, std, who = c.agent.baseline_calls, c.agent.baseline_calls * 0.2, c.agent.name
        else:
            return None
        if rate < mean + cfg["sigma"] * std or rate < cfg["min_ratio"] * mean:
            return None
        return Detection(self.rule_id, "Abnormal API activity",
                         f"{who} issued {round(rate)} requests/hr against a baseline of {round(mean)}/hr ({rate / max(mean, 1):.1f}x, z={(rate - mean) / max(std, 1):.1f}) targeting {c.ev.resource}.",
                         "HIGH", min(0.97, 0.8 + rate / max(mean, 1) / 200))


class DataTransfer(Detector):
    rule_id = "DATA_TRANSFER_001"

    def detect(self, c):
        if not c.user or c.ev.event_type != "DATA_TRANSFER":
            return None
        mb = float(c.ev.meta.get("mb", 0))
        ratio = mb / max(c.user.data_baseline_mb, 1)
        if ratio < c.cfg[self.rule_id]["min_ratio"]:
            return None
        return Detection(self.rule_id, "Data transfer anomaly",
                         f"Synthetic transfer of {mb / 1024:.1f} GB vs {c.user.data_baseline_mb:.0f} MB daily baseline ({ratio:.0f}x). Metadata only; no data moved.",
                         "CRITICAL" if ratio >= 40 else "HIGH", 0.9)


class AgentViolation(Detector):
    rule_id = "AGENT_VIOLATION_001"

    def detect(self, c):
        if not c.agent or c.ev.event_type != "AGENT_ACTION" or c.ev.result != "blocked":
            return None
        a = c.ev.action
        destructive = a.startswith(("DELETE", "EXPORT", "ADMIN", "DROP"))
        n = c.db.scalar(select(func.count()).select_from(Event).where(
            Event.agent_id == c.agent.id, Event.result == "blocked", Event.timestamp >= c.ev.timestamp - timedelta(minutes=30), Event.timestamp <= c.ev.timestamp))
        return Detection(self.rule_id, "AI agent policy violation",
                         f"{c.agent.name} requested {a} on {c.ev.resource or 'n/a'}, outside its allow-list. Policy: {c.agent.policy}. {n} blocked actions in 30 minutes.",
                         "CRITICAL" if destructive and n >= 3 else "HIGH", 0.95 if destructive else 0.85, n)


DETECTORS: list[Detector] = [BruteForce(), ImpossibleTravel(), NewDevice(), PrivEsc(), ApiAnomaly(), DataTransfer(), AgentViolation()]
