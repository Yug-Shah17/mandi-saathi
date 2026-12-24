# Mandi Saathi — Handoff Summary

> **Update, 24 December:** The earlier status and vanilla frontend details below are historical. The `gdg/mandi-integration` branch was committed and pushed before this update. The React source is now prepared locally in `frontend/`, with further uncommitted changes: the backend sample-data path was corrected, manual-price provenance and contrast were fixed, same-name markets were disambiguated, and CI was updated for the React test suite. The latest local checks passed 111 React tests, 34 backend tests and 3 React browser tests; one PostgreSQL test was skipped without a dedicated test database. Live government API and Vercel deployment were not checked. The old PWA, ticker and market explorer were not verified as migrated; the old test files remain as references. Do not push or deploy without Yug's confirmation.

**Active worktree:** `work/mandi-worktrees/integration` (branch `gdg/mandi-integration`)  
**Local live server:** `http://127.0.0.1:8790` (started via `work/round2/start-live.command` with `DATA_GOV_IN_KEY`)  
**Uncommitted only:** Nothing has been committed, pushed, or deployed.

---

## 1. Backend & Multi-Region API

* **`backend/prices.py` & `backend/storage.py`**
  * Added `district="All"` support to `fetch_records`, `validate_records`, and `storage.latest()` so queries can return all reporting APMC yards across an entire state instead of only Nashik.
  * Added `get_available_states(commodity)` (5-minute cache) returning only states that currently have active observations for the selected crop.
  * Added `get_available_commodities()` (10-minute cache) returning all live commodities from `data.gov.in` (129+ observed live; normalizes `Soyabean` → `Soybean`).
* **`backend/app.py`**
  * Added `GET /api/states?commodity=...`
  * Added `GET /api/commodities`

---

## 2. Data Reliability, Scenarios & Price-Feed State

* **`dist/data-client.js`**
  * Extended `validRow`, `validate`, `load`, `getDemo`, and `get` to accept `{ state, district }` region objects while staying backward-compatible with existing Nashik/Maharashtra defaults.
  * Preserves honest provenance states (`live`, `cached`, `stale`, `demo`, `unavailable`) with separate cache keys per region/crop.
* **`dist/app.js`**
  * Fixed demonstration scenario math (`defaults[8] = '3200'` and `SCENARIO_PRESETS`):
    * **Distance Trap (`5q`):** Lasalgaon `₹19,100` vs Pimpalgaon `₹18,800` → Lasalgaon wins by `₹300`.
    * **Scale Flip (`25q`):** Lasalgaon `₹97,100` vs Pimpalgaon `₹1,06,800` → Pimpalgaon wins by `₹9,700`.
    * **Vehicle Pooling (`5q`, 60% freight reduction):** `₹160` and `₹1,280` fares → Pimpalgaon wins by `₹1,380`.
  * Prevented example scenario figures from appearing as official prices (`MandiData.setCurrent(null)`, guarded `input` dispatch, localized scenario status, and `restoringScenario` microtask guard against late-resolving API requests).
* **`dist/live-data.js`**
  * Replaced the 4 hardcoded crop pills and manual fetch button with **searchable comboboxes** (`#combo-crop`, `#combo-state`, `#combo-market-a`, `#combo-market-b`) synced to underlying inputs/selects.
  * Automatically fetches live prices when a **Crop** or **State** is selected, and dynamically refreshes available states via `/api/states?commodity=...` (auto-reloading if the previous state lacks the new crop).
  * Sorts markets in **ascending order by `modal_price`** (lowest price per quintal first).
  * Added `getCropSymbol()` (shared on `window.getCropSymbol`) mapping distinct symbols across the 129 live commodities.
  * Supports `?state=...&crop=...&market=...&price=...#compare` URL handoff from `/markets.html`.
* **`dist/ticker-pwa.js`**
  * Placed the live market carousel directly below the **Crop | State | District** controls (removed from the top sticky bar).
  * Auto-shows when prices load, sorts items ascending by `modal_price`, shows a clear message when empty, and syncs `#combo-market-a` / `#combo-market-b` on click.
  * Rebuilt marquee rendering as a **seamless infinite loop** (repeats short lists to fill viewport width) with a **constant `90 px/s` speed** and clean animation restart across crop/state changes.
  * Hidden `#pwa-install-btn` until `beforeinstallprompt` fires.

---

## 3. UI, Branding & Multi-Page Architecture

* **`DESIGN.md`:** Added Wise-inspired Agri-Fintech design specification (`#103526` forest, `#9fe870` lime, `#f4f6f1` canvas, `#ffffff` surfaces, `Plus Jakarta Sans` + `tabular-nums`).
* **`dist/design-system.css`:** Single unified stylesheet replacing the 6 conflicting legacy CSS files (`style.css`, `impeccable.css`, `market.css`, `results.css`, `calculator.css`, `app-theme.css`) across all pages.
  * Fixed the previously corrupted `@keyframes tickerMarquee` (`0%` → `-50%`).
  * Kept **Market A** and **Market B** side-by-side down to `680px` width (stacking only on mobile).
  * Fixed `390px` mobile overflow (`min-width: 0` on `.card`, clipped `.ticker-viewport`).
* **`dist/icon.svg` & header brand mark:** Replaced the old gradient balance icon with a minimal geometric mark (`#9fe870` badge, `#103526` stroke).
* **`dist/hero-mandi.jpg`:** Custom zero-text isometric hero illustration generated via Nano Banana (farmer comparing nearby tempo route vs distant truck route with harvest crates and balance scale).
* **Multi-page site (all sharing `design-system.css`, identical header, nav, and compact author footer):**
  * **`dist/index.html`:** Hero + large `hero-mandi.jpg` (removed hardcoded Onion harvest card), searchable `Crop | State | District` toolbar, live carousel, side-by-side Market A/B comparison (removed duplicate `#crop` text box and `#fetch-live-btn` / `#mode-demo-btn`), collapsible `<details>` break-even/fare guide, Hold vs. Sell, CSV import, and Farmer Helplines.
  * **`dist/markets.html`:** Live State Mandi Explorer (Crop, State, District, search, ascending price table, 1-click `Compare` handoff to `/`).
  * **`dist/scenarios.html`:** Clean breakdown of the Distance Trap, Scale Flip, and Vehicle Pooling scenarios.
  * **`dist/about.html`:** Net realization formula, provenance rules, official portals (`e-NAM`, `data.gov.in`, `MSAMB`), and helplines.
* **Compact Author Footer (all 4 pages):** Restored `Made with ❤️ by Yug Shah`, GitHub (`https://github.com/Yug-Shah17`), LinkedIn (`https://www.linkedin.com/in/yug-shah-lnkdn/`), `Agmarknet / data.gov.in` attribution, and disclaimer (`92px` tall).
* **`dist/sw.js`:** Bumped cache to `mandi-saathi-v20-seamless-ticker`, caching all 4 HTML pages, `design-system.css`, and `hero-mandi.jpg`.

---

## 4. Tests & Verification

* **`package.json`:** Updated `npm test` to run all 6 JS suites (`test-calculations.cjs`, `test-fare.cjs`, `test-import.cjs`, `test-data-client.cjs`, `test-live-data.cjs`, `test-scenarios.cjs`).
* **Added:** `test-live-data.cjs`, `test-scenarios.cjs`.
* **Updated:** `test_browser.py` (uses `#combo-crop` combobox, checks ascending `modal_price` order, checks offline reload via crop selection, verifies `axe-core` WCAG 2.1 AA and `390px` mobile zero horizontal overflow).
* **Latest verified results (all passing):**
  * `npm test`: **6/6 suites passed**
  * `test_backend` & `test_data_integrity`: **19/19 passed**
  * `test_browser`: **3/3 passed**
  * Live server `Amla(Nelli Kai)` in `Madhya Pradesh` ticker speed check: `90 px/s` exact (`scrollWidth: 1915px`, `duration: 10.64s`, seamless loop).
  * `http://127.0.0.1:8790` endpoints `/`, `/markets.html`, `/scenarios.html`, `/about.html`, `/design-system.css`, `/hero-mandi.jpg`: all **`200 OK`**.

---

## 5. Notes for Next Steps

* Production deployment still needs `DATA_GOV_IN_KEY` added in **Vercel → Settings → Environment Variables** (never commit keys to Git).
* Older unused legacy files (`dist/style.css`, `dist/impeccable.css`, `dist/market.css`, `dist/market.js`, `dist/results.css`, `dist/calculator.css`, `dist/app-theme.css`, `dist/fields.svg`) are still sitting on disk in `integration/dist/` (no longer referenced by any HTML page) and can be deleted during final cleanup.
* `integration/` has uncommitted edits ready for review and commit when desired.

## 6. Coordinator review update

* Independent review reproduced two unresolved completeness issues: a district-only cache can be reused for a statewide query, and the state/commodity lookup functions read only the first upstream page. The implementation is not yet ready for deployment.
* A candidate backend fix was tested in `work/review-round/feature/` but rejected after review because it could lose statewide cache fallback and fail on large datasets or repeated pages. It has not been integrated.
* `dist/markets.html` now constructs external text safely; the ticker loading message uses text content. `dist/sw.js` is now `mandi-saathi-v21-safe-markets` so clients can receive the updated assets.
* Added a browser regression test for HTML-like market and crop names. Current verification: 6 JavaScript suites, 19 backend/data-integrity tests, and 4 browser tests passed. Live local status showed a configured government key and SQLite storage.
* The eight obsolete files named above have not been removed. Two are tracked and `dist/impeccable.css` contains pre-existing edits; preserve them until cleanup is agreed and reviewed.
* A Vercel project listing was denied for the `yug-shah17` scope. Connection access must be authorized before project configuration can be inspected. A government key alone does not enable persistent PostgreSQL caching or the protected cron endpoint; `DATABASE_URL` and `CRON_SECRET` are needed for those features.

## 7. Data integrity fixes and verification

* Statewide price responses use an atomic, separate state/crop snapshot. District-only observations no longer masquerade as a complete statewide cache, and a prior snapshot remains available on upstream failure. Successful statewide observations are also saved for district readiness.
* State and commodity lookups request additional pages within a five-page and time budget. API responses expose `data_status` (`complete`, `partial`, `unavailable`) and `reason` alongside the existing array fields. A partial scan is shown to users as partial, not represented as a complete directory. Previously complete lists are retained with a partial warning when refresh fails.
* The main page and markets explorer preserve the selected state during partial/unavailable lookups and ignore out-of-order responses. The main page translates lookup notices into English, Hindi and Marathi. The service-worker cache is `mandi-saathi-v22-lookup-integrity`.
* Verification: 6 JavaScript suites passed; 34 backend, SQLite and data-integrity tests passed; one PostgreSQL test skipped because `TEST_DATABASE_URL` was not configured; 6 Playwright browser tests passed. Independent review found no new release blocker.
* A real-key local test returned 24 onion states and 43 Maharashtra onion records. The crop lookup returned 205 crop names and was correctly marked partial at its page bound. The government API does not guarantee a stable snapshot across pages, and statewide price fetches still fail closed beyond 1,000 returned rows. Test PostgreSQL against a dedicated database before relying on it in production.
* Port 8790 was restarted with the existing key in its process environment and runs the current backend. No push or deployment was made.

## 8. Showcase design and pending ticker issue

* Added `dist/showcase-hero.css` for the shared header/navigation and comparison-page hero, and `dist/showcase-calculator.css` for the comparison form, fare controls and results. Stylesheets are linked on relevant pages and cached under `mandi-saathi-v23-showcase`.
* At 320 and 390 px, the navigation fits without page overflow and links are 44 px high. Fare controls measured 44–46 px. New CSS passed the Impeccable targeted detector and the six browser tests. Six JavaScript suites and 34 backend/storage tests passed.
* Independent review identified an existing provenance issue where ticker and calculator may show different sources. A proposed repair in `work/ui-overhaul/ticker` is NOT integrated because same-name market selection and scenario loading still have defects. Review and fix before relying on ticker selection.
* Current port 8790 was restarted without a government API key because the earlier key-bearing process had stopped. The preview has no configured upstream key; demo/cached status should be checked. The key was not saved to files. Use the existing hidden-input launcher if live data is needed.
* OpenCode's free-model attempts stalled. Antigravity supplied the visual styles; all edits remain uncommitted. No push or deployment.
