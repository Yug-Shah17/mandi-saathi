# Mandi Saathi operation and verification

## Start locally

The current local checkout includes an ignored, project-local Python runtime and dependencies. Double-click `start-local.cmd` or run `powershell -File .\run-mandi.ps1`. It serves the frontend and API at http://127.0.0.1:8765/. The old static-only launcher is replaced.

For a fresh clone, install a supported Python 3.12–3.14 distribution from the official publisher, then run:

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --require-hashes --only-binary=:all: -r requirements.txt
powershell -File .\run-mandi.ps1
```

The launcher checks `MANDI_PYTHON`, `.venv\Scripts\python.exe`, `.runtime\python.exe`, then the `python` command. It reads only the literal `DATA_GOV_IN_KEY` assignment from the existing parent `set-keys.ps1` if the variable is unset; it does not execute that file or load other providers' credentials. Without a key, explicitly labelled demo mode remains usable.

## Price contract

- `live`: validated official observations, all reported today or yesterday in India, retrieved successfully from the upstream API.
- `cached`: previously fetched, validated official observations; their reporting dates remain visible.
- `stale`: at least one observation is older than yesterday. Verify current prices before travelling.
- `demo`: illustrative examples, with no observation date and no claim to be official observations. Demo records are never saved as official observations.
- `unavailable`: no usable observations or examples for the requested crop/region. Manual calculation remains available.

Each official row requires an explicit non-future date, matching crop/region, a market name and finite prices with `0 <= min <= modal <= max` and `modal > 0`. Duplicate market/variety/grade observations use the latest report date. The picker and ticker share one data client. The ticker never invents price-change figures. A comparison across different dates, varieties or grades shows a warning. User-entered and CSV-imported prices are identified separately in results and sharing.

The government resource is a current-daily feed, not an intraday trading or buyer-offer feed. A modal price is not a guaranteed sale price. The app rejects a truncated response instead of presenting it as complete. Only one bounded upstream request is made per refresh; successful stored observations are reused for five minutes.

## Storage and deployment

- Local default: SQLite in the ignored `data/mandi-saathi.sqlite3` file. Keep this file when updating the app. Include it in an appropriate backup plan before relying on local history.
- Shared production storage: set `DATABASE_URL` to a PostgreSQL connection URL from your chosen provider. PostgreSQL tables and integrity constraints are created by the storage adapter. Use a dedicated preview/test database when testing changes.
- Vercel's local `/tmp` SQLite file is temporary. A configured PostgreSQL URL is required for durable observations across function instances/deployments. The refresh endpoint refuses a serverless scheduled refresh without it.
- `server.py` exports the shared FastAPI `app`. Static frontend assets remain in `dist/`. Public API paths stay `/api/mandi-prices`, `/api/status`, `/api/readiness`, `/api/tts`.
- `vercel.json` selects FastAPI and schedules `/api/refresh` once daily at 13:15 UTC (18:45 India time). This configuration takes effect only after an authorized deployment. Set `CRON_SECRET` in the deployment environment; the endpoint requires an exact bearer token, never a query-string secret.
- You can also run `python -m backend.ingest` through a suitable scheduler. A failed, stale or unpersisted refresh exits nonzero.

No production deployment, database service or external monitoring account was provisioned by this change. Configure those in the intended environment before calling the application production-ready. Provider hosting, database and monitoring plans may have charges; no paid service was activated.

## Monitoring and security

`/api/status` checks that the application is serving. `/api/readiness` checks that stored onion observations are available and recent; it returns 503 when degraded without spending an upstream request. This is an initial crop-specific readiness check, not proof that every crop is available. Monitor scheduled-refresh failures as well as readiness.

Backend logs include request IDs, route paths, status codes, latency and refresh outcomes. The frontend reports only error category and script location; it never sends error text, form values or full URLs. Set `SENTRY_DSN` only if you want external error reporting. Request details, breadcrumbs, user identity and exception values are scrubbed before sending. Actual external delivery is not tested until a project is connected.

API/TTS inputs are bounded. A per-worker limiter bounds request volume; distributed deployments need appropriate edge rate limits. API keys are read from environment variables, never embedded in browser code. A previously hardcoded API-key default was removed from the price handler; rotate that credential if it is active or has been exposed. This change does not erase Git history or rotate provider credentials.

Speech retains the existing server-audio path and device-speech fallback. The server path is a legacy Google Translate endpoint with no production availability guarantee. Long/failed requests fall back to the device. Automated tests verify fallback invocation and language selection with simulated voices; audible quality and actual installed voices require a physical-device check.

## Checks

```powershell
.\.venv\Scripts\python.exe -m pip install --require-hashes --only-binary=:all: -r requirements-dev.txt
npm ci --ignore-scripts
npm test
.\.venv\Scripts\python.exe -m unittest test_backend test_data_integrity test_postgres -v
.\.venv\Scripts\python.exe -m playwright install chromium
.\.venv\Scripts\python.exe -m unittest test_browser -v
```

For an installed Chrome instead of a downloaded test browser, set `PLAYWRIGHT_CHANNEL=chrome`. Set `PLAYWRIGHT_NODEJS_PATH` to an installed Node executable if needed. Run one browser verification process at a time on this laptop.

`test_postgres.py` skips unless a dedicated `TEST_DATABASE_URL` is explicitly supplied. It writes and removes only its uniquely named test row. Never point it at production. GitHub Actions provisions a disposable PostgreSQL service for this integration check, then runs browser tests and uploads screenshots. The workflow itself has not run remotely until pushed. Action references are pinned to the official repositories' verified commit IDs.

Browser tests cover five crops, picker synchronization, calculation, three languages, WhatsApp URL/clipboard content, mocked speech fallback, CSV import, a real service-worker offline reload with saved observations, mobile overflow, keyboard activation and serious/critical axe-core findings. They do not prove every possible accessibility issue is absent. Perform a real phone/screen-reader and audible-speech check before release.

## Evidence and source versions

- FastAPI 0.162.3, Pydantic 2.14.3, Uvicorn 0.54.0, HTTPX 0.28.1, Psycopg 3.3.8, Sentry SDK 2.74.0, Playwright 1.65.0, axe-core 4.14.0. Dependencies are locked; installation scripts were not used for npm packages, and Python dependencies used hash-verified binary wheels.
- Verification runtime: official CPython 3.14.10 embedded distribution, checked against the publisher's SHA-256 and a valid Python Software Foundation Authenticode signature. It is project-local; quarantined runtimes and antivirus settings were left alone.
- Official references: [FastAPI features](https://fastapi.tiangolo.com/features/), [FastAPI on Vercel](https://vercel.com/docs/frameworks/backend/fastapi), [HTTPX timeouts](https://www.python-httpx.org/advanced/timeouts/), [Playwright CI](https://playwright.dev/docs/ci-intro), [axe-core](https://github.com/dequelabs/axe-core), [Python 3.14.10](https://www.python.org/downloads/release/python-31410/).
