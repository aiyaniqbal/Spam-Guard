import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { TerminalPanel } from "../components/TerminalPanel";

function renderAsciiBar(pct, width = 20) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const filled = Math.round((clamped / 100) * width);
  return `${"█".repeat(filled)}${"░".repeat(Math.max(0, width - filled))}`;
}

export function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.analyticsSummary();
        if (active) setData(res);
      } catch (err) {
        if (active) setError(`[err] failed loading telemetry: ${err.message}`);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const maxTrend = data?.daily_trends?.length
    ? Math.max(...data.daily_trends.map((d) => d.total || 0), 1)
    : 1;

  const maxCat = data?.top_categories?.length
    ? Math.max(...data.top_categories.map((c) => c.count || 0), 1)
    : 1;

  return (
    <div className="space-y-10 sm:space-y-12">
      <header className="space-y-2 border-b border-line pb-8">
        <div className="text-xs text-phosphor">05 // /proc/spamguard/stats</div>
        <h1 className="text-lg font-semibold text-text">Telemetry &amp; Scan Distribution</h1>
        <p className="max-w-2xl text-xs leading-relaxed text-text-dim">
          Live metrics queried directly from local SQLite audit storage.
        </p>
      </header>

      {loading ? (
        <TerminalPanel pathLabel="/proc/spamguard/stats">
          <div className="text-xs text-text-dim">[exec] aggregating SQLite counters...</div>
        </TerminalPanel>
      ) : error ? (
        <TerminalPanel pathLabel="/proc/spamguard/stats">
          <div className="text-xs text-danger">{error}</div>
        </TerminalPanel>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 border-l border-t border-line sm:grid-cols-5">
            <div className="border-b border-r border-line bg-panel p-3">
              <div className="text-xs text-text-dim">total_scans</div>
              <div className="mt-1 text-lg font-semibold text-phosphor tabular-nums">
                {data.total_analyzed}
              </div>
            </div>
            <div className="border-b border-r border-line bg-panel p-3">
              <div className="text-xs text-text-dim">[SPAM]</div>
              <div className="mt-1 text-lg font-semibold text-danger tabular-nums">
                {data.spam_count}
              </div>
              <div className="text-[11px] text-text-dim">{data.spam_percentage}%</div>
            </div>
            <div className="border-b border-r border-line bg-panel p-3">
              <div className="text-xs text-text-dim">[NOT_SPAM]</div>
              <div className="mt-1 text-lg font-semibold text-safe tabular-nums">
                {data.ham_count}
              </div>
              <div className="text-[11px] text-text-dim">{data.ham_percentage}%</div>
            </div>
            <div className="border-b border-r border-line bg-panel p-3">
              <div className="text-xs text-text-dim">[UNCERTAIN]</div>
              <div className="mt-1 text-lg font-semibold text-warn tabular-nums">
                {data.uncertain_count}
              </div>
              <div className="text-[11px] text-text-dim">{data.uncertain_percentage}%</div>
            </div>
            <div className="col-span-2 border-b border-r border-line bg-panel p-3 sm:col-span-1">
              <div className="text-xs text-text-dim">avg_confidence</div>
              <div className="mt-1 text-lg font-semibold text-text tabular-nums">
                {data.avg_confidence}%
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <TerminalPanel pathLabel="/proc/spamguard/verdict_bars">
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="w-24 text-danger">[SPAM]</span>
                  <span className="text-danger">{renderAsciiBar(data.spam_percentage, 22)}</span>
                  <span className="w-16 text-right tabular-nums text-text-dim">
                    {data.spam_percentage}%
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="w-24 text-safe">[NOT_SPAM]</span>
                  <span className="text-safe">{renderAsciiBar(data.ham_percentage, 22)}</span>
                  <span className="w-16 text-right tabular-nums text-text-dim">
                    {data.ham_percentage}%
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="w-24 text-warn">[UNCERTAIN]</span>
                  <span className="text-warn">{renderAsciiBar(data.uncertain_percentage, 22)}</span>
                  <span className="w-16 text-right tabular-nums text-text-dim">
                    {data.uncertain_percentage}%
                  </span>
                </div>
              </div>
            </TerminalPanel>

            <TerminalPanel pathLabel="/proc/spamguard/top_categories">
              {(data.top_categories || []).length === 0 ? (
                <div className="text-xs text-text-dim">
                  [idle] zero threat categories recorded yet
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  {data.top_categories.map((cat) => {
                    const pct = (cat.count / maxCat) * 100;
                    return (
                      <div key={cat.category} className="flex items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 truncate text-text">{cat.category}</span>
                        <span className="text-phosphor">{renderAsciiBar(pct, 16)}</span>
                        <span className="w-10 text-right tabular-nums text-text-dim">
                          {cat.count}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </TerminalPanel>
          </div>

          <TerminalPanel pathLabel="/var/log/daily_trends.log">
            {(data.daily_trends || []).length === 0 ? (
              <div className="text-xs text-text-dim">[idle] no daily activity logged yet</div>
            ) : (
              <div className="space-y-1.5 text-xs">
                {data.daily_trends.map((row) => {
                  const pct = (row.total / maxTrend) * 100;
                  return (
                    <div
                      key={row.date}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-1 last:border-b-0 last:pb-0"
                    >
                      <span className="tabular-nums text-text">{row.date}</span>
                      <span className="text-phosphor">{renderAsciiBar(pct, 18)}</span>
                      <span className="tabular-nums text-text-dim">
                        tot={row.total} ·{" "}
                        <span className="text-danger">spam={row.spam}</span> ·{" "}
                        <span className="text-safe">ham={row.ham}</span> ·{" "}
                        <span className="text-warn">unc={row.uncertain}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="mt-3 border-t border-line pt-2 text-[11px] text-text-dim">
              [note] {data.note}
            </div>
          </TerminalPanel>
        </>
      ) : null}
    </div>
  );
}
