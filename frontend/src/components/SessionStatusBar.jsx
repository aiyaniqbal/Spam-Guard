import { useEffect, useMemo, useState } from "react";
import { formatUtcClock } from "../lib/format";

function getSessionId() {
  try {
    const existing = window.sessionStorage.getItem("spamguard_sid");
    if (existing) return existing;
    const id = Math.floor(0x100000 + Math.random() * 0x8fffff)
      .toString(16)
      .toUpperCase();
    window.sessionStorage.setItem("spamguard_sid", id);
    return id;
  } catch {
    return "SG00A1";
  }
}

export function SessionStatusBar({ apiStatus, modelVersion, theme, onToggleTheme }) {
  const sid = useMemo(() => getSessionId(), []);
  const [clock, setClock] = useState(() => formatUtcClock());

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(formatUtcClock());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const isLive = apiStatus === "online";
  const nextTheme = theme === "dark" ? "light" : "dark";

  return (
    <div
      className="border-b border-line/70 bg-void py-2.5 text-[11px] text-text-dim"
      role="status"
      aria-label="Diagnostic session status"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-text">
            <span
              className={isLive ? "term-dot-live text-phosphor" : "text-text-dim"}
              aria-hidden="true"
            >
              ●
            </span>
            <span>
              [{apiStatus === "online" ? "LIVE" : apiStatus === "offline" ? "OFFLINE" : "INIT"}]
            </span>
          </span>
          <span className="text-line" aria-hidden="true">/</span>
          <span>
            sid:<span className="text-text">{sid}</span>
          </span>
          <span className="hidden text-line sm:inline" aria-hidden="true">/</span>
          <span className="hidden sm:inline">
            model:<span className="text-phosphor">{modelVersion || "spamguard-sms-v3.0.0"}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="tabular-nums">{clock}</span>
          <span className="text-line" aria-hidden="true">/</span>
          <button
            type="button"
            onClick={onToggleTheme}
            className="rounded-sm border border-line bg-panel px-2.5 py-0.5 text-[11px] text-phosphor transition-colors hover:border-phosphor"
            aria-label={`Switch theme to ${nextTheme}`}
          >
            toggle_theme(&quot;{nextTheme}&quot;)
          </button>
        </div>
      </div>
    </div>
  );
}
