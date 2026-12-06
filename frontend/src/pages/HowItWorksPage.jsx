import { AsciiShieldIllustration } from "../components/AsciiArt";
import { TerminalPanel } from "../components/TerminalPanel";

const PIPELINE_TRACE = [
  {
    step: "01",
    stage: "tokenize",
    file: "ml/preprocessing.py",
    annotation: "clean whitespace, mask raw phones/currency/urls to canonical tokens while preserving obfuscations",
    output: "[parse] tokenized 14 tokens (url=1, phone=0, otp_token=1) -> normalized string",
  },
  {
    step: "02",
    stage: "vectorize",
    file: "sklearn.FeatureUnion",
    annotation: "project normalized text across word n-grams (1-2, 25k dims) + char_wb n-grams (3-5, 30k dims) for typo resilience",
    output: "[vec] sparse TF-IDF matrix ready (shape=1x55000, nnz=42)",
  },
  {
    step: "03",
    stage: "classify",
    file: "LogisticRegression",
    annotation: "evaluate calibrated logistic decision hyperplane locally on CPU (spamguard-sms-v3.0.0) without calling external APIs",
    output: "[ml] p_ml(spam)=0.8421 · p_ml(ham)=0.1579",
  },
  {
    step: "04",
    stage: "rule_signals",
    file: "backend/app/ml/rules.py",
    annotation: "scan deterministic lexical rules (OTP solicitation, UPI collect lure, raw IPv4/shortener hosts, benign transactional safeguards) weighted at 0.15",
    output: "[signals] triggered=[\"otp_phish\", \"shortened_url\"] · rule_score=0.78 -> hybrid_p=0.8328",
  },
  {
    step: "05",
    stage: "verdict",
    file: "backend/app/ml/classifier.py",
    annotation: "map hybrid probability into [NOT_SPAM] (<35%), [UNCERTAIN] (35-65%), or [SPAM] (>65%) and persist optional SQLite WAL audit log",
    output: "[verdict] [SPAM] :: confidence=83.3% -> log persisted to /var/log/scans.log",
  },
];

export function HowItWorksPage({ onNavigate }) {
  const handleNav = (e, to) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  return (
    <div className="space-y-10 sm:space-y-12">
      <header className="space-y-2 border-b border-line pb-8">
        <div className="text-xs text-phosphor">07 // /sys/pipeline.trace</div>
        <h1 className="text-lg font-semibold text-text">Request Lifecycle Trace</h1>
        <p className="max-w-2xl text-xs leading-relaxed text-text-dim">
          Top-to-bottom diagnostic execution trace for every POST /predict invocation: tokenize -&gt; vectorize -&gt; classify -&gt; rule signals -&gt; verdict.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        <TerminalPanel className="lg:col-span-5" pathLabel="/sys/inspect/pipeline.ascii">
          <div className="flex h-full items-center justify-center py-4">
            <AsciiShieldIllustration />
          </div>
        </TerminalPanel>

        <TerminalPanel className="lg:col-span-7" pathLabel="/sys/pipeline.trace --verbose">
          <div className="space-y-0 divide-y divide-line text-xs">
            {PIPELINE_TRACE.map((item, idx) => (
              <div
                key={item.step}
                className={`term-log-line term-stagger-${idx} space-y-2 py-4 first:pt-1 last:pb-1`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold text-phosphor">[{item.step}]</span>
                    <span className="font-semibold text-text">{item.stage}</span>
                    <span className="text-text-dim">-&gt; {item.file}</span>
                  </div>
                  {idx < PIPELINE_TRACE.length - 1 ? (
                    <span className="text-text-dim">| next: {PIPELINE_TRACE[idx + 1].stage}</span>
                  ) : (
                    <span className="text-phosphor">[EXIT 0]</span>
                  )}
                </div>

                <div className="pl-7 leading-relaxed text-text-dim">{item.annotation}</div>

                <div className="pl-7">
                  <code className="block rounded-xs border border-line bg-void px-3 py-2 text-text">
                    {item.output}
                  </code>
                </div>
              </div>
            ))}
          </div>
        </TerminalPanel>
      </div>

      <TerminalPanel pathLabel="/etc/decision_bands.conf">
        <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
          <div className="border border-line bg-void p-4">
            <div className="font-semibold text-safe">[NOT_SPAM] // 0.00 - 0.35</div>
            <p className="mt-1.5 leading-relaxed text-text-dim">
              Low-risk natural conversation or legitimate service notification with benign safeguard signals.
            </p>
          </div>
          <div className="border border-line bg-void p-4">
            <div className="font-semibold text-warn">[UNCERTAIN] // 0.35 - 0.65</div>
            <p className="mt-1.5 leading-relaxed text-text-dim">
              Borderline signal strength (4.94% on validation) — surfaced explicitly for manual verification instead of guessing.
            </p>
          </div>
          <div className="border border-line bg-void p-4">
            <div className="font-semibold text-danger">[SPAM] // 0.65 - 1.00</div>
            <p className="mt-1.5 leading-relaxed text-text-dim">
              Calibrated malicious SMS, OTP harvest, UPI collect trap, fee phishing, or predatory task scam pattern.
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5">
          <a
            href="/"
            onClick={(e) => handleNav(e, "/")}
            className="rounded-sm border border-phosphor bg-phosphor px-4 py-2 text-xs font-semibold text-on-phosphor hover:no-underline"
          >
            open_detector()
          </a>
          <a
            href="/model-data"
            onClick={(e) => handleNav(e, "/model-data")}
            className="rounded-sm border border-line bg-void px-4 py-2 text-xs text-phosphor hover:border-phosphor hover:no-underline"
          >
            inspect_manifest()
          </a>
        </div>
      </TerminalPanel>
    </div>
  );
}
