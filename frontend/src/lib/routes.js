export const ROUTES = [
  { path: "/", label: "detect", file: "~/detector.sh", section: "01", desc: "single-message inference" },
  { path: "/detect", label: "detect", file: "~/detector.sh", hiddenInNav: true },
  { path: "/batch-scan", label: "batch", file: "~/batch_mount.sh", section: "02", desc: "csv / bulk buffer scan" },
  { path: "/link-inspector", label: "links", file: "~/link_audit.sh", section: "03", desc: "static url decomposition" },
  { path: "/history", label: "history", file: "/var/log/scans.log", section: "04", desc: "sqlite audit log stream" },
  { path: "/analytics", label: "telemetry", file: "/proc/spamguard/stats", section: "05", desc: "distribution & trends" },
  { path: "/model-data", label: "model", file: "/etc/model/manifest.json", section: "06", desc: "tfidf + logreg provenance" },
  { path: "/how-it-works", label: "pipeline", file: "/sys/pipeline.trace", section: "07", desc: "vertical inference trace" },
  { path: "/about", label: "about", file: "/etc/about.txt", section: "08", desc: "author, faq & system spec" },
];

export function normalizeRoutePath(pathname) {
  if (!pathname || pathname === "/") return "/";
  const trimmed = pathname.replace(/\/+$/, "");
  if (trimmed === "/detect") return "/";
  const match = ROUTES.find((r) => r.path === trimmed);
  return match ? match.path : "/";
}

export function getRouteMeta(pathname) {
  const normalized = normalizeRoutePath(pathname);
  return ROUTES.find((r) => r.path === normalized) || ROUTES[0];
}
