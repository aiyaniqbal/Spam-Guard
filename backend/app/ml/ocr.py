"""Local offline OCR extraction & OpenCV screenshot preprocessing."""
from __future__ import annotations

import io
import os
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, List, Optional

ALLOWED_IMAGE_FORMATS = frozenset({"PNG", "JPEG", "WEBP"})
DEFAULT_MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 MB
LOW_CONFIDENCE_THRESHOLD = 70.0


class OcrError(Exception):
    """Base error raised during local OCR extraction."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class ImageTooLargeError(OcrError):
    def __init__(self, max_bytes: int) -> None:
        super().__init__(
            f"Uploaded image exceeds {max_bytes // (1024 * 1024)} MB limit.",
            status_code=413,
        )


class UnsupportedImageError(OcrError):
    def __init__(self, detail: str) -> None:
        super().__init__(detail, status_code=400)


class OcrEngineUnavailableError(OcrError):
    def __init__(self, detail: str) -> None:
        super().__init__(detail, status_code=503)


class NoTextDetectedError(OcrError):
    def __init__(self) -> None:
        super().__init__(
            "No readable text could be detected in the uploaded image. "
            "Crop closer to the message or paste text manually.",
            status_code=422,
        )


@dataclass
class OcrWord:
    text: str
    confidence: float
    left: int
    top: int
    width: int
    height: int
    low_confidence: bool = False

    def to_dict(self) -> dict:
        return {
            "text": self.text,
            "confidence": round(self.confidence, 1),
            "left": self.left,
            "top": self.top,
            "width": self.width,
            "height": self.height,
            "low_confidence": self.low_confidence,
        }


@dataclass
class OcrResult:
    extracted_text: str
    ocr_confidence: float
    word_count: int
    words: List[OcrWord] = field(default_factory=list)
    image_width: int = 0
    image_height: int = 0
    image_format: str = ""
    warnings: List[str] = field(default_factory=list)

    def to_summary_dict(self, include_words: bool = True) -> dict:
        payload = {
            "extracted_text": self.extracted_text,
            "ocr_confidence": round(self.ocr_confidence, 1),
            "word_count": self.word_count,
            "image_width": self.image_width,
            "image_height": self.image_height,
            "image_format": self.image_format,
            "warnings": list(self.warnings),
        }
        if include_words:
            payload["words"] = [w.to_dict() for w in self.words]
        return payload


def resolve_tesseract_cmd(configured_cmd: Optional[str] = None) -> Optional[str]:
    """Locate local Tesseract executable without requiring manual PATH edits."""
    candidates: List[str] = []
    if configured_cmd:
        candidates.append(configured_cmd)
    env_cmd = os.environ.get("SPAMGUARD_TESSERACT_CMD")
    if env_cmd:
        candidates.append(env_cmd)

    which_hit = shutil.which("tesseract")
    if which_hit:
        candidates.append(which_hit)

    local_app = os.environ.get("LOCALAPPDATA", "")
    win_candidates = [
        Path(local_app) / "Programs" / "Tesseract-OCR" / "tesseract.exe" if local_app else None,
        Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe"),
        Path(r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe"),
    ]
    for p in win_candidates:
        if p is not None:
            candidates.append(str(p))

    for cand in candidates:
        if cand and Path(cand).is_file():
            return str(Path(cand))
    return None


def _deskew_gray(gray: Any) -> Any:
    """Correct modest tilt (+/- 15 deg) in phone screenshots."""
    try:
        import cv2
        import numpy as np
    except ImportError as exc:
        raise OcrEngineUnavailableError(
            "Server-side OpenCV OCR preprocessing is not installed in this environment."
        ) from exc

    inverted = cv2.bitwise_not(gray)
    coords = np.column_stack(np.where(inverted > 30))
    if coords.shape[0] < 40:
        return gray
    rect = cv2.minAreaRect(coords)
    angle = rect[-1]
    if angle < -45:
        angle = -(90 + angle)
    else:
        angle = -angle
    if abs(angle) < 0.7 or abs(angle) > 15.0:
        return gray
    h, w = gray.shape[:2]
    center = (w / 2.0, h / 2.0)
    matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
    return cv2.warpAffine(
        gray,
        matrix,
        (w, h),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_REPLICATE,
    )


def preprocess_screenshot_for_ocr(image: Any) -> Any:
    """Apply grayscale conversion, dark-mode normalization, upscale, denoise, adaptive threshold, and deskew."""
    try:
        import cv2
        import numpy as np
        from PIL import Image, ImageOps
    except ImportError as exc:
        raise OcrEngineUnavailableError(
            "Server-side OpenCV/Pillow OCR dependencies are not installed in this environment."
        ) from exc

    oriented = ImageOps.exif_transpose(image)
    if oriented.mode in ("RGBA", "LA") or (oriented.mode == "P" and "transparency" in oriented.info):
        rgba = oriented.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        rgb = Image.alpha_composite(bg, rgba).convert("RGB")
    else:
        rgb = oriented.convert("RGB")

    np_rgb = np.array(rgb)
    gray = cv2.cvtColor(np_rgb, cv2.COLOR_RGB2GRAY)

    # Dark-mode chat screenshots have light text on dark background; invert for Tesseract.
    if float(np.mean(gray)) < 110.0:
        gray = cv2.bitwise_not(gray)

    h, w = gray.shape[:2]
    if w < 900 or h < 500:
        scale = min(2.0, max(900.0 / max(w, 1), 500.0 / max(h, 1)))
        gray = cv2.resize(
            gray,
            (int(round(w * scale)), int(round(h * scale))),
            interpolation=cv2.INTER_CUBIC,
        )

    denoised = cv2.medianBlur(gray, 3)
    thresh = cv2.adaptiveThreshold(
        denoised,
        255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY,
        31,
        11,
    )
    deskewed = _deskew_gray(thresh)
    return cv2.copyMakeBorder(deskewed, 16, 16, 16, 16, cv2.BORDER_CONSTANT, value=255)


def extract_text_from_image(
    image_bytes: bytes,
    *,
    max_bytes: int = DEFAULT_MAX_IMAGE_BYTES,
    tesseract_cmd: Optional[str] = None,
) -> OcrResult:
    """Validate an uploaded screenshot image, preprocess via OpenCV, and run Tesseract OCR."""
    try:
        import pytesseract
        from PIL import Image, UnidentifiedImageError
        from pytesseract import Output
    except ImportError as exc:
        raise OcrEngineUnavailableError(
            "Server-side pytesseract/Pillow OCR packages are not installed in this runtime."
        ) from exc

    if not image_bytes:
        raise UnsupportedImageError("Uploaded image file is empty.")
    if len(image_bytes) > max_bytes:
        raise ImageTooLargeError(max_bytes)

    try:
        with Image.open(io.BytesIO(image_bytes)) as img:
            img_format = (img.format or "").upper()
            if img_format not in ALLOWED_IMAGE_FORMATS:
                raise UnsupportedImageError(
                    f"Unsupported image format '{img_format or 'unknown'}'. Upload PNG, JPEG, or WebP."
                )
            width, height = img.size
            if width <= 0 or height <= 0 or width * height > 25_000_000:
                raise UnsupportedImageError("Image dimensions are invalid or exceed 25 MP limit.")
            loaded = img.copy()
    except OcrError:
        raise
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise UnsupportedImageError("File could not be decoded as a valid PNG, JPEG, or WebP image.") from exc

    resolved_cmd = resolve_tesseract_cmd(tesseract_cmd)
    if resolved_cmd:
        pytesseract.pytesseract.tesseract_cmd = resolved_cmd

    processed = preprocess_screenshot_for_ocr(loaded)

    try:
        data = pytesseract.image_to_data(
            processed,
            output_type=Output.DICT,
            config="--oem 3 --psm 6",
        )
    except pytesseract.TesseractNotFoundError as exc:
        raise OcrEngineUnavailableError(
            "Local Tesseract OCR binary was not found on this machine. "
            "Install Tesseract-OCR (https://github.com/UB-Mannheim/tesseract/wiki or `winget install UB-Mannheim.TesseractOCR`) "
            "or set SPAMGUARD_TESSERACT_CMD."
        ) from exc
    except Exception as exc:
        raise OcrError(f"OCR extraction failed: {exc}", status_code=500) from exc

    words: List[OcrWord] = []
    line_groups: dict[tuple[int, int, int], List[str]] = {}
    confidences: List[float] = []

    n_items = len(data.get("text", []))
    for i in range(n_items):
        token = str(data["text"][i] or "").strip()
        if not token:
            continue
        try:
            conf_val = float(data["conf"][i])
        except (TypeError, ValueError):
            conf_val = -1.0

        # Skip pure noise symbols if confidence unavailable; keep normal words
        if conf_val >= 0:
            confidences.append(conf_val)
        low_conf = 0 <= conf_val < LOW_CONFIDENCE_THRESHOLD

        word = OcrWord(
            text=token,
            confidence=max(0.0, conf_val),
            left=int(data.get("left", [0])[i] or 0),
            top=int(data.get("top", [0])[i] or 0),
            width=int(data.get("width", [0])[i] or 0),
            height=int(data.get("height", [0])[i] or 0),
            low_confidence=low_conf,
        )
        words.append(word)

        key = (
            int(data.get("block_num", [0])[i] or 0),
            int(data.get("par_num", [0])[i] or 0),
            int(data.get("line_num", [0])[i] or 0),
        )
        line_groups.setdefault(key, []).append(token)

    lines = [" ".join(tokens) for _, tokens in sorted(line_groups.items()) if tokens]
    extracted_text = "\n".join(lines).strip()
    if not extracted_text:
        raise NoTextDetectedError()

    avg_conf = round(sum(confidences) / len(confidences), 1) if confidences else 0.0
    warnings: List[str] = []
    low_count = sum(1 for w in words if w.low_confidence)
    if low_count > 0:
        warnings.append(
            f"{low_count} word(s) had OCR confidence below {int(LOW_CONFIDENCE_THRESHOLD)}%; verify extracted text before scanning."
        )

    return OcrResult(
        extracted_text=extracted_text,
        ocr_confidence=avg_conf,
        word_count=len(words),
        words=words,
        image_width=width,
        image_height=height,
        image_format=img_format,
        warnings=warnings,
    )
