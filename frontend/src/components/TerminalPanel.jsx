export function TerminalPanel({
  pathLabel,
  rightMeta,
  children,
  className = "",
  bodyClassName = "p-5 sm:p-6",
}) {
  return (
    <section
      className={`rounded-sm border border-line bg-panel ${className}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-void/60 px-4 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* 3 inert monochrome terminal dots */}
          <span className="inline-flex items-center gap-1.5 text-text-dim" aria-hidden="true">
            <span className="inline-block h-2 w-2 rounded-xs border border-line bg-line/70" />
            <span className="inline-block h-2 w-2 rounded-xs border border-line bg-line/70" />
            <span className="inline-block h-2 w-2 rounded-xs border border-line bg-line/70" />
          </span>
          <span className="truncate font-medium text-text">{pathLabel}</span>
        </div>
        {rightMeta ? (
          <div className="flex flex-wrap items-center gap-3 text-text-dim">
            {rightMeta}
          </div>
        ) : null}
      </header>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}
