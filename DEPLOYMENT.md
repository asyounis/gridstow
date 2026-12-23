# Running Grid Stow

## Local testing

Use Python 3.12 or newer and npm. The tested interpreter is Python 3.14.

```bash
./scripts/make_env.bash
./scripts/run.bash
```

Open [Grid Stow](http://127.0.0.1:8765). Stop it with Ctrl+C. Repeat setup after dependency changes. The local launcher uses the project's virtual environment, always binds to loopback and ignores proxy headers. To use another local port, run `PORT=9000 ./scripts/run.bash`. Restart after backend changes or edits to inline scripts in index.html.

Run the full suite with `.venv/bin/python -m unittest discover -s tests`.

## Hosted service

Use a Python web service with npm at build time and support for child processes. Start with a single instance behind the provider's HTTPS proxy. No database, persistent volume, desktop slicer or API key is required.

1. Check that the deployed revision includes `src/`, `scripts/`, both package JSON files, and `requirements.txt`. Include tests and `requirements-dev.txt` for verification. Keep local output, environments and secrets outside the build. A Git-connected host sees only committed and pushed files.
2. Select Python 3.14 and run the following build command from the repository root.

   ```bash
   python3 -m pip install -r requirements.txt && npm ci --omit=dev --no-audit --no-fund
   ```

3. Keep `node_modules/three` in the runtime filesystem. It contains the browser modules and the font used to build lettering. Run `./scripts/start.bash` with the same Python environment used for the build. Set `PYTHON` if the executable is elsewhere.
4. Route public HTTPS traffic to the service at the root path. Set the health check to `GET /healthz` and expect HTTP 200 with body `ok`. Startup checks the worker, native libraries, Three.js and label font. Health probes do not generate models.
5. Set the proxy's request size limit to accommodate 40,000,000 bytes for HEIC uploads. Allow time for a 30-second upload and a 60-second job plus response transfer. Check platform limits before launch.
6. Set up edge request limits, memory limits and restart on failure. Monitor CPU, peak memory, worker failures, job duration, HTTP 429/503/504 rates and bandwidth. Test representative large cutouts and images on the target host before increasing concurrency.

## Runtime settings

| Variable | Default | Purpose |
| --- | --- | --- |
| HOST | 0.0.0.0 | Hosted listener. Use the local launcher for private testing. |
| PORT | 8765 | Use the port assigned by the host. |
| GRID_JOBS | 2 | Maximum simultaneous image and geometry workers. Two additional requests may upload or wait. Excess jobs get HTTP 503. |
| GRID_TIMEOUT | 60 | Seconds for queueing and computation combined. Expired jobs return HTTP 504 and running work is terminated. |
| GRID_RPM | 120 | Per-client API token capacity and refill rate per minute. Exhaustion returns HTTP 429. |
| FORWARDED_ALLOW_IPS | unset | Comma-separated trusted proxy IPs or networks. Unset disables forwarded headers. |

Use positive integers for the three GRID settings. The launcher uses one Uvicorn process. Each replica has independent limits, so enforce shared quotas at the edge if scaling out. Behind a proxy, configure its trusted addresses or clients may share a single rate limit. Require the proxy to sanitize forwarded headers and restrict direct access to the origin. See [Uvicorn proxy settings](https://uvicorn.dev/settings/).

## Uploads and privacy

The browser sends grayscale pixels for outline detection and uploads original HEIC or HEIF files for conversion. The app processes photos in memory. It does not write photos, designs or generated files to disk. Workers keep bounded in-memory caches of geometry and lettering. API responses use no-store. Application request logs include endpoint, status and elapsed time. Check the host's own access logs, request buffering and retention settings before publishing a privacy notice.

Per-request limits are 40 MB for HEIC, 15 MB for grayscale capture and 2 MB for other API requests. HEIC decoding accepts up to 64 megapixels. A cutout can have up to 64 objects, 4,096 points per outline and 16,384 points total. Review the [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) when changing upload handling.

## Release checks

- Check the health URL over HTTPS and open the home page in a fresh browser.
- Export a labeled box in 3MF and STL, a split baseplate ZIP and a cutout from a sample photo. Check dimensions and colors in your slicer.
- Verify independent clients receive separate rate limits through the actual proxy. Check logs for unexpected error rates and confirm photos and labels are absent.
- Retain the last working revision for rollback. Rebuild and redeploy that revision if startup or export checks fail.
