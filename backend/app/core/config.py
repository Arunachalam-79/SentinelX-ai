"""Central configuration. Secrets come from the environment; in development
missing JWT secrets are generated once and stored in data/ (never committed)."""
import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.getenv("DATA_DIR", BASE_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)


def _secret(name: str) -> str:
    value = os.getenv(name)
    if value:
        return value
    path = DATA_DIR / f".{name.lower()}"
    if path.exists():
        return path.read_text().strip()
    generated = secrets.token_urlsafe(48)
    path.write_text(generated)
    try:
        path.chmod(0o600)
    except OSError:
        pass
    return generated


class Settings:
    app_env = os.getenv("APP_ENV", "development")
    demo_mode = os.getenv("DEMO_MODE", "true").lower() == "true"
    database_url = os.getenv("DATABASE_URL", f"sqlite:///{DATA_DIR / 'sentinelx.db'}")
    jwt_secret = _secret("JWT_SECRET")
    jwt_refresh_secret = _secret("JWT_REFRESH_SECRET")
    access_ttl_min = int(os.getenv("ACCESS_TTL_MIN", "15"))
    refresh_ttl_days = int(os.getenv("REFRESH_TTL_DAYS", "7"))
    cors_origins = [o for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000").split(",") if o]
    llm_provider = os.getenv("LLM_PROVIDER", "local")  # local | ollama
    ollama_base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
    llm_model = os.getenv("LLM_MODEL", "llama3.1")
    frontend_dist = Path(os.getenv("FRONTEND_DIST", BASE_DIR.parent / "frontend" / "dist"))
    cookie_secure = os.getenv("COOKIE_SECURE", "false").lower() == "true"


settings = Settings()
