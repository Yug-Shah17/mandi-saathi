# Mandi Saathi React frontend

This directory contains the editable React, TypeScript and Vite source for the website. The FastAPI backend lives in `../backend/`.

```sh
cd frontend
npm ci
npm test
npm run build
```

The build is written to `frontend/dist/`. The backend currently serves the separate, committed `../dist/` directory; building here does not update the served website. Review and synchronize a tested build into `../dist/` before releasing frontend changes.

For full repository checks, install root dependencies with `npm ci` from the repository root and Python dependencies from `requirements-dev.txt`. Then run `npm test`, `python -m unittest test_backend test_data_integrity test_lookup_integrity test_snapshots test_postgres -v`, and `python -m unittest test_react_browser -v` after installing Playwright Chromium. PostgreSQL checks require a dedicated `TEST_DATABASE_URL`; without it they are skipped. The old `npm run test:legacy` and `test_browser.py` target the previous vanilla-JavaScript website and do not pass against the React replacement. Keep them as migration references, not as proof that all previous features are present.

For development against the local backend, start the backend separately, then run `VITE_API_PROXY=http://127.0.0.1:8790 npm run dev` from this directory. Configure government API credentials only on the backend, never in frontend source or Vite environment variables.
