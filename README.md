# Mandi Saathi (मंडी साथी)

> **"The highest price isn't always the best deal."**  
> Compare wholesale APMC market prices across India, subtract transport and mandi fees, and see where you actually take home more.

- **Live site:** https://mandi-saathi-live.vercel.app
- **Languages:** English, Marathi (मराठी), and Hindi (हिंदी)

## What it does

- **Live mandi comparison:** Fetches current wholesale rates from Agmarknet via `data.gov.in` (with clear labeling when showing demo or cached data).
- **Net realization breakdown:** Compares gross value, transport fare, and statutory fees side by side for two markets.
- **Decision tools:** Break-even chart, maximum extra transport allowance, Hold vs. Sell quick check, and scenario presets.
- **Voice readout & sharing:** Trilingual spoken summary (`/api/tts` with device-speech fallback) and WhatsApp/clipboard export.

## Project structure

- `frontend/` — React + TypeScript + Vite source
- `dist/` — Built frontend bundle served by FastAPI
- `backend/` — FastAPI backend (`/api/mandi-prices`, `/api/commodities`, `/api/states`, `/api/tts`, `/api/status`, `/api/readiness`)
- `api/` — Vercel serverless entrypoints importing `backend.app:app`

## Local development

```bash
npm ci
npm ci --prefix frontend
npm run build --prefix frontend
python -m pip install -r requirements-dev.txt
```

Set `DATA_GOV_IN_KEY` in your environment (see `.env.example` for optional variables like `DATABASE_URL` and `CRON_SECRET`). Never commit API keys or put them in frontend files.

## Tests

```bash
npm test
python -m unittest test_backend test_data_integrity test_lookup_integrity test_snapshots -v
python -m unittest test_react_browser -v
```

See [OPERATIONS.md](OPERATIONS.md) for deployment, data-provenance states, and troubleshooting.

## Data source

Wholesale market observations are sourced from Agmarknet via `data.gov.in`.
