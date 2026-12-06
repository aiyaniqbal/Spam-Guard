# SpamGuard Changelog

All notable architecture, UI, backend, and tooling changes are recorded here chronologically.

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
