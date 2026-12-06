import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { extractTextInBrowser } from "../lib/browserOcr";
import {
  SAMPLE_FILES,
  formatUtcTimestamp,
  truncateSingleLine,
  verdictBarBg,
  verdictTextColor,
  verdictToken,
} from "../lib/format";
import { AsciiIdleGlyph, VerdictGlyph } from "../components/AsciiArt";
import { AsciiWordmark } from "../components/AsciiWordmark";
import { ExplainSummaryBlock } from "../components/ExplainSummaryBlock";
import { TerminalPanel } from "../components/TerminalPanel";

const CAPABILITY_CELLS = [
  {
    num: "01",
    file: "tokenize_normalize.pipe",
    desc: "Normalizes obfuscated currency, digits, leetspeak, and URL spans before vectorizing.",
    to: "/how-it-works",
  },
  {
    num: "02",
    file: "tfidf_vector.pipe",
    desc: "Projects tokens across word(1-2, 25k) + char_wb(3-5, 30k) sparse TF-IDF matrices.",
    to: "/model-data",
  },
  {
    num: "03",
    file: "logreg_classify.bin",
    desc: "Scores calibrated probabilities offline on CPU without generative LLM calls.",
    to: "/model-data",
  },
  {
    num: "04",
    file: "rule_signals.log",
    desc: "Blends deterministic OTP, UPI collect, shortener, and domain risk triggers (w=0.15).",
    to: "/how-it-works",
  },
  {
    num: "05",
    file: "url_static_audit.sh",
    desc: "Inspects extracted links for punycode, raw IPs, userinfo traps without fetching.",
    to: "/link-inspector",
  },
  {
    num: "06",
    file: "batch_mount.sh",
    desc: "Streams up to 100 pasted lines or CSV rows with row-level error isolation & export.",
    to: "/batch-scan",
  },
];

export function DetectorPage({ onNavigate, initialSample = "", ocrAvailable = true }) {
  const imageInputRef = useRef(null);

  const [inputMode, setInputMode] = useState("text"); // "text" | "image"
  const [inputSource, setInputSource] = useState("text"); // "text" | "ocr"
  const [text, setText] = useState(initialSample);
  const [saveHistory, setSaveHistory] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [extractingOcr, setExtractingOcr] = useState(false);
  const [dragOverImage, setDragOverImage] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const [ocrMeta, setOcrMeta] = useState(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [scanNonce, setScanNonce] = useState(0);
  const [barWidth, setBarWidth] = useState(0);
  const [recentLogs, setRecentLogs] = useState([]);
  const [clipboardMsg, setClipboardMsg] = useState("");

  const loadRecent = async () => {
    try {
      const res = await api.listHistory({ limit: 5, offset: 0 });
      setRecentLogs(res.items || []);
    } catch {
      // keep silent in idle preview
    }
  };

  useEffect(() => {
    loadRecent();
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!result) {
      setBarWidth(0);
      return undefined;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const pct = Math.max(2, Math.min(100, Number(result.confidence ?? 0)));
    if (reduced) {
      setBarWidth(pct);
      return undefined;
    }
    setBarWidth(0);
    const timer = window.setTimeout(() => {
      setBarWidth(pct);
    }, 560);
    return () => window.clearTimeout(timer);
  }, [result, scanNonce]);

  const chars = text.length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const approxTokens = text.trim() ? text.trim().split(/[\s/,:;!?]+/).filter(Boolean).length : 0;

  const processScreenshotFile = async (file) => {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) && !/\.(png|jpe?g|webp)$/i.test(file.name)) {
      setError("[err] unsupported image format: upload PNG, JPEG, or WebP screenshot");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("[err] image exceeds 8 MB upload limit");
      return;
    }

    setError("");
    setClipboardMsg("");
    setExtractingOcr(true);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));

    try {
      let ocr;
      if (ocrAvailable) {
        try {
          ocr = await api.extractImageText(file);
        } catch (srvErr) {
          if (srvErr?.status === 503) {
            ocr = await extractTextInBrowser(file);
          } else {
            throw srvErr;
          }
        }
      } else {
        ocr = await extractTextInBrowser(file);
      }
      setOcrMeta(ocr);
      setInputSource("ocr");
      setText((ocr.extracted_text || "").slice(0, 2000));
      setClipboardMsg(
        `[ocr:${ocr.engine === "browser_wasm" ? "wasm" : "local"}] extracted ${ocr.word_count} word(s) · confidence ${Number(ocr.ocr_confidence ?? 0).toFixed(1)}%`
      );
    } catch (err) {
      setOcrMeta(null);
      setError(`[err] ocr_failed: ${err.message || "unable to extract screenshot text"}`);
    } finally {
      setExtractingOcr(false);
    }
  };

  const handleContainerPaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type && item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          setInputMode("image");
          processScreenshotFile(
            new File([blob], "clipboard-screenshot.png", { type: blob.type || "image/png" })
          );
          return;
        }
      }
    }
  };

  const runScan = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setError("[err] empty input buffer: supply message text or mount a screenshot first");
      return;
    }
    setError("");
    setClipboardMsg("");
    setScanning(true);
    try {
      const res = await api.predict(trimmed, saveHistory, {
        explain: true,
        source: inputSource,
      });
      if (ocrMeta && inputSource === "ocr") {
        res.ocr = ocrMeta;
      }
      setResult(res);
      setScanNonce((n) => n + 1);
      if (saveHistory) {
        await loadRecent();
      }
    } catch (err) {
      setError(`[err] inference_failed: ${err.message || "endpoint unreachable"}`);
    } finally {
      setScanning(false);
    }
  };

  const handlePasteText = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip) {
        setClipboardMsg("[warn] system clipboard has no plain text (paste screenshot with Ctrl+V inside mount zone)");
        return;
      }
      setText(clip.slice(0, 2000));
      setInputSource("text");
      setOcrMeta(null);
      setError("");
      setClipboardMsg(`[ok] loaded ${Math.min(clip.length, 2000)} chars from clipboard`);
    } catch {
      setClipboardMsg("[warn] clipboard permission denied — use Ctrl+V in input buffer");
    }
  };

  const handleClear = () => {
    setText("");
    setError("");
    setClipboardMsg("");
    setResult(null);
    setBarWidth(0);
    setInputSource("text");
    setOcrMeta(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl("");
    }
    if (imageInputRef.current) imageInputRef.current.value = "";
  };

  const handleLinkNav = (e, to) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  const tokenCount = result?.indicators ? Math.max(approxTokens, 1) : approxTokens;
  const lowConfWords = (ocrMeta?.words || []).filter((w) => w.low_confidence).slice(0, 8);

  return (
    <div className="space-y-12 sm:space-y-16" onPaste={handleContainerPaste}>
      {/* Zone 2: Calm Spacious Hero */}
      <section aria-label="Session hero" className="border-b border-line pt-2 pb-12 sm:pt-4 sm:pb-16">
        <AsciiWordmark />
        <p className="mt-5 max-w-2xl text-xs leading-relaxed text-text-dim sm:text-sm">
          <span className="text-phosphor">&gt;</span> offline statistical NLP, local screenshot OCR, and plain-language safety explanations — zero external LLM calls.
        </p>
      </section>

      {/* Zone 3A: Primary Diagnostic Terminal Panels */}
      <section aria-label="Interactive detector terminal" className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Input Panel */}
        <TerminalPanel
          className="lg:col-span-6"
          pathLabel="~/stdin/message_buffer.txt"
          rightMeta={
            <span>
              {inputSource === "ocr" ? "src=ocr · " : ""}
              {chars}/2000 chars · {words} words
            </span>
          }
        >
          <div className="space-y-5">
            {/* Input Mode Tabs: [ text_buffer ] / [ image_mount ] */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3 text-xs">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="Input source mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "text"}
                  onClick={() => setInputMode("text")}
                  className={`rounded-xs border px-2.5 py-1 transition-colors ${
                    inputMode === "text"
                      ? "border-phosphor bg-void font-medium text-phosphor"
                      : "border-line bg-panel text-text-dim hover:border-phosphor hover:text-text"
                  }`}
                >
                  [ text_buffer ]
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "image"}
                  onClick={() => setInputMode("image")}
                  className={`rounded-xs border px-2.5 py-1 transition-colors ${
                    inputMode === "image"
                      ? "border-phosphor bg-void font-medium text-phosphor"
                      : "border-line bg-panel text-text-dim hover:border-phosphor hover:text-text"
                  }`}
                >
                  [ image_mount ]
                </button>
              </div>
              <span className="text-[11px] text-text-dim">Ctrl+V image supported</span>
            </div>

            {/* Image Mount Zone when [ image_mount ] active */}
            {inputMode === "image" ? (
              <div className="space-y-3">
                {!ocrAvailable ? (
                  <div className="rounded-sm border border-line bg-void px-3 py-2 text-xs text-text-dim">
                    <span className="text-phosphor">[ocr_mode]</span> server binary absent — using browser WASM OCR (screenshots stay locally on your device)
                  </div>
                ) : null}

                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => imageInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      imageInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverImage(true);
                  }}
                  onDragLeave={() => setDragOverImage(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverImage(false);
                    const file = e.dataTransfer?.files?.[0];
                    processScreenshotFile(file);
                  }}
                  className={`cursor-pointer rounded-sm border border-dashed px-4 py-4 text-xs transition-colors ${
                    dragOverImage
                      ? "border-phosphor bg-void text-phosphor"
                      : "border-line bg-void/70 text-text hover:border-phosphor"
                  }`}
                >
                  <div className="font-medium text-phosphor">
                    {extractingOcr ? "[ocr] preprocessing & reading text..." : "> mount screenshot.png"}
                  </div>
                  <div className="mt-1 text-text-dim">
                    click to browse, drag &amp; drop, or paste screenshot · PNG, JPEG, WebP (max 8 MB)
                  </div>
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                    className="hidden"
                    onChange={(e) => processScreenshotFile(e.target.files?.[0])}
                  />
                </div>

                {previewUrl ? (
                  <div className="flex flex-wrap items-start gap-3 rounded-sm border border-line bg-void p-2.5 text-xs">
                    <img
                      src={previewUrl}
                      alt="Uploaded screenshot thumbnail preview"
                      className="h-20 w-24 shrink-0 rounded-xs border border-line object-contain bg-panel"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      {ocrMeta ? (
                        <>
                          <div className="text-phosphor">
                            [ocr] extracted {ocrMeta.word_count} word(s) · confidence {Number(ocrMeta.ocr_confidence).toFixed(1)}%
                          </div>
                          <div className="text-[11px] text-text-dim">
                            Verify or edit the extracted text below before clicking run_scan().
                          </div>
                          {lowConfWords.length > 0 ? (
                            <div className="text-[11px] text-warn">
                              [review_ocr] low-confidence token(s):{" "}
                              {lowConfWords.map((w) => w.text).join(", ")}
                            </div>
                          ) : null}
                        </>
                      ) : (
                        <div className="text-text-dim">[ocr] staging screenshot buffer...</div>
                      )}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Shared Editable Message Buffer (used by both text input & verified OCR output) */}
            <div>
              <label htmlFor="detector-input" className="mb-2 block text-xs text-text-dim">
                {inputMode === "image"
                  ? "ocr_confirm > verify or edit extracted text before running run_scan()"
                  : "input > paste message, OTP prompt, or URL payload"}
              </label>

              <textarea
                id="detector-input"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  if (error) setError("");
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    runScan();
                  }
                }}
                maxLength={2000}
                rows={6}
                placeholder="[idle] awaiting input... (Ctrl+Enter executes run_scan())"
                className="w-full resize-y rounded-sm border border-line bg-void px-3.5 py-3 text-sm text-text placeholder:text-text-dim focus:border-phosphor focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 py-1 text-xs text-text-dim">
              <label className="inline-flex cursor-pointer items-center gap-2 text-text">
                <input
                  type="checkbox"
                  checked={saveHistory}
                  onChange={(e) => setSaveHistory(e.target.checked)}
                  className="h-3.5 w-3.5 accent-phosphor"
                />
                <span>persist_to_sqlite=true</span>
              </label>
              <span>Ctrl/Cmd + Enter</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={runScan}
                disabled={scanning || extractingOcr}
                className="rounded-sm border border-phosphor bg-phosphor px-4 py-2 text-xs font-semibold text-on-phosphor transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {scanning ? "[scanning...]" : "run_scan()"}
              </button>
              <button
                type="button"
                onClick={handlePasteText}
                className="rounded-sm border border-line bg-void px-3.5 py-2 text-xs text-text transition-colors hover:border-phosphor hover:text-phosphor"
              >
                paste()
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="rounded-sm border border-line bg-void px-3.5 py-2 text-xs text-text-dim transition-colors hover:border-phosphor hover:text-text"
              >
                clear()
              </button>
            </div>

            {clipboardMsg ? (
              <p className="text-xs text-phosphor" role="status">
                {clipboardMsg}
              </p>
            ) : null}

            {error ? (
              <p
                className="rounded-sm border border-line bg-void px-3 py-2 text-xs text-danger"
                role="alert"
              >
                {error}
              </p>
            ) : null}

            {/* Quiet separated sample fixtures block */}
            <div className="space-y-2.5 border-t border-line pt-5">
              <div className="text-[11px] text-text-dim">
                $ ls ./samples/ <span>(mount test fixture)</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_FILES.map((sample) => (
                  <button
                    key={sample.name}
                    type="button"
                    onClick={() => {
                      setInputMode("text");
                      setInputSource("text");
                      setOcrMeta(null);
                      setText(sample.text);
                      setError("");
                      setClipboardMsg(`[ok] mounted ./samples/${sample.name}`);
                    }}
                    className="rounded-xs border border-line bg-void px-2.5 py-1 text-[11px] text-text-dim transition-colors hover:border-phosphor hover:text-phosphor"
                    title={sample.text}
                  >
                    {sample.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </TerminalPanel>

        {/* Verdict Log Panel */}
        <TerminalPanel
          className="lg:col-span-6"
          pathLabel="~/stdout/verdict.log"
          rightMeta={
            result ? (
              <span>
                id:{result.id ?? "ephemeral"} · src={result.source || "text"} · {result.model_version}
              </span>
            ) : (
              <span>[idle]</span>
            )
          }
        >
          <div aria-live="polite" className="space-y-4 text-xs sm:text-sm">
            {scanning ? (
              <div className="space-y-2 py-4 font-normal text-text-dim">
                <div>[exec] reading stdin buffer ({chars} chars)...</div>
                <div>[exec] projecting word+char TF-IDF matrix...</div>
                <div>[exec] evaluating logistic probabilities + heuristic signals...</div>
              </div>
            ) : !result ? (
              <div className="flex flex-col items-center justify-center space-y-6 py-8 text-center">
                <AsciiIdleGlyph variant="radar" label="Dormant terminal signal monitor" />
                <div className="space-y-1.5 text-xs text-text-dim">
                  <div className="text-text">[idle] awaiting input buffer</div>
                  <div>stage text or mount screenshot in stdin, then press run_scan()</div>
                  <div>&lt;35% [NOT_SPAM] · 35-65% [UNCERTAIN] · &gt;65% [SPAM]</div>
                </div>
              </div>
            ) : (
              <div key={scanNonce} className="space-y-3.5">
                {result.ocr ? (
                  <div className="term-log-line term-stagger-0 text-text-dim">
                    <span className="text-phosphor">[ocr]</span> extracted {result.ocr.word_count} word(s) · confidence{" "}
                    <span className="text-text">{Number(result.ocr.ocr_confidence).toFixed(1)}%</span>
                  </div>
                ) : null}

                <div className="term-log-line term-stagger-0 text-text-dim">
                  <span className="text-phosphor">[parse]</span> tokenized ~{tokenCount} tokens ({chars} chars,{" "}
                  {(result.extracted_urls || []).length} urls) -&gt; tfidf vector ready
                </div>

                <div className="term-log-line term-stagger-1 text-text-dim">
                  <span className="text-phosphor">[signals]</span> ml_prob=
                  <span className="text-text">{(Number(result.ml_probability) * 100).toFixed(1)}%</span> · rule_score=
                  <span className="text-text">{(Number(result.rule_score) * 100).toFixed(0)}%</span> · hybrid=
                  <span className="text-text">{(Number(result.spam_probability) * 100).toFixed(1)}%</span>
                </div>

                <div className="term-log-line term-stagger-2 flex items-start gap-3 border border-line bg-void p-3">
                  <VerdictGlyph verdict={result.verdict} />
                  <div className={`font-semibold leading-snug ${verdictTextColor(result.verdict)}`}>
                    <div>[verdict] {verdictToken(result.verdict)}</div>
                    <div className="mt-1 text-xs font-normal text-text">
                      {result.scan_summary}
                    </div>
                  </div>
                </div>

                <div className="term-log-line term-stagger-3 space-y-2 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-text-dim">
                      <span className="text-phosphor">[confidence]</span>{" "}
                      <span className={verdictTextColor(result.verdict)}>
                        {verdictToken(result.verdict)}
                      </span>
                    </span>
                    <span className={`font-semibold tabular-nums ${verdictTextColor(result.verdict)}`}>
                      {Number(result.confidence ?? 0).toFixed(1)}%
                    </span>
                  </div>
                  <div
                    className="h-2.5 w-full rounded-xs border border-line bg-void p-[1px]"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(Number(result.confidence ?? 0))}
                  >
                    <div
                      className={`term-bar-fill h-full ${verdictBarBg(result.verdict)}`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>

                {/* Expandable Plain-Language Explanation ("Explain This To Someone Else") */}
                {result.plain_explanation ? (
                  <div className="term-log-line term-stagger-4">
                    <ExplainSummaryBlock
                      verdict={result.verdict}
                      explanation={result.plain_explanation}
                    />
                  </div>
                ) : null}

                {/* Heuristic & Benign Evidence Lines */}
                <div className="term-log-line term-stagger-5 space-y-1.5 border-t border-line pt-3.5 text-xs">
                  <div className="text-text-dim">
                    <span className="text-phosphor">[trace]</span>{" "}
                    {(result.indicators || []).length
                      ? `matched ${result.indicators.length} indicator(s):`
                      : "zero adversarial rule triggers detected"}
                  </div>
                  {(result.indicators || []).map((ind, idx) => (
                    <div key={`${ind.id}-${idx}`} className="pl-3 text-text">
                      <span className="text-text-dim">+- [{ind.severity || "info"}]</span> {ind.label}
                      {ind.evidence ? (
                        <span className="text-text-dim"> ({ind.evidence})</span>
                      ) : null}
                    </div>
                  ))}
                  {!(result.indicators || []).length &&
                    (result.reasons || []).slice(0, 3).map((reason, idx) => (
                      <div key={idx} className="pl-3 text-text-dim">
                        +- {reason}
                      </div>
                    ))}
                  {(result.benign_signals || []).map((sig, idx) => (
                    <div key={`b-${idx}`} className="pl-3 text-text-dim">
                      +- [benign] {sig.label} {sig.evidence ? `(${sig.evidence})` : ""}
                    </div>
                  ))}
                </div>

                {/* Extracted URLs */}
                {(result.extracted_urls || []).length > 0 ? (
                  <div className="term-log-line term-stagger-6 space-y-1.5 border-t border-line pt-3.5 text-xs">
                    <div className="text-text-dim">
                      <span className="text-phosphor">[urls]</span> static links extracted (never fetched):
                    </div>
                    {result.extracted_urls.map((u) => (
                      <div
                        key={u}
                        className="flex flex-wrap items-center justify-between gap-2 pl-3"
                      >
                        <code className="break-all text-text">{u}</code>
                        <a
                          href={`/link-inspector?url=${encodeURIComponent(u)}`}
                          onClick={(e) =>
                            handleLinkNav(e, `/link-inspector?url=${encodeURIComponent(u)}`)
                          }
                          className="shrink-0 text-xs text-phosphor"
                        >
                          [inspect_url()]
                        </a>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="border-t border-line pt-3 text-[11px] text-text-dim">
                  [notice] {result.disclaimer}
                </div>
              </div>
            )}
          </div>
        </TerminalPanel>
      </section>

      {/* Zone 3B: Spaced Numbered Capability Grid */}
      <section aria-label="Pipeline capabilities" className="space-y-4">
        <div className="flex items-center justify-between text-xs text-text-dim">
          <span>$ ls -1 /sys/spamguard/modules</span>
          <span>reading order 01..06</span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {CAPABILITY_CELLS.map((cell) => (
            <a
              key={cell.num}
              href={cell.to}
              onClick={(e) => handleLinkNav(e, cell.to)}
              className="group block rounded-sm border border-line bg-panel p-5 transition-colors hover:border-phosphor hover:bg-void hover:no-underline sm:p-6"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="text-phosphor">{cell.num}</span>
                <span className="text-text-dim group-hover:text-phosphor">open -&gt;</span>
              </div>
              <div className="mt-2.5 text-sm font-medium text-text">{cell.file}</div>
              <p className="mt-2 text-xs leading-relaxed text-text-dim">{cell.desc}</p>
            </a>
          ))}
        </div>
      </section>

      {/* Zone 3C: Recent Scan Log Buffer Preview */}
      <TerminalPanel
        pathLabel="/var/log/scans.log --tail 5"
        rightMeta={
          <a href="/history" onClick={(e) => handleLinkNav(e, "/history")}>
            open_full_log()
          </a>
        }
        bodyClassName="p-0"
      >
        {recentLogs.length === 0 ? (
          <div className="px-5 py-4 text-xs text-text-dim">
            [idle] /var/log/scans.log has no persisted records yet
          </div>
        ) : (
          <div className="divide-y divide-line text-xs">
            {recentLogs.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-2.5 hover:bg-void/60"
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-2">
                  <span className="shrink-0 tabular-nums text-text-dim">
                    {formatUtcTimestamp(rec.created_at)}
                  </span>
                  {rec.source === "ocr" ? (
                    <span className="shrink-0 text-phosphor" title="OCR Screenshot scan">
                      [ocr]
                    </span>
                  ) : null}
                  <span className={`shrink-0 font-medium ${verdictTextColor(rec.verdict)}`}>
                    {verdictToken(rec.verdict)}
                  </span>
                  <span className="truncate text-text">
                    {truncateSingleLine(rec.message || rec.message_preview, 68)}
                  </span>
                </div>
                <span className="shrink-0 tabular-nums text-text-dim">
                  {Number(rec.confidence ?? 0).toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
        )}
      </TerminalPanel>
    </div>
  );
}
