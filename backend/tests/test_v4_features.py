"""Unit and ASGI integration tests for SpamGuard v4 OCR & Plain Explanation features."""
from __future__ import annotations

import asyncio
import io
import sqlite3
import tempfile
from pathlib import Path
from unittest.mock import patch

import httpx
from PIL import Image

from backend.app.core.config import Settings, normalize_database_url
from backend.app.database.db import DatabaseManager, get_db_manager
from backend.app.main import create_app
from backend.app.ml.explain import (
    MAX_EXPLANATION_CHARS,
    format_shareable_explanation,
    generate_plain_explanation,
)
from backend.app.ml.ocr import (
    ImageTooLargeError,
    NoTextDetectedError,
    UnsupportedImageError,
    extract_text_from_image,
    preprocess_screenshot_for_ocr,
    resolve_tesseract_cmd,
)

FIXTURES_DIR = Path(__file__).resolve().parent / "fixtures" / "ocr"


def test_explain_templates_cover_signals_and_no_jargon() -> None:
    sample_signals = [
        {"id": "otp_solicitation", "category": "financial", "label": "Requests OTP"},
        {"id": "kyc_suspension_threat", "category": "financial", "label": "KYC claim"},
        {"id": "upi_payment_lure", "category": "financial", "label": "UPI fee"},
        {"id": "delivery_lure", "category": "phishing", "label": "Parcel fee"},
        {"id": "prize_claim", "category": "promotional", "label": "Lottery prize"},
        {"id": "ip_based_url", "category": "phishing", "label": "Raw IP"},
        {"id": "shortened_url", "category": "phishing", "label": "Shortened URL"},
        {"id": "urgency_pressure", "category": "social_engineering", "label": "Urgency"},
    ]

    for sig in sample_signals:
        txt = generate_plain_explanation("spam", [sig], [], confidence=91.5)
        assert 40 <= len(txt) <= MAX_EXPLANATION_CHARS
        lower = txt.lower()
        for forbidden in ("ml_prob", "rule_score", "tfidf", "logistic", "vectorizer", "class_id"):
            assert forbidden not in lower
        assert "don't share" in lower or "never ask" in lower or "official" in lower

    ham_txt = generate_plain_explanation("ham", [], [{"id": "benign_receipt_format"}], confidence=88.0)
    assert "no scam indicators found" in ham_txt.lower()
    assert len(ham_txt) <= MAX_EXPLANATION_CHARS

    uncertain_txt = generate_plain_explanation("uncertain", [], [], confidence=52.0)
    assert "mixed signals" in uncertain_txt.lower()
    assert len(uncertain_txt) <= MAX_EXPLANATION_CHARS

    shared = format_shareable_explanation("spam", generate_plain_explanation("spam", [sample_signals[0]]))
    assert shared.startswith("Heads up")
    assert shared.endswith("— checked with SpamGuard")


def test_ocr_preprocessing_validation_and_extraction() -> None:
    scam_bytes = (FIXTURES_DIR / "scam_screenshot.png").read_bytes()
    ham_bytes = (FIXTURES_DIR / "ham_screenshot.png").read_bytes()
    blurry_bytes = (FIXTURES_DIR / "blurry_screenshot.jpg").read_bytes()
    blank_bytes = (FIXTURES_DIR / "blank_no_text.png").read_bytes()

    # Preprocessing returns thresholded binary array cleanly for light, dark-mode, blurry, and blank fixtures
    for raw in (scam_bytes, ham_bytes, blurry_bytes):
        with Image.open(io.BytesIO(raw)) as img:
            processed = preprocess_screenshot_for_ocr(img)
            assert processed.ndim == 2
            assert processed.shape[0] > 100 and processed.shape[1] > 100

    # Format and size checks
    try:
        extract_text_from_image(b"not an image at all")
        assert False, "Expected UnsupportedImageError"
    except UnsupportedImageError:
        pass

    try:
        extract_text_from_image(b"x" * 128, max_bytes=64)
        assert False, "Expected ImageTooLargeError"
    except ImageTooLargeError:
        pass

    # Deterministic OCR token assembly & low-confidence warning check
    mock_dict = {
        "text": ["", "URGENT!", "Verify", "OTP", "847291"],
        "conf": [-1, 95.0, 92.0, 61.0, 94.0],
        "left": [0, 10, 80, 150, 210],
        "top": [0, 10, 10, 10, 10],
        "width": [0, 60, 55, 45, 70],
        "height": [0, 20, 20, 20, 20],
        "block_num": [0, 1, 1, 1, 1],
        "par_num": [0, 1, 1, 1, 1],
        "line_num": [0, 1, 1, 1, 1],
    }
    with patch("pytesseract.image_to_data", return_value=mock_dict):
        res = extract_text_from_image(scam_bytes)
        assert res.extracted_text == "URGENT! Verify OTP 847291"
        assert res.word_count == 4
        assert res.ocr_confidence == 85.5
        assert any(w.low_confidence and w.text == "OTP" for w in res.words)
        assert len(res.warnings) == 1

    # Blank / zero-word output must raise NoTextDetectedError
    with patch("pytesseract.image_to_data", return_value={"text": ["", "  "], "conf": [-1, -1]}):
        try:
            extract_text_from_image(blank_bytes)
            assert False, "Expected NoTextDetectedError"
        except NoTextDetectedError:
            pass

    # If host Tesseract binary is actually installed, also run real live extraction check
    if resolve_tesseract_cmd():
        real_res = extract_text_from_image(scam_bytes)
        assert "URGENT" in real_res.extracted_text.upper() or "OTP" in real_res.extracted_text.upper()


async def _run_v4_integration() -> None:
    with tempfile.TemporaryDirectory() as td:
        db_path = Path(td) / "legacy_upgrade.db"
        # Simulate pre-v4 scan_history table without `source` column to verify additive migration
        con = sqlite3.connect(str(db_path))
        con.execute(
            """
            CREATE TABLE scan_history (
                id VARCHAR(36) PRIMARY KEY,
                message TEXT NOT NULL,
                message_preview VARCHAR(180) NOT NULL,
                prediction VARCHAR(24) NOT NULL,
                verdict VARCHAR(16) NOT NULL,
                class_id INTEGER NOT NULL,
                confidence FLOAT NOT NULL,
                spam_probability FLOAT NOT NULL,
                ham_probability FLOAT NOT NULL,
                reasons_json TEXT NOT NULL,
                categories_json TEXT NOT NULL,
                extracted_urls_json TEXT NOT NULL,
                model_version VARCHAR(64) NOT NULL,
                scan_type VARCHAR(24) NOT NULL,
                created_at DATETIME NOT NULL
            )
            """
        )
        con.commit()
        con.close()

        settings = Settings(database_path=db_path)
        app = create_app(settings)
        try:
            async with app.router.lifespan_context(app):
                # Confirm migration added `source` column cleanly
                cols = {
                    r[1]
                    for r in get_db_manager().engine.connect().exec_driver_sql("PRAGMA table_info(scan_history)").fetchall()
                }
                assert "source" in cols

                transport = httpx.ASGITransport(app=app)
                async with httpx.AsyncClient(transport=transport, base_url="http://127.0.0.1:8000") as client:
                    # 1. Opt-in ?explain=true on /predict
                    r_default = await client.post("/predict", json={"text": "Hey bro are we still meeting at 1pm?"})
                    assert r_default.status_code == 200
                    assert r_default.json()["plain_explanation"] is None

                    r_exp = await client.post(
                        "/predict?explain=true",
                        json={"text": "URGENT! Verify OTP 847291 immediately at http://bit.ly/bank-kyc"},
                    )
                    assert r_exp.status_code == 200
                    exp_json = r_exp.json()
                    assert exp_json["verdict"] == "spam"
                    assert exp_json["plain_explanation"]
                    assert "rule_score" not in exp_json["plain_explanation"].lower()
                    saved_id = exp_json["id"]

                    # 2. Share-text endpoint
                    share_r = await client.get(f"/explain/{saved_id}/share-text")
                    assert share_r.status_code == 200
                    assert "text/plain" in share_r.headers.get("content-type", "")
                    assert "— checked with SpamGuard" in share_r.text
                    assert (await client.get("/explain/missing-id/share-text")).status_code == 404

                    # 3. /predict/image extract + predict flow (mocking image_to_data if tesseract not on PATH)
                    scam_bytes = (FIXTURES_DIR / "scam_screenshot.png").read_bytes()
                    mock_ocr = {
                        "text": ["", "URGENT!", "Your", "bank", "account", "is", "blocked.", "Verify", "OTP", "847291", "at", "http://bit.ly/bank-kyc"],
                        "conf": [-1, 95, 92, 91, 94, 96, 90, 91, 93, 95, 94, 88],
                        "left": [0] * 12,
                        "top": [0] * 12,
                        "width": [20] * 12,
                        "height": [20] * 12,
                        "block_num": [1] * 12,
                        "par_num": [1] * 12,
                        "line_num": [1] * 12,
                    }
                    with patch("pytesseract.image_to_data", return_value=mock_ocr):
                        ext = await client.post(
                            "/predict/image/extract",
                            files={"file": ("scam_screenshot.png", scam_bytes, "image/png")},
                        )
                        assert ext.status_code == 200
                        ext_j = ext.json()
                        assert ext_j["word_count"] == 11 and ext_j["ocr_confidence"] > 80.0

                        img_pred = await client.post(
                            "/predict/image?explain=true",
                            files={"file": ("scam_screenshot.png", scam_bytes, "image/png")},
                            data={"save_history": "true"},
                        )
                        assert img_pred.status_code == 200
                        img_j = img_pred.json()
                        assert img_j["verdict"] == "spam"
                        assert img_j["source"] == "ocr"
                        assert img_j["ocr"]["word_count"] == 11
                        assert img_j["plain_explanation"]

                    # Invalid image upload rejected cleanly
                    bad_img = await client.post(
                        "/predict/image",
                        files={"file": ("bad.txt", b"hello world", "text/plain")},
                    )
                    assert bad_img.status_code == 400

                    # History filter by source=ocr & CSV includes source column
                    h_ocr = await client.get("/history?source=ocr", headers={"Accept": "application/json"})
                    assert h_ocr.status_code == 200
                    assert h_ocr.json()["total"] == 1
                    assert h_ocr.json()["items"][0]["source"] == "ocr"

                    csv_r = await client.get("/history/export")
                    assert csv_r.status_code == 200
                    assert ",source," in csv_r.text.splitlines()[0]
        finally:
            get_db_manager().engine.dispose()


def test_v4_features_integration() -> None:
    asyncio.run(_run_v4_integration())


def test_neon_postgres_config_dialect_and_vercel_cold_start(monkeypatch) -> None:
    assert normalize_database_url("postgres://u:p@ep-test.neon.tech/neondb?sslmode=require").startswith(
        "postgresql+pg8000://u:p@ep-test.neon.tech/neondb"
    )
    assert normalize_database_url("postgresql://u:p@ep-test.neon.tech/neondb") == (
        "postgresql+pg8000://u:p@ep-test.neon.tech/neondb"
    )

    monkeypatch.setenv("DATABASE_URL", "postgres://user:pass@ep-demo.neon.tech/db?sslmode=require&channel_binding=require")
    s_default = Settings()
    assert s_default.resolved_database_url.startswith("postgresql+pg8000://user:pass@ep-demo.neon.tech")

    # Explicit temporary database_path (used by test harnesses) still keeps isolated SQLite
    with tempfile.TemporaryDirectory() as td:
        s_test = Settings(database_path=Path(td) / "isolated.db")
        assert s_test.resolved_database_url.startswith("sqlite:///")

    # Verify SQLAlchemy creates a valid pg8000 Postgres Engine + SSL context cleanly (no live DB connect attempted)
    pg_mgr = DatabaseManager(database_url=s_default.resolved_database_url)
    assert pg_mgr.is_sqlite is False
    assert pg_mgr.engine.dialect.name == "postgresql"
    assert pg_mgr.engine.dialect.driver == "pg8000"
    assert "sslmode" not in str(pg_mgr.engine.url)
    pg_mgr.engine.dispose()

    # Verify Vercel entrypoint imports cleanly and cold-start ASGI without lifespan lazy-initializes bundle + DB
    from api.index import app as vercel_app  # noqa: F401
    with tempfile.TemporaryDirectory() as td:
        monkeypatch.delenv("DATABASE_URL", raising=False)
        cold_app = create_app(Settings(database_path=Path(td) / "cold.db"))

        async def _hit_without_lifespan() -> None:
            transport = httpx.ASGITransport(app=cold_app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                h = await client.get("/health")
                assert h.status_code == 200 and h.json()["model_loaded"] is True
                p = await client.post("/predict?explain=true", json={"text": "Win jackpot now http://bit.ly/win"})
                assert p.status_code == 200 and p.json()["plain_explanation"]

        try:
            asyncio.run(_hit_without_lifespan())
        finally:
            get_db_manager().engine.dispose()


def test_pure_python_lite_model_matches_sklearn_parity() -> None:
    import joblib
    from backend.app.core.config import ROOT_DIR
    from backend.app.ml.pure_model import PureTextPipeline

    lite_path = ROOT_DIR / "artifacts" / "models" / "spamguard_sms_v3_lite.json.gz"
    joblib_path = ROOT_DIR / "artifacts" / "models" / "spamguard_sms_pipeline_v3.joblib"
    assert lite_path.exists()
    assert joblib_path.exists()

    lite = PureTextPipeline.from_lite_file(lite_path)
    sk = joblib.load(joblib_path)

    samples = [
        "URGENT! Your bank account is blocked. Verify OTP 847291 immediately at http://bit.ly/bank-kyc",
        "Hey bro are we still meeting at the bank between 2 and 4 pm?",
        "Your HDFC Bank OTP for transaction of Rs 1,250 is 492817. Do not share it with anyone.",
        "USPS: Your package cannot be delivered due to unpaid $2.99 shipping fee. Visit https://usps-redeliver.top",
    ]
    sk_probs = sk.predict_proba(samples)[:, 1]
    py_probs = [p[1] for p in lite.predict_proba(samples)]
    for sp, pp in zip(sk_probs, py_probs):
        assert abs(float(sp) - float(pp)) < 1e-8


def test_vercel_entrypoint_loads_isolated_without_root_on_sys_path() -> None:
    import subprocess
    import sys

    from backend.app.core.config import ROOT_DIR

    entry = (ROOT_DIR / "api" / "index.py").resolve()
    code = (
        "import importlib.util; "
        f"spec = importlib.util.spec_from_file_location('vc_index', {str(entry)!r}); "
        "mod = importlib.util.module_from_spec(spec); "
        "spec.loader.exec_module(mod); "
        "assert hasattr(mod, 'app')"
    )
    proc = subprocess.run([sys.executable, "-P", "-c", code], capture_output=True, text=True)
    assert proc.returncode == 0, f"Isolated Vercel import failed: {proc.stderr}"

    import ast
    import json
    tree = ast.parse(entry.read_text(encoding="utf-8"))
    has_top_level_app = any(
        (isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id == "app" for t in node.targets))
        or (isinstance(node, ast.ImportFrom) and any((a.asname or a.name) == "app" for a in node.names))
        for node in tree.body
    )
    assert has_top_level_app, "api/index.py must expose top-level `app` for Vercel AST detection"

    v_cfg = json.loads((ROOT_DIR / "vercel.json").read_text(encoding="utf-8"))
    inc = v_cfg["functions"]["api/index.py"]["includeFiles"]
    assert isinstance(inc, str) and 0 < len(inc) <= 256
    assert "backend/**" in inc

    # Verify .vercelignore never accidentally ignores runtime backend/app/** packages (e.g. ml/ vs /ml/)
    required_runtime_files = [
        "api/index.py",
        "backend/app/main.py",
        "backend/app/ml/model_loader.py",
        "backend/app/ml/pure_model.py",
        "backend/app/ml/predictor.py",
        "artifacts/models/spamguard_sms_v3_lite.json.gz",
        "artifacts/metadata/model_metadata.json",
        "frontend/dist/index.html",
    ]
    ig_proc = subprocess.run(
        ["git", "-c", f"core.excludesFile={ROOT_DIR / '.vercelignore'}", "check-ignore", "--no-index", "--stdin"],
        input="\n".join(required_runtime_files),
        text=True,
        capture_output=True,
        cwd=str(ROOT_DIR),
    )
    assert ig_proc.stdout.strip() == "", f".vercelignore ignores runtime files: {ig_proc.stdout}"

    import importlib.util
    spec = importlib.util.spec_from_file_location("vc_fallback_test", str(entry))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    fb_app = mod._build_startup_fallback(RuntimeError("simulated_import_error"))

    async def _check_fb() -> None:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=fb_app), base_url="http://test") as c:
            rh = await c.get("/health")
            assert rh.status_code == 200 and "simulated_import_error" in rh.json()["startup_error"]
            rp = await c.post("/predict", json={"text": "hi"})
            assert rp.status_code == 500
            assert "simulated_import_error" in rp.json()["detail"]

    asyncio.run(_check_fb())


def test_vercel_quoted_empty_url_and_degraded_db_lifespan(monkeypatch) -> None:
    from backend.app.database import db as db_mod

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("DATABASE_URL", '""')
    monkeypatch.delenv("POSTGRES_URL", raising=False)
    monkeypatch.delenv("POSTGRES_PRISMA_URL", raising=False)
    monkeypatch.delenv("STORAGE_DATABASE_URL", raising=False)
    monkeypatch.delenv("STORAGE_URL", raising=False)
    monkeypatch.delenv("STORAGE_POSTGRES_URL", raising=False)
    assert Settings().resolved_database_url == "sqlite:////tmp/spamguard.db"

    async def _exercise_bad_db() -> None:
        monkeypatch.setenv(
            "DATABASE_URL",
            "postgresql://baduser:badpass@127.0.0.1:59999/neondb?sslmode=require&channel_binding=require",
        )
        app = create_app(Settings())
        async with app.router.lifespan_context(app):
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
                h = await client.get("/health")
                assert h.status_code == 200
                hj = h.json()
                assert hj["model_loaded"] is True
                assert hj["database_ok"] is False
                assert "database_error" in hj

                p_nosave = await client.post(
                    "/predict?explain=true",
                    json={"text": "Win prize http://bit.ly/win", "save_history": False},
                )
                assert p_nosave.status_code == 200
                assert p_nosave.json()["verdict"] in {"spam", "ham", "uncertain"}

                p_save = await client.post(
                    "/predict?explain=true",
                    json={"text": "Win prize http://bit.ly/win", "save_history": True},
                )
                assert p_save.status_code == 503
                assert "Database unavailable" in p_save.json()["detail"]

    try:
        asyncio.run(_exercise_bad_db())
    finally:
        if db_mod._db_manager is not None:
            db_mod._db_manager.engine.dispose()
            db_mod._db_manager = None
