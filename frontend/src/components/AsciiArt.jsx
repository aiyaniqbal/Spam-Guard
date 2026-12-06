const PADLOCK_ART = [
  "          ..::--====--::..          ",
  "        .:+▒▓██████████▓▒+:.        ",
  "       :+▓███▓▒+::::+▒▓███▓+:       ",
  "      :▓███▒:.        .:▒███▓:      ",
  "      :▓███:            :███▓:      ",
  "      :▓███:            :███▓:      ",
  "   .:+▒██████████████████████▒+:.   ",
  "  .:▓██████████████████████████▓:.  ",
  "  :▓█████▓▒▒▒▒░░░░░░░░▒▒▒▒▓█████▓:  ",
  "  :▓████▒:.    .:▒▓▒:.   .:▒████▓:  ",
  "  :▓████░     .:▓███▓:.    ░████▓:  ",
  "  :▓████░      :▒███▒:     ░████▓:  ",
  "  :▓████░       ░▓█▓░      ░████▓:  ",
  "  :▓████▒:.     .▒█▒.    .:▒████▓:  ",
  "  :▓██████▓▒▒░░░░░░░░░░▒▒▓██████▓:  ",
  "  .:▓██████████████████████████▓:.  ",
  "   ':+▒▓▓██████████████████▓▓▒+:'   ",
];

const SHIELD_LENS_ART = [
  "      ..::--==++++++++==--::..      ",
  "   .:+▒▓████████████████████▓▒+:.   ",
  "  .:▓███▓▒▒░░░░░░░░░░░░░░▒▒▓███▓:.  ",
  "  :▓███▓░     ..::--::..   ░▓███▓:  ",
  "  :▓███░    .:▒▓█████▓▒:.   ░███▓:  ",
  "  :▓███░   :▓██▒:..:▒██▓:   ░███▓:  ",
  "  :▓███░   ░██▓  ++  ▓██░   ░███▓:  ",
  "  :▓███░   :▒██▓:..:▓██▒:   ░███▓:  ",
  "  .:▓███░   ':▒▓█████▓▒:'  ░███▓:.  ",
  "   :▓███▒.      ''''      .▒███▓:   ",
  "    ':▓███▒:.          .:▒███▓:'    ",
  "      ':▒████▓▒+::::+▒▓████▒:'      ",
  "        ':+▒▓██████████▓▒+:'        ",
  "           ''::+▒██▒+::''           ",
];

const IDLE_VARIANTS = {
  radar: [
    "        . - + - .        ",
    "     . '    :    ' .     ",
    "   :   .  ░▒▓▒░  .   :   ",
    "   :      ▒▓█▓▒      :   ",
    "     ' .    :    . '     ",
    "        ' - + - '        ",
  ],
  batch: [
    "   ..--===+===--..   ",
    "  : ░▒▓██ CSV ██▓▒░ : ",
    "  : ░▒░░░ --- ░░░▒░ : ",
    "   ''--===+===--''   ",
  ],
  log: [
    "   .:===============:.   ",
    "  : ▓█ /var/log     ░ :  ",
    "  : ▒░ 0 records    . :  ",
    "   ':===============:'   ",
  ],
  link: [
    "   ..==.         .==..   ",
    "  : ░▓█ )---x---( █▓░ :  ",
    "   ''=='  static '==''   ",
  ],
};

const VERDICT_GLYPHS = {
  spam: [
    "   /▓\\   ",
    "  /▒!▒\\  ",
    " /░▓█▓░\\ ",
  ],
  ham: [
    " .+▒▓▒+. ",
    " :░ ✓ ░: ",
    " ':▒▓▒:' ",
  ],
  uncertain: [
    "  .:▒:.  ",
    " :░ ? ░: ",
    "  ':▒:'  ",
  ],
};

export function AsciiVaultIllustration() {
  return (
    <figure className="m-0 flex flex-col items-center justify-center py-2">
      <pre
        aria-label="Local cryptographic vault padlock ASCII illustration"
        className="select-none text-[10px] sm:text-xs leading-[1.15] text-phosphor"
      >
        {PADLOCK_ART.join("\n")}
      </pre>
      <figcaption className="mt-4 text-[11px] text-text-dim">
        fig 01 // local-cpu isolation · zero external payload exfiltration
      </figcaption>
    </figure>
  );
}

export function AsciiShieldIllustration() {
  return (
    <figure className="m-0 flex flex-col items-center justify-center py-2">
      <pre
        aria-label="Inspection shield and optical lens ASCII illustration"
        className="select-none text-[10px] sm:text-xs leading-[1.15] text-phosphor"
      >
        {SHIELD_LENS_ART.join("\n")}
      </pre>
      <figcaption className="mt-4 text-[11px] text-text-dim">
        fig 02 // static lexical shield · tfidf + rule verification lens
      </figcaption>
    </figure>
  );
}

export function AsciiIdleGlyph({ variant = "radar", label }) {
  const lines = IDLE_VARIANTS[variant] || IDLE_VARIANTS.radar;
  return (
    <pre
      aria-hidden={label ? undefined : "true"}
      aria-label={label}
      className="select-none text-[11px] leading-[1.2] text-text-dim"
    >
      {lines.join("\n")}
    </pre>
  );
}

export function VerdictGlyph({ verdict }) {
  const v = String(verdict || "").toLowerCase();
  const key = v === "spam" ? "spam" : v === "ham" ? "ham" : "uncertain";
  const colorCls =
    key === "spam" ? "text-danger" : key === "ham" ? "text-safe" : "text-warn";

  return (
    <pre
      aria-hidden="true"
      className={`select-none shrink-0 text-[11px] leading-[1.1] font-semibold ${colorCls}`}
    >
      {VERDICT_GLYPHS[key].join("\n")}
    </pre>
  );
}
