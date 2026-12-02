"""Best-effort developer telemetry; never dispatches or retries a call."""

import json
import logging
import time
from urllib.request import Request, urlopen

logger = logging.getLogger("call-diagnostics")
_last_heartbeat = 0.0


def _post(settings, path, body):
    base_url, token = settings
    try:
        request = Request(base_url + path, data=json.dumps(body).encode(), method="POST",
                          headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
        with urlopen(request, timeout=3):
            pass
    except Exception:
        logger.warning("Developer telemetry could not be saved")


def heartbeat(settings, state="waiting", detail="Polling backend for queued calls", force=False):
    global _last_heartbeat
    now = time.monotonic()
    if not force and now - _last_heartbeat < 10:
        return
    _last_heartbeat = now
    _post(settings, "/api/internal/diagnostics/heartbeat",
          {"service": "dispatcher", "state": state, "detail": detail})


def call_event(settings, attempt_id, stage, message="", code=None, **refs):
    if settings and attempt_id:
        _post(settings, f"/api/internal/call-attempts/{attempt_id}/diagnostics",
              {"stage": stage, "message": message, "code": str(code) if code is not None else None,
               "refs": {key: str(value) for key, value in refs.items() if value}})
