"""WebSocket connection manager / in-process event bus.
Swap `broadcast` for Redis pub/sub when running multiple API replicas."""
import json
from fastapi import WebSocket


class ConnectionManager:
    def __init__(self):
        self.clients: set[WebSocket] = set()

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.clients.add(ws)

    def disconnect(self, ws: WebSocket):
        self.clients.discard(ws)

    async def broadcast(self, messages: list[dict]):
        if not self.clients or not messages:
            return
        payload = [json.dumps(m, default=str) for m in messages]
        dead = []
        for ws in list(self.clients):
            try:
                for p in payload:
                    await ws.send_text(p)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


manager = ConnectionManager()
