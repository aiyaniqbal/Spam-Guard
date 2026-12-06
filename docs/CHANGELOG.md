# SpamGuard Changelog

All notable architecture, UI, backend, and tooling changes are recorded here chronologically.

---

## [2026-12-06] — Harden Vercel Lifespan Resilience, `STORAGE_*` Env Fallbacks & Array `includeFiles`

### Fixed
- **Fix `.vercelignore` Excluding `backend/app/ml/` (Root Cause of Vercel Startup Failure):** Anchored root exclusions in `.vercelignore` with leading slashes (`/ml/`, `/data/`, `/dataset/`, etc.). Previously unanchored `ml/` matched and deleted `backend/app/ml/` during Vercel's `.vercelignore` cleanup step (`ModuleNotFoundError: No module named 'backend.app.ml'`).
- **Top-Level `app` AST Detection & Fallback Route Fix (`api/index.py`):** Moved the diagnostic `try/except` import into `_load_app()`, restored top-level `app = _load_app()`, added `cwd` path guards, and removed the unused `_request: Request` parameter from `_startup_error_route` (which under `from __future__ import annotations` caused FastAPI to return `422` `loc: ["query", "_request"]` instead of the `500` startup diagnostic message).
- **Non-Fatal Startup Lifespan (`backend/app/main.py`):** Wrapped `init_db_manager()` and `load_model_bundle()` inside `lifespan` so transient or invalid Postgres connections never kill ASGI cold start (`FUNCTION_INVOCATION_FAILED`).
- **DB-Optional Inference & Safe 503/500 JSON Errors (`backend/app/api/routes_predict.py`, `backend/app/api/image_predict.py`, `backend/app/api/__init__.py`, `backend/app/core/security.py`):** Made `/predict`, `/predict/batch`, and `/predict/image` open a DB session only when `save_history=True`, converted DB/model dependency errors into clean `503` JSON `detail` responses, and guarded `SecurityMiddleware` so no unhandled exception escapes ASGI after response serialization.
- **Env Var & Driver Edge Cases (`backend/app/core/config.py`, `backend/app/database/db.py`):** Handled quoted empty `DATABASE_URL='""'` gracefully (falling back cleanly to `/tmp/spamguard.db` on Vercel), checked additional Neon/Vercel storage env keys (`POSTGRES_PRISMA_URL`, `STORAGE_DATABASE_URL`, `STORAGE_URL`, `STORAGE_POSTGRES_URL`), mapped `connect_timeout` / default `8s` timeout for `pg8000`, and stripped libpq-only parameters cleanly.
- **Vercel Bundle Globs (`vercel.json`):** Updated `"includeFiles"` glob string to `"{backend/**,artifacts/models/spamguard_sms_v3_lite.json.gz,artifacts/metadata/**,datasets/reports/**}"` (Vercel schema requires a string, not an array, and `"backend/**"` ensures `backend/__init__.py` and all submodules bundle while `backend/tests/` remains excluded via `.vercelignore`).
- **Tests (`backend/tests/test_v4_features.py`):** Added `test_vercel_quoted_empty_url_and_degraded_db_lifespan`.

---

## [2026-12-06] — Fix Vercel `api/index.py` `sys.path` Root Import & Diagnostic Health Check

### Fixed
- **Vercel Serverless Root Import (`api/index.py`, `vercel.json`):** Added explicit project root `sys.path` injection before importing `backend.app.main` (fixing `ModuleNotFoundError: No module named 'backend'` -> `500: FUNCTION_INVOCATION_FAILED` when Vercel loads `/var/task/api/index.py` in isolation) and added `backend/app/**` to `vercel.json` `includeFiles`.
- **URL Quote Sanitization (`backend/app/core/config.py`):** Stripped accidental surrounding quotes around pasted `DATABASE_URL` / `POSTGRES_URL` strings in `normalize_database_url()`.
- **Non-Crashing Diagnostic `/health` (`backend/app/api/routes_health.py`):** Separated model load and DB connectivity checks with sanitized error strings and `db_backend` reporting so `/health` returns structured diagnostics (`200`) instead of `500` even if DB configuration needs adjustment.
- **Regression Test (`backend/tests/test_v4_features.py`):** Added `test_vercel_entrypoint_loads_isolated_without_root_on_sys_path` using `python -P` + `spec_from_file_location`.

---

## [2026-12-06] — Fix Vercel Serverless Bundle Globs (`includeFiles`), `/tmp` Fallback & Safe Error Diagnostics

### Fixed
- **Vercel `includeFiles` Brace Glob (`vercel.json`):** Changed comma-separated string to Vercel brace-expansion syntax `{artifacts/models/spamguard_sms_v3_lite.json.gz,artifacts/metadata/**,datasets/reports/**}` so model and metadata artifacts are packaged into `api/index.py` instead of throwing `FileNotFoundError` (`500`).
- **Vercel Read-Only Filesystem Guard & PgBouncer `NullPool` (`backend/app/core/config.py`, `backend/app/database/db.py`):** Falls back SQLite to writable `/tmp/spamguard.db` when `VERCEL=1` without a Neon `DATABASE_URL` env var, and uses `NullPool` automatically on `VERCEL` or Neon `-pooler` endpoints so frozen serverless sockets never linger across PgBouncer transactions.
- **Secret Hygiene (`.gitignore`, `.vercelignore`):** Explicitly excluded `.env` and `.env.*` (preserving `.env.example`) from Git commits and Vercel uploads.
- **Sanitized Error Reporting (`backend/app/main.py`):** Added unhandled-exception JSON handler stripping any credentials from exception strings so API failures return structured diagnostics instead of opaque `http_500`.

---

## [2026-12-06] — Zero-Dependency Pure-Python ML Runtime & Vercel Bundle Optimization (< 40 MB)

### Added
- **Pure-Python Inference Engine (`backend/app/ml/porter_stemmer.py`, `backend/app/ml/pure_model.py`, `artifacts/models/spamguard_sms_v3_lite.json.gz`):**
  - Exported `spamguard_sms_v3_lite.json.gz` (`538.5 KB`) containing exact TF-IDF word/char vocabularies, IDF weights, logistic coefficients, and intercept.
  - Added `PureTextPipeline` and zero-dependency `PorterStemmer` (`NLTK_EXTENSIONS` parity), verified against `spamguard_sms_pipeline_v3.joblib` across all `2,055` untouched test SMS rows with `0` stem mismatches and `max_abs_diff = 2.69e-11`.
  - Updated `backend/app/ml/model_loader.py` to prefer `spamguard_sms_v3_lite.json.gz`, removing `scipy` (`130.7 MB`), `numpy` (`50.7 MB`), `scikit-learn` (`39.7 MB`), `joblib` (`1.9 MB`), and `Pillow` (`15.5 MB`) from Vercel's serverless lambda (`282.60 MB` -> `< 40 MB`).
- **Tests:** Added `test_pure_python_lite_model_matches_sklearn_parity` in `backend/tests/test_v4_features.py`.

### Changed
- Trimmed `requirements.txt` strictly to lightweight ASGI, DB, and HTTP runtime deps (`fastapi`, `uvicorn`, `pydantic`, `pydantic-settings`, `python-dotenv`, `SQLAlchemy`, `pg8000`, `httpx`, `python-multipart`); moved `scikit-learn`, `numpy`, `joblib`, `Pillow`, and local OCR/training packages into `requirements-local.txt`.
- Made `Pillow` import lazy inside `backend/app/ml/ocr.py` so environments without `Pillow` still boot cleanly and report OCR unavailable gracefully.
- Updated `vercel.json` and `.vercelignore` to package `spamguard_sms_v3_lite.json.gz` instead of `.joblib` artifacts.

---

## [2026-12-06] — Vercel + Neon PostgreSQL Support & Client Browser OCR Fallback

### Added
- **Dual SQLite / Neon PostgreSQL Support (`backend/app/core/config.py`, `backend/app/database/db.py`):**
  - Added `normalize_database_url()` and `Settings.resolved_database_url` supporting `SPAMGUARD_DATABASE_URL` or standard Vercel `DATABASE_URL` / `POSTGRES_URL` (`postgres://` / `postgresql://` -> pure-Python `postgresql+pg8000://`).
  - Updated `DatabaseManager` with SQLite WAL pragma guards (`is_sqlite`), `_prepare_postgres_engine_args()` (`sslmode=require` -> `ssl_context`, serverless pooling), and idempotent `information_schema` column migration for Postgres alongside SQLite `PRAGMA` migration.
  - Added serverless cold-start fallback `ensure_runtime_ready()` in `backend/app/api/__init__.py` and `routes_health.py` so endpoints load model and DB gracefully even if ASGI lifespan is bypassed.
- **Vercel Deployment Configuration (`vercel.json`, `.vercelignore`, `api/`):**
  - Replaced root `api.py` with package `api/__init__.py` (`uvicorn api:app` compatible) and `api/index.py` (Vercel Python serverless ASGI handler) so local `run.bat` and Vercel resolve cleanly without module/directory collisions.
  - Added `vercel.json` (`"framework": null`, Vite frontend static CDN `outputDirectory: "frontend/dist"`, API rewrites including header-aware `/history` routing, strict CSP with `'wasm-unsafe-eval'` / `blob:` for browser WASM OCR).
  - Added `.vercelignore` keeping serverless bundle slim (omitting raw `datasets/`, training scripts, local DBs, `frontend/node_modules/`, and unused email/legacy artifacts).
- **Client-Side Browser OCR Fallback (`frontend/src/lib/browserOcr.js`, `frontend/src/pages/DetectorPage.jsx`):**
  - Installed `tesseract.js` (`7.0.0`) as a lazy-loaded browser chunk (`15.83 kB` bundle wrapper). When server-side Tesseract binary or `opencv-python-headless` is unavailable (`ocr_available: false` or HTTP `503`), `[ image_mount ]` runs WebAssembly OCR privately in the visitor's browser while preserving thumbnail preview, low-confidence token flags, editable text verification, and `source: "ocr"` persistence.
- **Dependencies Split (`requirements.txt`, `requirements-local.txt`):**
  - Trimmed root `requirements.txt` to inference runtime packages + pure-Python `pg8000` to stay within Vercel's serverless bundle size limit and avoid unsigned native DB DLL issues.
  - Moved heavy training/local-only packages (`opencv-python-headless`, `pytesseract`, `pandas`, `nltk`, `huggingface-hub`, `pytest`) into `requirements-local.txt`.

### Removed
- Removed root `api.py` after unifying into `api/__init__.py` and `api/index.py`.

---

## [2026-12-06] — v4 Feature Release: Local OCR Screenshot Input, Plain-Language Explanations & Repo Cleanup

### Added
- **Offline Screenshot OCR (`backend/app/ml/ocr.py`, `backend/app/api/image_predict.py`):**
  - Added local Pillow + OpenCV preprocessing pipeline (grayscale conversion, dark-mode bubble inversion, cubic upscaling, median denoising, Gaussian adaptive thresholding, and +/-15° deskewing).
  - Integrated local Tesseract OCR (`pytesseract`) returning extracted text, average OCR confidence, warnings, and word-level bounding boxes with `<70%` `low_confidence` flags.
  - Added `POST /predict/image/extract` (preview extraction before classifying) and `POST /predict/image` (`multipart/form-data` PNG/JPEG/WebP up to 8 MB feeding straight into unified inference with `source="ocr"`).
  - Updated `SecurityMiddleware` (`backend/app/core/security.py`) with per-route 8 MB upload limits on `/predict/image*`, `/explain` rate-limit protection, and `blob:` in `img-src` CSP for instant thumbnail previews.
  - Added `source` column (`"text"` | `"ocr"`) to `ScanHistory` ORM + idempotent `ALTER TABLE` SQLite migration in `backend/app/database/db.py` + `source` filtering and CSV column export in `ScanHistoryRepository`.
  - Exposed `ocr_available` in `GET /health`.
- **Plain-Language Shareable Explanation Mode (`backend/app/ml/explain.py`, `backend/app/api/routes_explain.py`):**
  - Added deterministic, jargon-free signal-to-template generator (`generate_plain_explanation`) supporting `spam`, `ham`, and `uncertain` verdicts.
  - Added opt-in `?explain=true` / `"explain": true` support on `POST /predict` and `POST /predict/image`.
  - Added `GET /explain/{history_id}` (JSON) and `GET /explain/{history_id}/share-text` (`text/plain` ready-to-paste summary with `— checked with SpamGuard`).
- **Frontend v4 Terminal Integration (`frontend/src/`):**
  - Added `[ text_buffer ]` / `[ image_mount ]` mode switch in `DetectorPage.jsx` with `> mount screenshot.png` drag-and-drop, file browser, `Ctrl+V` clipboard screenshot paste, thumbnail preview, `[review_ocr]` low-confidence word flags, and editable OCR text confirmation before scanning.
  - Created shared `ExplainSummaryBlock.jsx` with collapsed `[explain] plain-language summary available -> expand` trigger, non-dense readable summary bubble, and `copy_explanation()` -> `[copied]` feedback on both `DetectorPage.jsx` and `HistoryPage.jsx` detail drawers.
  - Added `[ocr]` source indicator badges and `source_filter` selector to `HistoryPage.jsx`.
- **Automated Tests & Fixtures:**
  - Added OCR screenshot fixtures under `backend/tests/fixtures/ocr/`.
  - Added `backend/tests/test_v4_features.py` covering explanation templates, jargon exclusion, OpenCV preprocessing, image validation, SQLite schema migration, OCR endpoints, and share-text formatting.

### Changed
- Updated `requirements.txt` with `pytesseract`, `opencv-python-headless`, `Pillow`, and `python-multipart`.
- Updated `.env.example`, `docs/API.md`, and `README.md` with Tesseract system setup instructions and v4 endpoint schemas.

### Removed
- Removed unused legacy v2 root files superseded by the modular `backend/` and `ml/` architecture (legacy model backups remain preserved in `artifacts/legacy/`):
  - `spam.py`
  - `spam.html`
  - `trainmodel.py`
  - `spam_model.pkl`
  - `vectorizer.pkl`

---

## [2026-12-06] — Liminal Terminal UI Rebuild, Density Pass, Shaded ASCII Art & Launcher Hardening

### Changed
- Replaced the vanilla multi-page HTML/CSS/JS frontend with a compiled **React + Tailwind CSS** interface (`frontend/src/`, built to `frontend/dist/`) in the **Liminal Terminal** aesthetic:
  - Verified WCAG AA (`>= 4.5:1`) contrast across both dark (default) and daylight light (`data-theme="light"`) CSS custom properties.
  - Unified `SessionStatusBar` and terminal nav bar into a bounded header (`AppShell.jsx`) with `3rem–4rem` 3-zone vertical breathing space across Detector and subpages.
  - Added static character-weight chiaroscuro ASCII art (`AsciiArt.jsx`): local vault padlock (`/about`), optical shield lens (`/how-it-works`), quiet idle glyphs, and inline verdict marks (`VerdictGlyph`).
- Hardened `run.bat`: auto-detects and stops stale `uvicorn api:app` processes holding port `8000`, checks/builds `frontend/dist/index.html` (`--build`), supports `--test` / `--no-browser`, waits for `/health` before opening browser, and fixed unquoted `&` in `title`.
- Updated `backend/app/main.py`, `backend/app/api/routes_history.py`, and `backend/tests/test_api_integration.py` to serve and validate `frontend/dist/` assets cleanly under `CSP script-src 'self'`.
