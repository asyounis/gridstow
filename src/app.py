"""Grid Stow HTTP entry point. Run with scripts/run.bash or scripts/start.bash."""
import base64
from collections import OrderedDict
from contextlib import asynccontextmanager
import hashlib
import logging
import os
from pathlib import Path
import re
from time import monotonic

import anyio
from anyio import to_process
from starlette.applications import Starlette
from starlette.requests import ClientDisconnect
from starlette.responses import FileResponse, PlainTextResponse, Response
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from .jobs import process, warmup

ROOT = Path(__file__).resolve().parent
STATIC = ROOT / "static"
THREE = ROOT.parent / "node_modules/three"
MODULES = {
    "/three.module.js": THREE / "build/three.module.js",
    "/three.core.js": THREE / "build/three.core.js",
    "/OrbitControls.js": THREE / "examples/jsm/controls/OrbitControls.js",
}
LIMITS = {
    "/heic": 40_000_000,
    "/capture": 15_000_000,
    "/layout": 2_000_000,
    "/plan": 2_000_000,
    "/download": 2_000_000,
    "/fit-sample": 2_000_000,
}
LOG = logging.getLogger("uvicorn.error")


def positive(name, default):
    value = int(os.getenv(name, default))
    if value < 1:
        raise ValueError(f"{name} must be positive")
    return value


class RateLimit:
    """Token buckets for one event loop. Bound memory even for many addresses."""

    def __init__(self, per_minute):
        self.rate = per_minute
        self.clients = OrderedDict()

    def allow(self, address):
        now = monotonic()
        tokens, last = self.clients.pop(address, (self.rate, now))
        tokens = min(self.rate, tokens + (now - last) * self.rate / 60)
        allowed = tokens >= 1
        self.clients[address] = (tokens - int(allowed), now)
        if len(self.clients) > 10000:
            self.clients.popitem(last=False)
        return allowed


@asynccontextmanager
async def lifespan(app):
    assets = [*MODULES.values(), THREE / "examples/fonts/helvetiker_bold.typeface.json"]
    if not all(path.is_file() for path in assets):
        raise RuntimeError("Missing Three.js assets. Run npm ci before starting.")
    state = app.state
    count = positive("GRID_JOBS", 2)
    state.slots = anyio.CapacityLimiter(count + 2)
    state.workers = anyio.CapacityLimiter(count)
    state.timeout = positive("GRID_TIMEOUT", 60)
    state.rate = RateLimit(positive("GRID_RPM", 120))
    await to_process.run_sync(warmup, limiter=state.workers)
    yield


async def api(request):
    state = request.app.state
    path = request.url.path
    if request.headers.get("sec-fetch-site") == "cross-site":
        return PlainTextResponse("Cross-site requests are disabled.", 403)
    expected = "image/heic" if path == "/heic" else "application/json"
    if (
        request.headers.get("content-type", "").split(";")[0].strip().lower()
        != expected
    ):
        return PlainTextResponse("Unsupported content type.", 415)
    if not state.rate.allow(request.client.host if request.client else "unknown"):
        return PlainTextResponse(
            "Too many requests. Try again shortly.", 429, headers={"Retry-After": "5"}
        )
    try:
        state.slots.acquire_nowait()
    except anyio.WouldBlock:
        return PlainTextResponse(
            "Server busy. Try again shortly.", 503, headers={"Retry-After": "2"}
        )
    try:
        limit = LIMITS[path]
        declared = request.headers.get("content-length")
        if declared is not None:
            if not declared.isdecimal() or len(declared) > 20:
                return PlainTextResponse("Invalid content length.", 400)
            if int(declared) > limit:
                return PlainTextResponse("Upload is too large.", 413)
        body = bytearray()
        with anyio.fail_after(30):
            async for chunk in request.stream():
                if len(body) + len(chunk) > limit:
                    return PlainTextResponse("Upload is too large.", 413)
                body.extend(chunk)
        if not body:
            return PlainTextResponse("Missing request body.", 400)
        with anyio.fail_after(state.timeout):
            media, result = await to_process.run_sync(
                process, path, body, cancellable=True, limiter=state.workers
            )
        return Response(result, media_type=media)
    except ClientDisconnect:
        return Response(status_code=400)
    except TimeoutError:
        return PlainTextResponse(
            "Request timed out. Try a smaller design or photo.", 504
        )
    except ValueError as exc:
        return PlainTextResponse(str(exc)[:240].encode("utf-8", "replace"), 400)
    except Exception as exc:
        LOG.error("Worker failed endpoint=%s error=%s", path, type(exc).__name__)
        return PlainTextResponse("Unable to process this request. Please retry.", 500)
    finally:
        state.slots.release()


async def module(request):
    return FileResponse(MODULES[request.url.path], media_type="text/javascript")


async def health(request):
    return PlainTextResponse("ok")


routes = [Route(path, api, methods=["POST"]) for path in LIMITS]
routes += [Route(path, module) for path in MODULES]
routes += [
    Route("/healthz", health),
    Mount("/", StaticFiles(directory=STATIC, html=True)),
]
site = Starlette(routes=routes, lifespan=lifespan)

# Allow only the bundled import map and startup script as inline scripts.
scripts = re.findall(
    rb"<script[^>]*>(.*?)</script>", (STATIC / "index.html").read_bytes(), re.S
)
hashes = " ".join(
    "'sha256-" + base64.b64encode(hashlib.sha256(s).digest()).decode() + "'"
    for s in scripts
)
CSP = (
    "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; "
    "img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self' "
    + hashes
)


async def app(scope, receive, send):
    if scope["type"] != "http":
        return await site(scope, receive, send)
    started = monotonic()
    path = scope["path"]

    async def respond(message):
        if message["type"] == "http.response.start":
            headers = message["headers"]
            headers.extend(
                [
                    (b"content-security-policy", CSP.encode()),
                    (b"x-content-type-options", b"nosniff"),
                    (b"referrer-policy", b"no-referrer"),
                    (b"cache-control", b"no-store" if path in LIMITS else b"no-cache"),
                ]
            )
            if path in LIMITS:
                LOG.info(
                    "endpoint=%s status=%d elapsed_ms=%.0f",
                    path,
                    message["status"],
                    (monotonic() - started) * 1000,
                )
        await send(message)

    await site(scope, receive, respond)
