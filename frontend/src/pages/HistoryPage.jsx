import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import {
  formatUtcTimestamp,
  truncateSingleLine,
  verdictTextColor,
  verdictToken,
} from "../lib/format";
import { AsciiIdleGlyph } from "../components/AsciiArt";
import { ExplainSummaryBlock } from "../components/ExplainSummaryBlock";
import { TerminalPanel } from "../components/TerminalPanel";

const PAGE_LIMIT = 40;

export function HistoryPage() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusNote, setStatusNote] = useState("");

  // Filters
  const [q, setQ] = useState("");
  const [verdict, setVerdict] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Active filters applied to queries
  const [applied, setApplied] = useState({ q: "", verdict: "all", source: "all", dateFrom: "", dateTo: "" });

  // Selection & inspection
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [inspected, setInspected] = useState(null);
  const [explainData, setExplainData] = useState(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explainError, setExplainError] = useState("");
  const [confirmAction, setConfirmAction] = useState(null); // { type: "single"|"bulk"|"clear", id? }
  const [busyDelete, setBusyDelete] = useState(false);

  const fetchHistory = useCallback(async (filters, pageOffset) => {
    setLoading(true);
    setError("");
    try {
      const res = await api.listHistory({
        q: filters.q,
        verdict: filters.verdict,
        source: filters.source,
        date_from: filters.dateFrom,
        date_to: filters.dateTo,
        limit: PAGE_LIMIT,
        offset: pageOffset,
      });
      setItems(res.items || []);
      setTotal(res.total ?? 0);
      setSelectedIds(new Set());
    } catch (err) {
      setError(`[err] failed to read /var/log/scans.log: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHistory(applied, offset);
  }, [applied, offset, fetchHistory]);

  const applyFilters = (e) => {
    e?.preventDefault();
    setOffset(0);
    setApplied({ q: q.trim(), verdict, source: sourceFilter, dateFrom, dateTo });
  };

  const resetFilters = () => {
    setQ("");
    setVerdict("all");
    setSourceFilter("all");
    setDateFrom("");
    setDateTo("");
    setOffset(0);
    setApplied({ q: "", verdict: "all", source: "all", dateFrom: "", dateTo: "" });
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === items.length && items.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((r) => r.id)));
    }
  };

  const executeConfirmedDelete = async () => {
    if (!confirmAction) return;
    setBusyDelete(true);
    setError("");
    try {
      if (confirmAction.type === "single" && confirmAction.id != null) {
        await api.deleteHistoryRecord(confirmAction.id);
        if (inspected?.id === confirmAction.id) setInspected(null);
        setStatusNote(`[ok] deleted log record #${confirmAction.id}`);
      } else if (confirmAction.type === "bulk") {
        const ids = Array.from(selectedIds);
        const res = await api.bulkDeleteHistory(ids);
        if (inspected && ids.includes(inspected.id)) setInspected(null);
        setStatusNote(`[ok] purged ${res.deleted_count} selected log record(s)`);
      } else if (confirmAction.type === "clear") {
        const res = await api.clearHistory();
        setInspected(null);
        setStatusNote(`[ok] cleared sqlite store (${res.deleted_count} records removed)`);
      }
      setConfirmAction(null);
      await fetchHistory(applied, offset);
    } catch (err) {
      setError(`[err] delete operation failed: ${err.message}`);
    } finally {
      setBusyDelete(false);
    }
  };

  const openDetail = async (rec) => {
    setInspected(rec);
    setExplainData(null);
    setExplainError("");
    try {
      const fresh = await api.getHistoryRecord(rec.id);
      setInspected(fresh);
    } catch {
      // fallback to existing row data
    }
  };

  const loadExplanationForRecord = async (id) => {
    if (!id) return;
    setExplainLoading(true);
    setExplainError("");
    try {
      const res = await api.explainRecord(id);
      setExplainData(res);
    } catch (err) {
      setExplainError(`[err] failed loading summary: ${err.message}`);
    } finally {
      setExplainLoading(false);
    }
  };

  const exportUrl = api.historyExportUrl({
    q: applied.q,
    verdict: applied.verdict,
    source: applied.source,
    date_from: applied.dateFrom,
    date_to: applied.dateTo,
  });

  const startIdx = total === 0 ? 0 : offset + 1;
  const endIdx = Math.min(total, offset + items.length);

  return (
    <div className="space-y-10 sm:space-y-12">
      <header className="space-y-2 border-b border-line pb-8">
        <div className="text-xs text-phosphor">04 // /var/log/scans.log</div>
        <h1 className="text-lg font-semibold text-text">Audit History Log Stream</h1>
        <p className="max-w-2xl text-xs leading-relaxed text-text-dim">
          High-density SQLite WAL scan records rendered sequentially as monospace log lines.
        </p>
      </header>

      {/* Filter & Actions Command Bar */}
      <TerminalPanel
        pathLabel="~/query/filter_logs.sh"
        rightMeta={<span>total_rows={total}</span>}
      >
        <form onSubmit={applyFilters} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label htmlFor="hist-search" className="mb-1 block text-xs text-text-dim">
              grep_pattern
            </label>
            <input
              id="hist-search"
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="keyword, domain, or summary..."
              className="w-full rounded-sm border border-line bg-void px-2.5 py-1.5 text-xs text-text placeholder:text-text-dim focus:border-phosphor focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="hist-verdict" className="mb-1 block text-xs text-text-dim">
              verdict_filter
            </label>
            <select
              id="hist-verdict"
              value={verdict}
              onChange={(e) => setVerdict(e.target.value)}
              className="w-full rounded-sm border border-line bg-void px-2.5 py-1.5 text-xs text-text focus:border-phosphor focus:outline-none"
            >
              <option value="all">all</option>
              <option value="spam">[SPAM]</option>
              <option value="ham">[NOT_SPAM]</option>
              <option value="uncertain">[UNCERTAIN]</option>
            </select>
          </div>

          <div>
            <label htmlFor="hist-source" className="mb-1 block text-xs text-text-dim">
              source_filter
            </label>
            <select
              id="hist-source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="w-full rounded-sm border border-line bg-void px-2.5 py-1.5 text-xs text-text focus:border-phosphor focus:outline-none"
            >
              <option value="all">all</option>
              <option value="text">text</option>
              <option value="ocr">[ocr] image</option>
            </select>
          </div>

          <div>
            <label htmlFor="hist-from" className="mb-1 block text-xs text-text-dim">
              date_from (UTC)
            </label>
            <input
              id="hist-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-sm border border-line bg-void px-2.5 py-1.5 text-xs text-text focus:border-phosphor focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="hist-to" className="mb-1 block text-xs text-text-dim">
              date_to (UTC)
            </label>
            <input
              id="hist-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-sm border border-line bg-void px-2.5 py-1.5 text-xs text-text focus:border-phosphor focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 sm:col-span-2 lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="rounded-sm border border-phosphor bg-phosphor px-3 py-1.5 text-xs font-semibold text-on-phosphor hover:opacity-90"
              >
                apply_filter()
              </button>
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-sm border border-line bg-void px-3 py-1.5 text-xs text-text-dim hover:border-phosphor hover:text-text"
              >
                reset()
              </button>
              <a
                href={exportUrl}
                download
                className="rounded-sm border border-line bg-void px-3 py-1.5 text-xs text-phosphor hover:border-phosphor hover:no-underline"
              >
                export_csv()
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleSelectAll}
                disabled={items.length === 0}
                className="rounded-sm border border-line bg-void px-2.5 py-1.5 text-xs text-text-dim hover:border-phosphor hover:text-text disabled:opacity-40"
              >
                {selectedIds.size === items.length && items.length > 0 ? "unselect_page()" : "select_page()"}
              </button>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => setConfirmAction({ type: "bulk" })}
                className="rounded-sm border border-line bg-void px-2.5 py-1.5 text-xs text-text hover:border-phosphor disabled:opacity-40"
              >
                rm_selected({selectedIds.size})
              </button>
              <button
                type="button"
                disabled={total === 0}
                onClick={() => setConfirmAction({ type: "clear" })}
                className="rounded-sm border border-line bg-void px-2.5 py-1.5 text-xs text-text-dim hover:border-phosphor hover:text-text disabled:opacity-40"
              >
                truncate_all()
              </button>
            </div>
          </div>
        </form>
      </TerminalPanel>

      {/* Inline Confirmation Prompt */}
      {confirmAction ? (
        <div
          role="alertdialog"
          aria-label="Confirm record deletion"
          className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-phosphor bg-panel px-4 py-3 text-xs"
        >
          <span className="text-text">
            [confirm]{" "}
            {confirmAction.type === "single"
              ? `permanently remove record #${confirmAction.id} from SQLite?`
              : confirmAction.type === "bulk"
                ? `permanently remove ${selectedIds.size} selected record(s) from SQLite?`
                : `permanently truncate ALL (${total}) audit records from SQLite?`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busyDelete}
              onClick={executeConfirmedDelete}
              className="rounded-sm border border-phosphor bg-phosphor px-3 py-1 text-xs font-semibold text-on-phosphor"
            >
              {busyDelete ? "[deleting...]" : "confirm_rm()"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="rounded-sm border border-line bg-void px-3 py-1 text-xs text-text-dim hover:border-phosphor hover:text-text"
            >
              cancel()
            </button>
          </div>
        </div>
      ) : null}

      {statusNote ? (
        <div className="text-xs text-phosphor" role="status">
          {statusNote}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-sm border border-line bg-panel px-3 py-2 text-xs text-danger" role="alert">
          {error}
        </div>
      ) : null}

      {/* Scrolling Log Buffer (Strictly monospace log lines, no table grid) */}
      <TerminalPanel
        pathLabel="/var/log/scans.log"
        rightMeta={
          <span>
            rows {startIdx}..{endIdx} of {total}
          </span>
        }
        bodyClassName="p-0"
      >
        {loading ? (
          <div className="px-5 py-8 text-xs text-text-dim">[exec] streaming records from SQLite WAL...</div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center space-y-4 px-5 py-10 text-center">
            <AsciiIdleGlyph variant="log" label="Empty scan log state" />
            <div className="text-xs text-text-dim">
              [idle] no matching scan records in current buffer
            </div>
          </div>
        ) : (
          <div className="term-scroll max-h-[540px] divide-y divide-line overflow-y-auto text-xs">
            {items.map((rec) => {
              const checked = selectedIds.has(rec.id);
              const isSelectedDetail = inspected?.id === rec.id;
              return (
                <div
                  key={rec.id}
                  className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2 transition-colors hover:bg-void/70 ${
                    isSelectedDetail ? "bg-void" : ""
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-baseline gap-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Select record ${rec.id}`}
                      checked={checked}
                      onChange={() => toggleSelect(rec.id)}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-phosphor"
                    />
                    <span className="shrink-0 tabular-nums text-text-dim">
                      {formatUtcTimestamp(rec.created_at)}
                    </span>
                    {rec.source === "ocr" ? (
                      <span className="shrink-0 text-phosphor" title="Extracted from uploaded screenshot">
                        [ocr]
                      </span>
                    ) : null}
                    <span className="text-text-dim" aria-hidden="true">·</span>
                    <span className={`shrink-0 font-semibold ${verdictTextColor(rec.verdict)}`}>
                      {verdictToken(rec.verdict)}
                    </span>
                    <span className="text-text-dim" aria-hidden="true">·</span>
                    <span className="min-w-0 flex-1 truncate text-text">
                      {truncateSingleLine(rec.message || rec.message_preview, 96)}
                    </span>
                  </div>

                  <div className="flex shrink-0 items-center gap-3 pl-6 sm:pl-0">
                    <span className={`tabular-nums ${verdictTextColor(rec.verdict)}`}>
                      {Number(rec.confidence ?? 0).toFixed(1)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => openDetail(rec)}
                      className="text-phosphor hover:underline"
                    >
                      [inspect]
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAction({ type: "single", id: rec.id })}
                      className="text-text-dim hover:text-text"
                    >
                      [rm]
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2 text-xs text-text-dim">
          <span>
            offset={offset} · limit={PAGE_LIMIT}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_LIMIT))}
              className="rounded-xs border border-line bg-void px-2.5 py-1 text-xs text-text hover:border-phosphor disabled:opacity-40"
            >
              &lt;- prev
            </button>
            <button
              type="button"
              disabled={offset + PAGE_LIMIT >= total}
              onClick={() => setOffset((o) => o + PAGE_LIMIT)}
              className="rounded-xs border border-line bg-void px-2.5 py-1 text-xs text-text hover:border-phosphor disabled:opacity-40"
            >
              next -&gt;
            </button>
          </div>
        </div>
      </TerminalPanel>

      {/* Detailed Record Inspection Drawer */}
      {inspected ? (
        <TerminalPanel
          pathLabel={`/var/log/scans/${inspected.id}.json`}
          rightMeta={
            <button
              type="button"
              onClick={() => setInspected(null)}
              className="text-phosphor hover:underline"
            >
              close()
            </button>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-text-dim">
              <span>
                verdict:{" "}
                <span className={`font-semibold ${verdictTextColor(inspected.verdict)}`}>
                  {verdictToken(inspected.verdict)}
                </span>
              </span>
              <span>confidence: {Number(inspected.confidence ?? 0).toFixed(1)}%</span>
              <span>spam_prob: {(Number(inspected.spam_probability ?? 0) * 100).toFixed(1)}%</span>
              <span>source: <span className="text-phosphor">{inspected.source || "text"}</span></span>
              <span>model: {inspected.model_version}</span>
            </div>

            <div className="rounded-sm border border-line bg-void p-3.5 text-text whitespace-pre-wrap break-words">
              {inspected.message || inspected.message_preview}
            </div>

            <ExplainSummaryBlock
              verdict={inspected.verdict}
              explanation={explainData?.plain_explanation}
              shareText={explainData?.share_text}
              onRequestExplain={() => loadExplanationForRecord(inspected.id)}
              loading={explainLoading}
              error={explainError}
            />

            {inspected.reasons && inspected.reasons.length > 0 ? (
              <div className="space-y-1">
                <div className="text-text-dim">[reasons]</div>
                {inspected.reasons.map((r, i) => (
                  <div key={i} className="pl-3 text-text">
                    +- {r}
                  </div>
                ))}
              </div>
            ) : null}

            {inspected.extracted_urls && inspected.extracted_urls.length > 0 ? (
              <div className="space-y-1">
                <div className="text-text-dim">[extracted_urls]</div>
                {inspected.extracted_urls.map((u) => (
                  <div key={u} className="pl-3 text-phosphor break-all">
                    +- {u}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </TerminalPanel>
      ) : null}
    </div>
  );
}
