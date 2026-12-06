import { useEffect, useState } from "react";

const GLYPHS = [".", ":", "+", "=", "*", "#", "%", "@", "░", "▒"];
const COLS = 96;
const ROWS = 40;
const DENSITY = 0.015; // ~1.5% sparse occupancy

function buildFogField() {
  const lines = [];
  for (let r = 0; r < ROWS; r++) {
    let row = "";
    for (let c = 0; c < COLS; c++) {
      if (Math.random() < DENSITY) {
        row += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      } else {
        row += " ";
      }
    }
    lines.push(row);
  }
  return lines.join("\n");
}

export function AmbientFog() {
  const [fog, setFog] = useState(() => buildFogField());

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (mq?.matches) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      setFog(buildFogField());
    }, 2600);

    return () => window.clearInterval(timer);
  }, []);

  return (
    <pre className="term-fog-layer" aria-hidden="true">
      {fog}
    </pre>
  );
}
