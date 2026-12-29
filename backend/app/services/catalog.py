"""Shared constants: severity helpers, geo table (documentation IP ranges only), rule catalog."""
import math

SEV_ORDER = {"LOW": 0, "MEDIUM": 1, "HIGH": 2, "CRITICAL": 3}
ROLE_RANK = {"USER": 0, "SECURITY_VIEWER": 1, "SOC_ANALYST": 2, "ADMIN": 3}


def risk_severity(score: float) -> str:
    """Single source of truth: 0-30 LOW, 31-60 MEDIUM, 61-80 HIGH, 81-100 CRITICAL."""
    s = round(score)
    return "LOW" if s <= 30 else "MEDIUM" if s <= 60 else "HIGH" if s <= 80 else "CRITICAL"


# city -> (country, lat, lon, documentation-range IP). RFC 5737 TEST-NET addresses only.
CITIES = {
    "Chennai": ("IN", 13.08, 80.27, "203.0.113.10"),
    "Mumbai": ("IN", 19.08, 72.88, "203.0.113.11"),
    "Bengaluru": ("IN", 12.97, 77.59, "203.0.113.12"),
    "Delhi": ("IN", 28.61, 77.21, "203.0.113.13"),
    "Singapore": ("SG", 1.35, 103.82, "203.0.113.20"),
    "Hong Kong": ("HK", 22.32, 114.17, "203.0.113.21"),
    "Tokyo": ("JP", 35.68, 139.69, "203.0.113.22"),
    "Seoul": ("KR", 37.57, 126.98, "203.0.113.23"),
    "Sydney": ("AU", -33.87, 151.21, "198.51.100.10"),
    "Dubai": ("AE", 25.2, 55.27, "198.51.100.11"),
    "London": ("GB", 51.51, -0.13, "198.51.100.20"),
    "Frankfurt": ("DE", 50.11, 8.68, "203.0.113.42"),
    "Amsterdam": ("NL", 52.37, 4.9, "198.51.100.22"),
    "Moscow": ("RU", 55.76, 37.62, "198.51.100.30"),
    "Lagos": ("NG", 6.52, 3.38, "198.51.100.31"),
    "Johannesburg": ("ZA", -26.2, 28.05, "198.51.100.32"),
    "Sao Paulo": ("BR", -23.55, -46.63, "192.0.2.40"),
    "New York": ("US", 40.71, -74.0, "192.0.2.50"),
    "San Francisco": ("US", 37.77, -122.42, "192.0.2.51"),
    "Toronto": ("CA", 43.65, -79.38, "192.0.2.52"),
}
HQ = "Chennai"


def haversine(lat1, lon1, lat2, lon2) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


# MITRE mapping: only real ATT&CK technique IDs; null where no direct mapping exists.
RULES = {
    "BRUTE_FORCE_001": dict(title="Brute Force Detection", severity="HIGH",
        description="Repeated failed authentication for one account inside a short window.",
        config={"threshold": 5, "window_min": 5}, mitre="Credential Access · T1110 Brute Force"),
    "IMPOSSIBLE_TRAVEL_001": dict(title="Impossible Travel", severity="HIGH",
        description="Successful logins from locations that cannot be reached in the elapsed time.",
        config={"min_speed_kmh": 900, "min_distance_km": 500}, mitre="Initial Access · T1078 Valid Accounts"),
    "NEW_DEVICE_001": dict(title="New Device Sign-in", severity="MEDIUM",
        description="Successful sign-in from a device never seen for this identity; escalates with unusual location or recent failures.",
        config={"escalate_after_failures": 5}, mitre="Initial Access · T1078 Valid Accounts"),
    "PRIV_ESC_001": dict(title="Privilege Escalation", severity="CRITICAL",
        description="Role or permission change that increases an identity's privilege.",
        config={}, mitre="Privilege Escalation · T1098 Account Manipulation"),
    "API_ANOMALY_001": dict(title="Abnormal API Activity", severity="HIGH",
        description="Request rate far above the entity's statistical baseline.",
        config={"sigma": 4, "min_ratio": 5}, mitre="Discovery · T1526 Cloud Service Discovery"),
    "DATA_TRANSFER_001": dict(title="Data Transfer Anomaly", severity="HIGH",
        description="Synthetic transfer volume far above the daily baseline.",
        config={"min_ratio": 10}, mitre="Exfiltration · T1567 Exfiltration Over Web Service"),
    "AGENT_VIOLATION_001": dict(title="AI Agent Policy Violation", severity="HIGH",
        description="An AI agent requested an action or resource outside its allow-list. The request is blocked.",
        config={}, mitre="Policy violation · no direct ATT&CK mapping"),
}

SENSITIVE_RESOURCES = ("/admin", "/export", "customers", "payroll", "secrets", "invoice_db", "billing")
ROLE_LEVEL = {"USER": 0, "SECURITY_VIEWER": 1, "SOC_ANALYST": 2, "ADMIN": 3, "SUPERADMIN": 4}
