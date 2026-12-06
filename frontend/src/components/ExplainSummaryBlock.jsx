import { useEffect, useState } from "react";

function buildShareString(verdict, explanation) {
  const v = String(verdict || "uncertain").toLowerCase();
  const headline =
    v === "spam"
      ? "Heads up — this message looks like a scam / spam."
      : v === "ham"
        ? "Looks safe — no scam signs found in this message."
        : "Be careful — this message could not be verified as safe.";
  return `${headline}\n\n${String(explanation || "").trim()}\n\n— checked with SpamGuard`;
}

async function copyTextSafe(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  document.body.removeChild(ta);
}

export function ExplainSummaryBlock({
  verdict,
  explanation,
  shareText = "",
  onRequestExplain = null,
  loading = false,
  error = "",
}) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setExpanded(false);
    setCopied(false);
  }, [explanation, verdict]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && !explanation && onRequestExplain) {
      onRequestExplain();
    }
  };

  const handleCopy = async () => {
    if (!explanation) return;
    const payload = shareText || buildShareString(verdict, explanation);
    try {
      await copyTextSafe(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-2.5 border-t border-line pt-3 text-xs">
      <button
        type="button"
        onClick={handleToggle}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 text-left text-text transition-colors hover:text-phosphor"
      >
        <span>
          <span className="text-phosphor">[explain]</span> plain-language summary available
        </span>
        <span className="shrink-0 text-phosphor">
          {expanded ? "<- collapse" : "-> expand"}
        </span>
      </button>

      {expanded ? (
        <div className="space-y-3 rounded-sm border border-line bg-void p-4">
          {loading ? (
            <div className="text-xs text-text-dim">[exec] generating plain summary...</div>
          ) : error ? (
            <div className="text-xs text-danger">{error}</div>
          ) : explanation ? (
            <>
              {/* Deliberately readable non-dense block for sharing with non-technical readers */}
              <div className="text-[11px] uppercase tracking-wider text-text-dim">
                Readable summary to share
              </div>
              <p className="m-0 text-[15px] leading-relaxed text-text">
                {explanation}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="rounded-sm border border-line bg-panel px-3 py-1.5 text-xs text-phosphor transition-colors hover:border-phosphor"
                >
                  copy_explanation()
                </button>
                {copied ? (
                  <span className="text-xs text-phosphor" role="status">
                    [copied]
                  </span>
                ) : (
                  <span className="text-[11px] text-text-dim">
                    zero jargon · ready to paste into WhatsApp / SMS
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="text-xs text-text-dim">[idle] no explanation available</div>
          )}
        </div>
      ) : null}
    </div>
  );
}
