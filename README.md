<div align="center">

# Mandi Saathi · मंडी साथी

**The highest headline price isn't always the best deal.**

Compare wholesale APMC prices across India, subtract transport and mandi fees, and see where you actually take home more.

[![Live Demo](https://img.shields.io/badge/Live-mandi--saathi--live.vercel.app-103526?style=for-the-badge)](https://mandi-saathi-live.vercel.app)
[![Languages](https://img.shields.io/badge/Languages-EN%20%7C%20MR%20%7C%20HI-9fe870?style=for-the-badge&labelColor=103526)](https://mandi-saathi-live.vercel.app)
[![Stack](https://img.shields.io/badge/Stack-React%20%2B%20FastAPI-0f172a?style=for-the-badge)](frontend/)
[![Data](https://img.shields.io/badge/Data-Agmarknet%20%2F%20data.gov.in-1d4ed8?style=for-the-badge)](https://data.gov.in)

**[Launch App →](https://mandi-saathi-live.vercel.app)** · [API Reference](#-api-endpoints) · [Local Setup](#-local-development) · [Operations](OPERATIONS.md)

</div>

---

## Why Mandi Saathi?

A distant market can quote a higher price per quintal and still leave you with **less cash in hand** once vehicle fare, loading, and statutory mandi cess are deducted.

Mandi Saathi turns raw APMC price quotes into a clear side-by-side **net realization** comparison — so the decision is based on take-home money, not headline rates.

## Key Features

| Feature | What it does |
| --- | --- |
| **Live APMC Rate Feed** | Pulls current wholesale observations from Agmarknet via `data.gov.in` with honest provenance labels (`live`, `cached`, `stale`, `demo`, `unavailable`). |
| **Net Realization Comparison** | Side-by-side **Market A vs. Market B** breakdown subtracting transport fare and mandi fees. |
| **Decision Tools** | Interactive break-even chart, max extra transport allowance, **Hold vs. Sell** quick check, and scenario presets. |
| **Trilingual UI & Voice** | Full **English**, **Marathi (मराठी)**, and **Hindi (हिंदी)** support with `/api/tts` audio readout and device-speech fallback. |
| **Shareable Verdict** | One-tap WhatsApp summary and clipboard export. |

## Architecture

```mermaid
flowchart LR
    U[Browser / Mobile] --> R[React + Vite UI<br/>frontend/ → dist/]
    R --> API[FastAPI Backend<br/>backend/app.py]
    API --> DG[Agmarknet<br/>data.gov.in API]
    API --> DB[(SQLite / Postgres<br/>optional cache)]
    API --> TTS[TTS Service<br/>/api/tts]
```

## API Endpoints

| Endpoint | Purpose |
| --- | --- |
| `GET /api/mandi-prices` | Returns market observations for `state`, `district`, and `commodity` with provenance metadata. |
| `GET /api/commodities` | Lists available commodities with `data_status` (`complete`, `partial`, `unavailable`). |
| `GET /api/states?commodity=` | Lists states with active observations for a selected crop. |
| `GET /api/tts?text=&lang=` | Synthesizes spoken verdict audio (`en`, `hi`, `mr`). |
| `GET /api/status` | Reports API key configuration and storage mode without exposing secrets. |
| `GET /api/readiness` | Reports cached observation freshness and storage health. |

## Project Structure

```text
mandi-saathi/
├── frontend/       # React + TypeScript + Vite source
├── dist/           # Production frontend bundle served by FastAPI
├── backend/        # FastAPI application, price fetcher, and storage layer
├── api/            # Vercel serverless entrypoints importing backend.app:app
├── .github/        # CI workflow (React tests, build, backend, PostgreSQL, Playwright)
├── OPERATIONS.md   # Deployment, data provenance, and troubleshooting
└── .env.example    # Environment variable template (no secrets)
```

## Local Development

```bash
# Install dependencies
npm ci
npm ci --prefix frontend
python -m pip install -r requirements-dev.txt

# Build frontend
npm run build --prefix frontend

# Run backend + built frontend
uvicorn backend.app:app --reload
```

Set `DATA_GOV_IN_KEY` in your server environment (see [`.env.example`](.env.example) for optional `DATABASE_URL`, `CRON_SECRET`, and `SENTRY_DSN`). Never commit API keys or put them in frontend files.

## Verification

```bash
# React unit tests
npm test

# Backend & data-integrity tests
python -m unittest test_backend test_data_integrity test_lookup_integrity test_snapshots -v

# Playwright browser tests
python -m unittest test_react_browser -v
```

---

<div align="center">

Data sourced from **Agmarknet** via **data.gov.in** · Made by [Yug Shah](https://github.com/Yug-Shah17)

</div>
