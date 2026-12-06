import { useCallback, useEffect, useState } from "react";
import { api } from "./lib/api";
import { normalizeRoutePath } from "./lib/routes";
import { applyTheme, getInitialTheme } from "./lib/theme";
import { AppShell } from "./components/AppShell";
import { DetectorPage } from "./pages/DetectorPage";
import { BatchScanPage } from "./pages/BatchScanPage";
import { LinkInspectorPage } from "./pages/LinkInspectorPage";
import { HistoryPage } from "./pages/HistoryPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { ModelDataPage } from "./pages/ModelDataPage";
import { HowItWorksPage } from "./pages/HowItWorksPage";
import { AboutPage } from "./pages/AboutPage";

export function App() {
  const [locationState, setLocationState] = useState(() => ({
    pathname: window.location.pathname,
    search: window.location.search,
  }));
  const [theme, setTheme] = useState(() => applyTheme(getInitialTheme(), false));
  const [apiStatus, setApiStatus] = useState("checking");
  const [modelVersion, setModelVersion] = useState("spamguard-sms-v3.0.0");
  const [ocrAvailable, setOcrAvailable] = useState(true);

  // Sync popstate (browser Back / Forward)
  useEffect(() => {
    const onPopState = () => {
      setLocationState({
        pathname: window.location.pathname,
        search: window.location.search,
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Poll /health once on boot + every 30s
  useEffect(() => {
    let active = true;
    const checkHealth = async () => {
      try {
        const res = await api.health();
        if (!active) return;
        if (res.status === "ok" && res.model_loaded) {
          setApiStatus("online");
        } else {
          setApiStatus("offline");
        }
        if (res.model_version) {
          setModelVersion(res.model_version);
        }
        if (typeof res.ocr_available === "boolean") {
          setOcrAvailable(res.ocr_available);
        }
      } catch {
        if (active) setApiStatus("offline");
      }
    };
    checkHealth();
    const timer = window.setInterval(checkHealth, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const navigate = useCallback((to) => {
    const url = new URL(to, window.location.origin);
    window.history.pushState({}, "", `${url.pathname}${url.search}`);
    setLocationState({ pathname: url.pathname, search: url.search });
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  const handleToggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(applyTheme(next, true));
  };

  const activeRoute = normalizeRoutePath(locationState.pathname);
  const queryParams = new URLSearchParams(locationState.search);
  const initialSample = queryParams.get("sample") || "";
  const initialUrl = queryParams.get("url") || "";

  let pageContent;
  switch (activeRoute) {
    case "/batch-scan":
      pageContent = <BatchScanPage />;
      break;
    case "/link-inspector":
      pageContent = <LinkInspectorPage initialUrl={initialUrl} />;
      break;
    case "/history":
      pageContent = <HistoryPage />;
      break;
    case "/analytics":
      pageContent = <AnalyticsPage />;
      break;
    case "/model-data":
      pageContent = <ModelDataPage />;
      break;
    case "/how-it-works":
      pageContent = <HowItWorksPage onNavigate={navigate} />;
      break;
    case "/about":
      pageContent = <AboutPage onNavigate={navigate} />;
      break;
    case "/":
    default:
      pageContent = (
        <DetectorPage
          onNavigate={navigate}
          initialSample={initialSample}
          ocrAvailable={ocrAvailable}
        />
      );
      break;
  }

  return (
    <AppShell
      currentPath={activeRoute}
      onNavigate={navigate}
      apiStatus={apiStatus}
      modelVersion={modelVersion}
      theme={theme}
      onToggleTheme={handleToggleTheme}
    >
      {pageContent}
    </AppShell>
  );
}
