import { ROUTES, normalizeRoutePath } from "../lib/routes";
import { AmbientFog } from "./AmbientFog";
import { SessionStatusBar } from "./SessionStatusBar";

export function AppShell({
  currentPath,
  onNavigate,
  apiStatus,
  modelVersion,
  theme,
  onToggleTheme,
  children,
}) {
  const activePath = normalizeRoutePath(currentPath);
  const navRoutes = ROUTES.filter((r) => !r.hiddenInNav);

  const handleLinkClick = (e, targetPath) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate(targetPath);
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-void text-text">
      <AmbientFog />

      <div className="relative z-10 flex min-h-screen flex-col">
        {/* Zone 1: Bounded Header (System Status Strip + Differentiated Nav Bar) */}
        <header className="border-b border-line bg-panel">
          <SessionStatusBar
            apiStatus={apiStatus}
            modelVersion={modelVersion}
            theme={theme}
            onToggleTheme={onToggleTheme}
          />

          <nav
            aria-label="Primary terminal navigation"
            className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3.5 text-xs sm:px-6"
          >
            <a
              href="/"
              onClick={(e) => handleLinkClick(e, "/")}
              className="font-semibold tracking-tight text-phosphor hover:no-underline"
            >
              ~$ spamguard
            </a>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
              {navRoutes.map((route) => {
                const isActive = activePath === route.path;
                return (
                  <a
                    key={route.path}
                    href={route.path}
                    onClick={(e) => handleLinkClick(e, route.path)}
                    aria-current={isActive ? "page" : undefined}
                    className={`rounded-xs border px-2.5 py-1 transition-colors hover:no-underline ${
                      isActive
                        ? "border-phosphor bg-void font-medium text-phosphor"
                        : "border-transparent text-text-dim hover:border-line hover:text-text"
                    }`}
                  >
                    <span className="text-text-dim">{route.section}:</span>
                    <span>{route.label}</span>
                  </a>
                );
              })}
            </div>
          </nav>
        </header>

        {/* Zones 2 & 3: Spacious Main Stage */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-14 sm:pb-24">
          {children}
        </main>

        <footer className="border-t border-line bg-void/90 text-xs text-text-dim">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 sm:px-6">
            <span>
              spamguard // cpu tfidf + logreg classifier · built by{" "}
              <a
                href="/about"
                onClick={(e) => handleLinkClick(e, "/about")}
                className="text-text hover:text-phosphor"
              >
                Aiyan Iqbal
              </a>
            </span>
            <span>[notice] automated risk score only — never disclose OTP/PIN</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
