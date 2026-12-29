"""Structured JSON logging. Never log passwords, tokens, MFA secrets or API keys."""
import json
import logging
import sys
from datetime import datetime, timezone


class JsonFormatter(logging.Formatter):
    def format(self, record):
        out = {"timestamp": datetime.now(timezone.utc).isoformat(), "level": record.levelname,
               "service": record.name, "event": record.getMessage()}
        extra = getattr(record, "ctx", None)
        if extra:
            out.update(extra)
        return json.dumps(out)


def setup_logging():
    h = logging.StreamHandler(sys.stdout)
    h.setFormatter(JsonFormatter())
    root = logging.getLogger("sentinelx")
    root.handlers = [h]
    root.setLevel(logging.INFO)
    root.propagate = False
