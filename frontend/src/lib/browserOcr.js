/**
 * Client-side browser OCR fallback using tesseract.js (WebAssembly).
 * Used automatically when backend server OCR is unavailable (e.g. Vercel serverless runtime)
 * so screenshots stay completely private in the user's browser and work without system binaries.
 */

export async function extractTextInBrowser(file) {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const res = await worker.recognize(file);
    const data = res?.data || {};
    const extracted = String(data.text || "").trim();
    if (!extracted) {
      throw new Error(
        "No readable text could be detected in the uploaded image. Crop closer to the message or type manually."
      );
    }

    const rawWords = Array.isArray(data.words) ? data.words : [];
    const words = rawWords
      .filter((w) => String(w?.text || "").trim().length > 0)
      .map((w) => {
        const conf = Math.max(0, Math.min(100, Number(w.confidence ?? 0)));
        const bbox = w.bbox || {};
        return {
          text: String(w.text).trim(),
          confidence: Number(conf.toFixed(1)),
          left: Math.round(Number(bbox.x0 ?? 0)),
          top: Math.round(Number(bbox.y0 ?? 0)),
          width: Math.round(Number((bbox.x1 ?? 0) - (bbox.x0 ?? 0))),
          height: Math.round(Number((bbox.y1 ?? 0) - (bbox.y0 ?? 0))),
          low_confidence: conf < 70,
        };
      });

    const wordCount = words.length || extracted.split(/\s+/).filter(Boolean).length;
    const avgConf = words.length
      ? Number((words.reduce((acc, w) => acc + w.confidence, 0) / words.length).toFixed(1))
      : Number(Number(data.confidence ?? 0).toFixed(1));

    const lowCount = words.filter((w) => w.low_confidence).length;
    const warnings = [];
    if (lowCount > 0) {
      warnings.push(
        `${lowCount} word(s) had browser OCR confidence below 70%; verify extracted text before scanning.`
      );
    }

    return {
      extracted_text: extracted,
      ocr_confidence: avgConf,
      word_count: wordCount,
      image_width: 0,
      image_height: 0,
      image_format: (file.type || "image/png").replace("image/", "").toUpperCase(),
      warnings,
      words,
      engine: "browser_wasm",
    };
  } finally {
    await worker.terminate();
  }
}
