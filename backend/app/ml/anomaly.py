"""Explainable-first anomaly scoring: Isolation Forest + StandardScaler over a small feature set,
trained on synthetic *normal* behaviour. Output is normalised to 0-100.
This is a demo model: it is not evaluated against a labelled dataset and makes no accuracy claims."""
import numpy as np

try:
    from sklearn.ensemble import IsolationForest
    from sklearn.preprocessing import StandardScaler
    HAVE_SK = True
except Exception:  # pragma: no cover
    HAVE_SK = False

FEATURES = ["login_hour", "failed_logins_15m", "request_ratio", "unique_ips_1h", "data_ratio", "perm_changes_1h", "new_device", "geo_km_from_home_k"]


class AnomalyModel:
    def __init__(self):
        rng = np.random.default_rng(7)
        n = 1800
        X = np.column_stack([
            np.clip(rng.normal(13, 3.2, n), 0, 23), rng.poisson(0.15, n), np.abs(rng.normal(1, 0.25, n)),
            rng.integers(1, 3, n), np.abs(rng.normal(1, 0.4, n)), (rng.random(n) < 0.01).astype(float),
            (rng.random(n) < 0.02).astype(float), np.abs(rng.normal(0.05, 0.1, n)),
        ])
        self.mu, self.sd = X.mean(0), X.std(0) + 1e-6
        if HAVE_SK:
            self.scaler = StandardScaler().fit(X)
            self.model = IsolationForest(n_estimators=150, contamination=0.02, random_state=7).fit(self.scaler.transform(X))
            raw = -self.model.score_samples(self.scaler.transform(X))
            self.lo, self.hi = float(np.percentile(raw, 93)), float(np.percentile(raw, 99.9))
        self.kind = "isolation-forest" if HAVE_SK else "z-score-fallback"

    def score(self, f: list[float]) -> int:
        x = np.array([f], dtype=float)
        if HAVE_SK:
            raw = float(-self.model.score_samples(self.scaler.transform(x))[0])
            s = (raw - self.lo) / max(self.hi - self.lo, 1e-6)
        else:
            s = float(np.max(np.abs((x[0] - self.mu) / self.sd))) / 8
        return int(max(0, min(1, s)) * 100)


_model: AnomalyModel | None = None


def get_model() -> AnomalyModel:
    global _model
    if _model is None:
        _model = AnomalyModel()
    return _model
