import { useRef, useState } from "react";
import { api } from "../lib/api";
import {
  BATCH_SAMPLE_LINES,
  csvEscapeCell,
  parseCsvRows,
  truncateSingleLine,
  verdictTextColor,
  verdictToken,
} from "../lib/format";
import { AsciiIdleGlyph } from "../components/AsciiArt";
import { TerminalPanel } from "../components/TerminalPanel";

export function BatchScanPage() {
  const fileInputRef = useRef(null);
  const [rawInput, setRawInput] = useState("");
  const [saveHistory, setSaveHistory] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [running, setRunning] = useState(false);
  const [mountStatus, setMountStatus] = useState("[idle] no csv mounted");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState(null);
  const [items, setItems] = useState([]);
  const [filterText, setFilterText] = useState("");
  const [filterVerdict, setFilterVerdict] = useState("all");

  const parsedLines = rawInput
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const loadCsvFile = async (file) => {
    if (!file) return;
    setError("");
    try {
      const content = await file.text();
      const rows = parseCsvRows(content);
      if (!rows.length) {
        setError(`[err] mounted file ${file.name} has zero non-empty rows`);
        return;
      }
      const header = rows[0].map((c) => c.trim().toLowerCase());
      const colNames = ["text", "message", "sms", "body", "v2", "content"];
      const matchedCol = header.findIndex((h) => colNames.includes(h));
      const dataRows = matchedCol >= 0 ? rows.slice(1) : rows;
      const targetCol = matchedCol >= 0 ? matchedCol : header.length > 1 ? 1 : 0;

      const messages = dataRows
        .map((r) => (r[targetCol] || r[0] || "").trim())
        .filter((m) => m.length > 0)
        .slice(0, 100);

      setRawInput(messages.join("\n"));
      setMountStatus(`[ok] mounted ${file.name} -> ${messages.length} row(s) staged (cap 100)`);
    } catch {
      setError(`[err] failed reading file buffer`);
    }
  };

  const runBatch = async () => {
    if (parsedLines.length === 0) {
      setError("[err] batch buffer empty: mount batch.csv or enter lines first");
      return;
    }
    const payload = parsedLines.slice(0, 100);
    setError("");
    setRunning(true);
    try {
      const res = await api.predictBatch(payload, saveHistory);
      setSummary(res.summary);
      setItems(res.items || []);
      setMountStatus(
        `[done] processed ${res.summary.total} item(s) -> spam=${res.summary.spam_count}, ham=${res.summary.ham_count}, uncertain=${res.summary.uncertain_count}`
      );
    } catch (err) {
      setError(`[err] batch_scan failed: ${err.message}`);
    } finally {
      setRunning(false);
    }
  };

  const filteredItems = items.filter((item) => {
    const v = item.status === "error" ? "error" : item.result?.verdict || "uncertain";
    if (filterVerdict !== "all" && v !== filterVerdict) return false;
    if (filterText.trim()) {
      const q = filterText.trim().toLowerCase();
      const prev = (item.message_preview || "").toLowerCase();
      const reasons = (item.result?.reasons || []).join(" ").toLowerCase();
      const errTxt = (item.error || "").toLowerCase();
      if (!prev.includes(q) && !reasons.includes(q) && !errTxt.includes(q)) return false;
    }
    return true;
  });

  const exportCsv = () => {
    if (!items.length) return;
    const header = [
      "index",
      "status",
      "verdict",
      "confidence_pct",
      "spam_probability",
      "message_preview",
      "reasons",
    ];
    const lines = [header.join(",")];
    for (const it of items) {
      const r = it.result;
      lines.push(
        [
          it.index + 1,
          csvEscapeCell(it.status),
          csvEscapeCell(r ? r.normalized_label : "Error"),
          r ? r.confidence : "",
          r ? r.spam_probability : "",
          csvEscapeCell(it.message_preview),
          csvEscapeCell(r ? (r.reasons || []).join("; ") : it.error || ""),
        ].join(",")
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "spamguard-batch-results.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-10 sm:space-y-12">
      <header className="space-y-2 border-b border-line pb-8">
        <div className="text-xs text-phosphor">02 // ~/batch_mount.sh</div>
        <h1 className="text-lg font-semibold text-text">Batch Stream Scanner</h1>
        <p className="max-w-2xl text-xs leading-relaxed text-text-dim">
          Mount CSV/TXT payloads or paste newline-delimited messages (max 100 rows) with isolated row evaluation.
        </p>
      </header>

      <TerminalPanel
        pathLabel="~/stdin/mount_batch.csv"
        rightMeta={
          <span className={parsedLines.length > 100 ? "text-warn" : ""}>
            queued={parsedLines.length}/100
          </span>
        }
      >
        <div className="space-y-3">
          {/* File-mount drop zone */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer?.files?.[0];
              loadCsvFile(file);
            }}
            className={`cursor-pointer rounded-sm border border-dashed px-4 py-4 text-xs transition-colors ${
              dragOver
                ? "border-phosphor bg-void text-phosphor"
                : "border-line bg-void/70 text-text hover:border-phosphor"
            }`}
          >
            <div className="font-medium text-phosphor">&gt; mount batch.csv</div>
            <div className="mt-1 text-text-dim">{mountStatus} · click or drop .csv / .txt file</div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="hidden"
              onChange={(e) => loadCsvFile(e.target.files?.[0])}
            />
          </div>

          <div>
            <label htmlFor="batch-buffer" className="mb-1 block text-xs text-text-dim">
              newline_buffer &gt; 1 message per line
            </label>
            <textarea
              id="batch-buffer"
              rows={6}
              value={rawInput}
              onChange={(e) => setRawInput(e.target.value)}
              placeholder="[idle] paste messages (one per line) or mount batch.csv above..."
              className="w-full resize-y rounded-sm border border-line bg-void px-3 py-2 text-xs text-text placeholder:text-text-dim focus:border-phosphor focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 text-text">
              <input
                type="checkbox"
                checked={saveHistory}
                onChange={(e) => setSaveHistory(e.target.checked)}
                className="h-3.5 w-3.5 accent-phosphor"
              />
              <span>persist_batch_to_sqlite=true</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={runBatch}
                disabled={running}
                className="rounded-sm border border-phosphor bg-phosphor px-4 py-1.5 text-xs font-semibold text-on-phosphor hover:opacity-90 disabled:opacity-50"
              >
                {running ? "[streaming...]" : "run_batch()"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRawInput(BATCH_SAMPLE_LINES.join("\n"));
                  setMountStatus(`[ok] loaded ${BATCH_SAMPLE_LINES.length} sample messages into buffer`);
                  setError("");
                }}
                className="rounded-sm border border-line bg-void px-3 py-1.5 text-xs text-text hover:border-phosphor hover:text-phosphor"
              >
                load_samples()
              </button>
              <button
                type="button"
                onClick={() => {
                  setRawInput("");
                  setItems([]);
                  setSummary(null);
                  setError("");
                  setMountStatus("[idle] buffer cleared");
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="rounded-sm border border-line bg-void px-3 py-1.5 text-xs text-text-dim hover:border-phosphor hover:text-text"
              >
                clear()
              </button>
            </div>
          </div>

          {error ? (
            <div className="rounded-sm border border-line bg-void px-3 py-2 text-xs text-danger" role="alert">
              {error}
            </div>
          ) : null}
        </div>
      </TerminalPanel>

      {/* Streaming Results Scroll Buffer */}
      <TerminalPanel
        pathLabel="~/stdout/batch_stream.log"
        rightMeta={
          summary ? (
            <span>
              processed={filteredItems.length}/{summary.total} · spam={summary.spam_count} · ham=
              {summary.ham_count} · unc={summary.uncertain_count} · err={summary.failed}
            </span>
          ) : (
            <span>count=0</span>
          )
        }
        bodyClassName="p-0"
      >
        {summary ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-void/50 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="filter log output..."
                aria-label="Filter batch results"
                className="rounded-sm border border-line bg-void px-2.5 py-1 text-xs text-text placeholder:text-text-dim focus:border-phosphor focus:outline-none"
              />
              <select
                value={filterVerdict}
                onChange={(e) => setFilterVerdict(e.target.value)}
                aria-label="Filter batch verdicts"
                className="rounded-sm border border-line bg-void px-2.5 py-1 text-xs text-text focus:border-phosphor focus:outline-none"
              >
                <option value="all">all</option>
                <option value="spam">[SPAM]</option>
                <option value="ham">[NOT_SPAM]</option>
                <option value="uncertain">[UNCERTAIN]</option>
                <option value="error">[ERR]</option>
              </select>
            </div>
            <button
              type="button"
              onClick={exportCsv}
              className="rounded-sm border border-line bg-void px-2.5 py-1 text-xs text-phosphor hover:border-phosphor"
            >
              export_batch_csv()
            </button>
          </div>
        ) : null}

        {!summary ? (
          <div className="flex flex-col items-center justify-center space-y-4 px-5 py-10 text-center">
            <AsciiIdleGlyph variant="batch" label="Idle batch stream mount" />
            <div className="text-xs text-text-dim">
              [idle] awaiting batch execution
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="px-4 py-4 text-xs text-text-dim">
            [empty] zero log lines match current filter
          </div>
        ) : (
          <div className="term-scroll max-h-[460px] divide-y divide-line overflow-y-auto text-xs">
            {filteredItems.map((it, i) => {
              const isErr = it.status === "error";
              const r = it.result;
              const verdict = isErr ? "error" : r?.verdict;
              const staggerIdx = Math.min(i, 6);
              return (
                <div
                  key={`${it.index}-${i}`}
                  className={`term-log-line term-stagger-${staggerIdx} flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2`}
                >
                  <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
                    <span className="shrink-0 tabular-nums text-text-dim">
                      #{String(it.index + 1).padStart(3, "0")}
                    </span>
                    <span
                      className={`shrink-0 font-semibold ${
                        isErr ? "text-warn" : verdictTextColor(verdict)
                      }`}
                    >
                      {isErr ? "[ERR]" : verdictToken(verdict)}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-text">
                      {truncateSingleLine(it.message_preview, 84)}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-baseline gap-3 text-text-dim">
                    {isErr ? (
                      <span className="text-warn">{it.error}</span>
                    ) : (
                      <>
                        <span className={`tabular-nums ${verdictTextColor(verdict)}`}>
                          {Number(r?.confidence ?? 0).toFixed(1)}%
                        </span>
                        <span className="hidden md:inline max-w-[240px] truncate">
                          {(r?.reasons || [])[0] || ""}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </TerminalPanel>
    </div>
  );
}
