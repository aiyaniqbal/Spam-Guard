import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { AsciiIdleGlyph, VerdictGlyph } from "../components/AsciiArt";
import { TerminalPanel } from "../components/TerminalPanel";

const SAMPLE_URLS = [
  "http://bit.ly/bank-kyc",
  "http://192.168.1.5/upi-verify",
  "https://paypa1-secure-login.top/auth",
  "https://xn--pypal-4ve.com/login",
  "https://hdfcbank.com",
];

function riskDisplay(level) {
  const l = String(level || "").toLowerCase();
  if (l === "high") return { token: "[HIGH_RISK]", cls: "text-danger", verdictKey: "spam" };
  if (l === "medium") return { token: "[MEDIUM_RISK]", cls: "text-warn", verdictKey: "uncertain" };
  return { token: "[LOW_RISK]", cls: "text-safe", verdictKey: "ham" };
}

export function LinkInspectorPage({ initialUrl = "" }) {
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState(null);

  const inspect = useCallback(async (target) => {
    const clean = String(target || "").trim();
    if (!clean) {
      setError("[err] supply a URL or domain string to audit_url()");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const data = await api.inspectLink(clean);
      setReport(data);
    } catch (err) {
      setError(`[err] static url parse failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialUrl) {
      setUrlInput(initialUrl);
      inspect(initialUrl);
    }
  }, [initialUrl, inspect]);

  const rd = report ? riskDisplay(report.risk_level) : null;

  return (
    <div className="space-y-10 sm:space-y-12">
      <header className="space-y-2 border-b border-line pb-8">
        <div className="text-xs text-phosphor">03 // ~/link_audit.sh</div>
        <h1 className="text-lg font-semibold text-text">Static Link Inspector</h1>
        <p className="max-w-2xl text-xs leading-relaxed text-text-dim">
          Decomposes URL structure locally in Python. SpamGuard never fetches, resolves redirects, or opens user-submitted URLs.
        </p>
      </header>

      <TerminalPanel
        pathLabel="~/stdin/target_url.txt"
        rightMeta={<span>zero_network_fetch=true</span>}
      >
        <div className="space-y-3">
          <div className="rounded-sm border border-line bg-void px-3 py-2 text-xs text-text-dim">
            <span className="text-phosphor">[safety_guarantee]</span> URL inspection is strictly static lexical parsing (scheme, raw IPv4/IPv6, punycode xn--, userinfo @, shorteners, high-risk TLDs, look-alike brands). Submitted links are never crawled or visited.
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              inspect(urlInput);
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (error) setError("");
              }}
              placeholder="e.g. http://bit.ly/bank-kyc or https://xn--pypal-4ve.com"
              aria-label="URL to inspect statically"
              className="flex-1 rounded-sm border border-line bg-void px-3 py-2 text-xs sm:text-sm text-text placeholder:text-text-dim focus:border-phosphor focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-sm border border-phosphor bg-phosphor px-4 py-2 text-xs font-semibold text-on-phosphor hover:opacity-90 disabled:opacity-50"
            >
              {loading ? "[auditing...]" : "audit_url()"}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-text-dim">$ fixtures:</span>
            {SAMPLE_URLS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setUrlInput(sample);
                  inspect(sample);
                }}
                className="rounded-xs border border-line bg-void px-2 py-1 text-text hover:border-phosphor hover:text-phosphor"
              >
                {sample}
              </button>
            ))}
          </div>

          {error ? (
            <div className="rounded-sm border border-line bg-void px-3 py-2 text-xs text-danger" role="alert">
              {error}
            </div>
          ) : null}
        </div>
      </TerminalPanel>

      <TerminalPanel
        pathLabel="~/stdout/url_audit.log"
        rightMeta={report ? <span>score={report.risk_score}/100</span> : <span>[idle]</span>}
      >
        {!report ? (
          <div className="flex flex-col items-center justify-center space-y-4 py-8 text-center">
            <AsciiIdleGlyph variant="link" label="Static disconnected link probe" />
            <div className="text-xs text-text-dim">
              [idle] submit a URL above or follow [inspect_url()] from ~/stdout/verdict.log
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="term-log-line term-stagger-0 flex items-start gap-3 border border-line bg-void p-3">
              <VerdictGlyph verdict={rd.verdictKey} />
              <div className={`font-semibold leading-snug ${rd.cls}`}>
                <div>[verdict] {rd.token} :: risk_score={report.risk_score}/100</div>
                <div className="mt-1 break-all text-xs font-normal text-text">
                  {report.normalized_url}
                </div>
              </div>
            </div>

            <div className="term-log-line term-stagger-1 grid grid-cols-1 gap-2 border border-line bg-void p-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="text-text-dim">scheme</div>
                <div className="text-text">{report.scheme || "none"}</div>
              </div>
              <div>
                <div className="text-text-dim">domain</div>
                <div className="break-all text-text">{report.domain || "none"}</div>
              </div>
              <div>
                <div className="text-text-dim">tld</div>
                <div className="text-text">{report.tld || "none"}</div>
              </div>
              <div>
                <div className="text-text-dim">path</div>
                <div className="break-all text-text">{report.path || "/"}</div>
              </div>
            </div>

            <div className="term-log-line term-stagger-2 flex flex-wrap gap-x-4 gap-y-1 text-text-dim">
              <span>https={String(report.is_https)}</span>
              <span>ip_host={String(report.is_ip_based)}</span>
              <span>shortener={String(report.is_shortened)}</span>
              <span>punycode={String(report.has_punycode)}</span>
              <span>userinfo_at={String(report.has_userinfo)}</span>
            </div>

            <div className="term-log-line term-stagger-3 border-t border-line pt-2.5 space-y-1">
              <div className="text-phosphor">[signals]</div>
              {(report.signals || []).length === 0 ? (
                <div className="pl-3 text-text-dim">+- zero static anomaly flags triggered</div>
              ) : (
                report.signals.map((sig, i) => (
                  <div key={`${sig.id}-${i}`} className="pl-3 text-text">
                    <span className="text-text-dim">+- [{sig.severity}]</span> {sig.label} :: {sig.detail}
                  </div>
                ))
              )}
            </div>

            <div className="term-log-line term-stagger-4 border-t border-line pt-2.5 space-y-1 text-text-dim">
              <div>
                <span className="text-phosphor">[reputation]</span> provider={report.reputation?.provider} · status={report.reputation?.status} :: {report.reputation?.message}
              </div>
              {(report.warnings || []).map((w, idx) => (
                <div key={idx} className="pl-3 text-text-dim">
                  [warn] {w}
                </div>
              ))}
              <div>[notice] {report.disclaimer}</div>
            </div>
          </div>
        )}
      </TerminalPanel>
    </div>
  );
}
