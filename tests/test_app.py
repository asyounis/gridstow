import base64
import io
import unittest
from unittest.mock import patch

import httpx
import pillow_heif
from PIL import Image

from src import app
from test_cutout import design, item
from test_printing import settings


class AppTests(unittest.IsolatedAsyncioTestCase):
    async def start(self):
        # AnyIO otherwise re-executes unittest/__main__.py outside its package.
        self.enterContext(patch("__main__.__file__", None, create=True))
        await self.enterAsyncContext(app.lifespan(app.site))
        self.client = await self.enterAsyncContext(
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app.app), base_url="http://test"
            )
        )

    async def test_static(self):
        await self.start()
        for path in ["/", "/healthz", "/api.js", *app.MODULES]:
            response = await self.client.get(path)
            self.assertEqual(response.status_code, 200, path)
            self.assertIn(
                "frame-ancestors 'none'", response.headers["content-security-policy"]
            )
        self.assertEqual((await self.client.get("/app.py")).status_code, 404)

    async def test_models(self):
        await self.start()
        params = settings()
        params["plate"].update(width=2, depth=2)
        response = await self.client.post("/plan", json=params)
        self.assertEqual(response.status_code, 200, response.text[:100])
        self.assertIn("meshes", response.json())
        for path in ["/fit-sample", "/download"]:
            for fmt in ["3mf", "stl"]:
                response = await self.client.post(path, json=dict(params, format=fmt))
                self.assertEqual(response.headers["content-type"], "model/" + fmt)
                self.assertEqual(response.headers["cache-control"], "no-store")
                self.assertTrue(
                    response.content.startswith(b"PK" if fmt == "3mf" else b"Grid Stow")
                )
        bad = await self.client.post("/download", json={"format": "bad"})
        self.assertEqual(bad.status_code, 400)

    async def test_photos(self):
        await self.start()
        buf = io.BytesIO()
        pillow_heif.from_pillow(Image.new("RGB", (60, 60), "white")).save(buf)
        response = await self.client.post(
            "/heic", content=buf.getvalue(), headers={"content-type": "image/heic"}
        )
        self.assertEqual(response.headers["content-type"], "image/png")
        image = dict(size=[60, 60], pixels=base64.b64encode(bytes(3600)).decode())
        self.assertIn(
            "corners", (await self.client.post("/capture", json=image)).json()
        )
        data = dict(cutout=design(item()), pack=True)
        self.assertIn("paths", (await self.client.post("/layout", json=data)).json())
        data["cutout"]["items"][0]["points"] = [[1, 2]] * 4097
        self.assertEqual(
            (await self.client.post("/layout", json=data)).status_code, 400
        )

    async def test_limits(self):
        await self.start()
        async def chunks():
            yield b"123"
            yield b"456"

        self.assertEqual(
            (await self.client.post("/plan", content="hi")).status_code, 415
        )
        cross = await self.client.post(
            "/plan", json={}, headers={"sec-fetch-site": "cross-site"}
        )
        self.assertEqual(cross.status_code, 403)
        with patch.dict(app.LIMITS, {"/plan": 5}):
            response = await self.client.post(
                "/plan", content=chunks(), headers={"content-type": "application/json"}
            )
            self.assertEqual(response.status_code, 413)
        app.site.state.rate = app.RateLimit(1)
        self.assertEqual((await self.client.post("/plan", json=[])).status_code, 400)
        self.assertEqual((await self.client.post("/plan", json={})).status_code, 429)
        self.assertEqual((await self.client.get("/healthz")).status_code, 200)

    async def test_busy(self):
        await self.start()
        slots = app.site.state.slots
        borrowers = [object() for _ in range(slots.total_tokens)]
        for borrower in borrowers:
            slots.acquire_on_behalf_of_nowait(borrower)
        try:
            response = await self.client.post("/plan", json=settings())
            self.assertEqual(response.status_code, 503)
            self.assertEqual((await self.client.get("/healthz")).status_code, 200)
        finally:
            for borrower in borrowers:
                slots.release_on_behalf_of(borrower)

    async def test_timeout_and_recovery(self):
        await self.start()
        app.site.state.timeout = 0.001
        self.assertEqual(
            (await self.client.post("/plan", json=settings())).status_code, 504
        )
        app.site.state.timeout = 60
        self.assertEqual(
            (await self.client.post("/fit-sample", json=settings())).status_code, 200
        )
