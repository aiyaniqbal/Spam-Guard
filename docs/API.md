# SpamGuard API Reference (v4)

Base URL: `http://127.0.0.1:8000`

## Health

### `GET /health`
Returns server readiness (`"ok"` or `"degraded"`), loaded model version, database connectivity & backend (`"sqlite"` or `"postgresql"`), and local Tesseract OCR binary availability without failing if DB initialization is degraded.

**Response (`200 OK`)**:
```json
{
  "status": "ok",
  "app": "SpamGuard",
  "version": "3.0.0",
  "model_loaded": true,
  "model_version": "spamguard-sms-v3.0.0",
  "database_ok": true,
  "db_backend": "sqlite",
  "ocr_available": true
}
```
When degraded, optional sanitized diagnostic fields (`database_error`, `model_error`, or `startup_error`) are included.

## Prediction & OCR Screenshot Input

### `POST /predict`
Classifies a single message (`1..2000` characters) using the calibrated Word+Char TF-IDF Logistic Regression pipeline and explainable multi-signal rule engine.

- Optional query parameter: `?explain=true` (or body `"explain": true`) includes `plain_explanation`.
- Optional body field: `"source": "text" | "ocr"` (records origin in SQLite history).

**Request**:
```json
{
  "text": "URGENT! Verify OTP 847291 immediately at http://bit.ly/bank-kyc",
  "save_history": true,
  "explain": true,
  "source": "text"
}
```

**Response (`200 OK`)**:
- `verdict`: `"spam" | "ham" | "uncertain"`
- `normalized_label`: `"Spam" | "Not Spam" | "Uncertain"`
- `class_id`: `1` (Spam), `0` (Ham), `-1` (Uncertain)
- `confidence`: percentage certainty (`0..100`)
- `spam_probability`, `ham_probability`, `ml_probability`, `rule_score`, `source`
- `reasons`, `categories`, `indicators`, `benign_signals`, `extracted_urls`, `scan_summary`, `disclaimer`
- `plain_explanation`: optional jargon-free plain-language summary (present when `explain=true`)

**Errors**: `422 Unprocessable Entity` (empty or >2000 chars), `413 Payload Too Large`, `429 Too Many Requests`, `503 Service Unavailable` (only when `save_history=true` and database persistence is unreachable; scans with `save_history=false` run without DB access).

### `POST /predict/image/extract`
Accepts `multipart/form-data` (`file`: PNG, JPEG, or WebP up to 8 MB), preprocesses the screenshot locally via OpenCV (grayscale, dark-mode normalization, denoise, adaptive threshold, deskew), runs local Tesseract OCR, and returns extracted text, word-level confidence scores (`low_confidence` flags), and warnings without storing a history row.

### `POST /predict/image`
Accepts `multipart/form-data` (`file`, `save_history=true`, `explain=false` or `?explain=true`), runs `extract_text_from_image`, and passes the extracted text directly through the unified prediction pipeline with `source="ocr"`. Response matches `/predict` with an added `ocr` object (`extracted_text`, `ocr_confidence`, `word_count`, `words`, `warnings`).

### `POST /predict/batch`
Classifies `1..100` messages in one request. Individual invalid items return `status: "error"` without breaking valid items in the batch.

## Plain-Language Sharing (`/explain`)

- `GET /explain/{history_id}` — Returns JSON `{ "id", "verdict", "plain_explanation", "share_text" }` computed deterministically from the stored record without technical jargon.
- `GET /explain/{history_id}/share-text` — Returns `text/plain; charset=utf-8` ready to copy-paste into messaging apps, combining headline, plain-language warning/reassurance, and `— checked with SpamGuard`.

## History (SQLite)

- `GET /history` — Query parameters: `q`, `verdict` (`all|spam|ham|uncertain`), `source` (`all|text|ocr`), `date_from`, `date_to`, `limit` (`1..200`), `offset`. (Browser requests sending `Accept: text/html` without `application/json` receive the UI.)
- `GET /history/{id}` — Full scan record detail (`404` if missing).
- `DELETE /history/{id}` — Delete a single record (`404` if missing).
- `POST /history/bulk-delete` — Body: `{"ids": ["uuid1", "uuid2"]}`.
- `DELETE /history` — Clear all stored history records.
- `GET /history/export` — Streams filtered records as CSV with `source` column and formula-injection neutralization.

## Analytics & Transparency

- `GET /analytics/summary` — Real KPI counts, percentages, daily UTC trends, and top indicator categories computed exclusively from SQLite records.
- `GET /model/info` — Active model configuration, validation model comparison, untouched test metrics, per-source test breakdown, unseen NCSU positive eval, and separate email experiment metrics.
- `GET /datasets/info` — Verified dataset manifest and dataset quality report.

## Link Inspector

### `POST /links/inspect`
Body: `{"url": "http://192.168.1.5/upi"}`
Performs static structural URL validation and pattern analysis (never visits, fetches, or scrapes submitted URLs). Optional server-side PhishTank lookup runs only when `SPAMGUARD_PHISHTANK_ENABLED=true` and `SPAMGUARD_PHISHTANK_API_KEY` are configured in `.env`.
