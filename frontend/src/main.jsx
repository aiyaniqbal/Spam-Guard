import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/index.css";
import { applyTheme, getInitialTheme } from "./lib/theme";
import { App } from "./App";

// Initialize data-theme synchronously before React mounts
applyTheme(getInitialTheme(), false);

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
