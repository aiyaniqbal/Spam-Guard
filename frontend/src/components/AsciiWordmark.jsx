const WORDMARK_LINES = [
  " ╔█████╗╔█████╗  ╔███╗  ╔██╗╔██╗  ╔█████╗ ██╗  ██╗ ╔███╗  ╔█████╗ ╔█████╗ ",
  " ██╔───╝██╔──██╗██╔─██╗ ████████╗██╔────╝ ██│  ██│██╔─██╗ ██╔──██╗██╔──██╗",
  " ╚████╗ ██████╔╝███████╗██╔███╔██│██│ ███╗██│  ██│███████╗██████╔╝██│  ██│",
  " ╔───██╗██╔───╝ ██╔──██│██│╚█╔╝██│██│  ██│██│  ██│██╔──██│██╔──██╗██│  ██│",
  " ╚█████╝██│     ██│  ██│██│ ╚╝ ██│╚█████╔╝╚█████╔╝██│  ██│██│  ██│██████╔╝",
];

const COMPACT_LINES = [
  "╔──────────────────────────────╗",
  "│ █ SPAMGUARD // v3.0.0        │",
  "╚──────────────────────────────╝",
];

export function AsciiWordmark() {
  return (
    <div className="w-full overflow-hidden">
      <pre
        className="term-wordmark-pre hidden select-none font-normal text-phosphor md:block"
        aria-label="SPAMGUARD"
      >
        {WORDMARK_LINES.join("\n")}
      </pre>
      <pre
        className="term-wordmark-compact select-none font-normal text-phosphor md:hidden"
        aria-label="SPAMGUARD"
      >
        {COMPACT_LINES.join("\n")}
      </pre>
    </div>
  );
}
