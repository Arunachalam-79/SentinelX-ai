import asyncio
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, select, text
from starlette.concurrency import run_in_threadpool

from .api import auth, data, incidents, lab, response
from .api.deps import analyst
from .core.bus import manager
from .core.config import settings
from .core.logging import setup_logging
from .core.security import decode_token
from .db import models as M
from .db.database import SessionLocal
from .ml.anomaly import get_model
from .seed import ensure_seeded
from .services.pipeline import EventIn, process_event

import logging
log = logging.getLogger("sentinelx")


@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_logging()
    await run_in_threadpool(ensure_seeded)
    await run_in_threadpool(get_model)
    log.info("sentinelx started", extra={"ctx": {"env": settings.app_env, "ml": get_model().kind}})
    yield


app = FastAPI(title="SentinelX AI", version="1.0.0", lifespan=lifespan, docs_url="/docs", redoc_url=None)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True, allow_methods=["GET", "POST", "PATCH"], allow_headers=["Authorization", "Content-Type"])


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    resp.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if not request.url.path.startswith(("/docs", "/openapi")):
        resp.headers.setdefault("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'")
    return resp


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.error("unhandled error", extra={"ctx": {"path": request.url.path, "type": type(exc).__name__}})
    return JSONResponse({"detail": "Something went wrong on our side. Try again shortly."}, status_code=500)


API = "/api/v1"
for r in (auth.router, data.router, incidents.router, response.router, lab.router):
    app.include_router(r, prefix=API)


from pydantic import ValidationError  # noqa: E402
from fastapi import Depends  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402
from .db.database import get_db  # noqa: E402


@app.post(f"{API}/events", tags=["events"], status_code=201)
async def ingest(body: EventIn, db: Session = Depends(get_db), u=Depends(analyst)):
    try:
        out = await run_in_threadpool(process_event, db, body, u.name)
    except LookupError as e:
        raise HTTPException(404, str(e))
    await manager.broadcast(out.messages)
    return {"event_id": out.event.id, "risk": out.risk, "alerts_created": out.alerts_created, "incident_id": out.incident.id if out.incident else None}


@app.websocket(f"{API}/ws")
async def ws(websocket: WebSocket, token: str = ""):
    data_ = decode_token(token, "access")
    if not data_:
        await websocket.close(code=4401)
        return
    await manager.connect(websocket)
    try:
        await websocket.send_text('{"type":"system.hello","data":{"ok":true}}')
        while True:
            msg = await asyncio.wait_for(websocket.receive_text(), timeout=60)
            if msg == "ping":
                await websocket.send_text('{"type":"system.pong","data":{}}')
    except (WebSocketDisconnect, asyncio.TimeoutError, RuntimeError):
        pass
    finally:
        manager.disconnect(websocket)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/ready")
def ready():
    with SessionLocal() as db:
        db.execute(text("SELECT 1"))
    return {"status": "ready"}


@app.get("/metrics", response_class=PlainTextResponse)
def metrics():
    with SessionLocal() as db:
        c = lambda m: db.scalar(select(func.count()).select_from(m)) or 0  # noqa: E731
        return (f"events_processed_total {c(M.Event)}\nalerts_created_total {c(M.Alert)}\nincidents_created_total {c(M.Incident)}\n"
                f"response_actions_total {c(M.ResponseAction)}\nws_clients {len(manager.clients)}\n")


dist = settings.frontend_dist
if dist.exists():
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith(("api/", "docs", "openapi")):
            raise HTTPException(404, "Not found")
        f = (dist / path).resolve()
        if path and f.is_file() and dist.resolve() in f.parents:
            return FileResponse(f)
        return FileResponse(dist / "index.html")
