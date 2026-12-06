/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        void: "var(--void)",
        panel: "var(--panel)",
        line: "var(--line)",
        text: "var(--text)",
        "text-dim": "var(--text-dim)",
        phosphor: "var(--phosphor)",
        "phosphor-dim": "var(--phosphor-dim)",
        "on-phosphor": "var(--on-phosphor)",
        danger: "var(--danger)",
        safe: "var(--safe)",
        warn: "var(--warn)",
      },
      fontFamily: {
        mono: ['"IBM Plex Mono"', '"Space Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
        sans: ['"IBM Plex Mono"', '"Space Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
      },
      borderRadius: {
        none: "0px",
        xs: "1px",
        sm: "2px",
        DEFAULT: "2px",
        md: "3px",
        lg: "3px",
        full: "2px",
      },
      boxShadow: {
        none: "none",
      },
    },
  },
  plugins: [],
};
