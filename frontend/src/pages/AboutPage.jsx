import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { AsciiVaultIllustration } from "../components/AsciiArt";
import { TerminalPanel } from "../components/TerminalPanel";

const FAQS = [
  {
    q: "Does [NOT_SPAM] guarantee a message is 100% benign?",
    a: "No. Statistical NLP models and deterministic rules estimate risk from historical patterns. Never disclose OTPs, PINs, passwords, or approve unknown UPI collect prompts.",
    open: true,
  },
  {
    q: "Does SpamGuard transmit message content to ChatGPT, Gemini, or cloud APIs?",
    a: "Never. Classification runs locally on CPU via TF-IDF + LogisticRegression (spamguard-sms-v3.0.0). External requests occur only if you explicitly configure PhishTank credentials in .env.",
  },
  {
    q: "Why does SpamGuard surface an [UNCERTAIN] band instead of forcing Spam/Ham?",
    a: "Messages calibrated between 35% and 65% probability (4.94% on validation) are explicitly isolated as [UNCERTAIN] rather than guessed; excluding that band boosts test accuracy on clear calls to 97.96%.",
  },
  {
    q: "Does Link Inspector ever fetch or open suspicious URLs?",
    a: "No. Link Inspector executes strict static parsing (scheme, raw IP, shorteners, punycode, @ userinfo, brand look-alikes) inside Python without issuing any outbound HTTP request to target links.",
  },
  {
    q: "Where is scan history stored and how can records be deleted?",
    a: "Persisted locally in SQLite WAL mode (data/spamguard.db). Records can be searched, exported as formula-safe CSV, selectively removed, or wiped via /history.",
  },
];

export function AboutPage({ onNavigate }) {
  const [model, setModel] = useState(null);

  useEffect(() => {
    let active = true;
    api
      .modelInfo()
      .then((m) => {
        if (active) setModel(m);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const tm = model?.test_evaluation_hybrid || model?.test_evaluation_ml_only || {};

  const handleNav = (e, to) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(to);
  };

  return (
    <div className="space-y-10 sm:space-y-12">
      <header className="space-y-2 border-b border-line pb-8">
        <div className="text-xs text-phosphor">08 // /etc/about.txt</div>
        <h1 className="text-lg font-semibold text-text">System &amp; Author Manifest</h1>
        <p className="max-w-2xl text-xs leading-relaxed text-text-dim">
          Architecture overview, local-first privacy guarantees, and maintainer contact records.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Shaded Padlock Craft Illustration */}
        <TerminalPanel className="lg:col-span-5" pathLabel="/etc/security/vault.ascii">
          <div className="flex h-full items-center justify-center py-4">
            <AsciiVaultIllustration />
          </div>
        </TerminalPanel>

        {/* Maintainer Profile & Links */}
        <TerminalPanel className="lg:col-span-7" pathLabel="/etc/maintainer.profile">
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
              <div>
                <div className="text-sm font-semibold text-text">Aiyan Iqbal</div>
                <div className="mt-0.5 text-text-dim">Creator &amp; Maintainer · SpamGuard v3</div>
              </div>
              <span className="text-phosphor">[MAINTAINER]</span>
            </div>

            <p className="leading-relaxed text-text">
              Designed and engineered SpamGuard around calibrated Word+Char TF-IDF statistical NLP, explainable heuristic risk rules, persistent SQLite audit logs, and this Liminal Terminal diagnostic interface.
            </p>

            <div className="space-y-2 border border-line bg-void p-3.5">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-text-dim">email:</span>
                <a href="mailto:aiyaniqbal77@gmail.com">aiyaniqbal77@gmail.com</a>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-text-dim">github_profile:</span>
                <a
                  href="https://github.com/aiyaniqbal"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  github.com/aiyaniqbal
                </a>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-text-dim">repository:</span>
                <a
                  href="https://github.com/aiyaniqbal/Spam-Guard"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  github.com/aiyaniqbal/Spam-Guard
                </a>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-text-dim">linkedin:</span>
                <a
                  href="https://www.linkedin.com/in/aiyan-iqbal-486892343/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  linkedin.com/in/aiyan-iqbal-486892343
                </a>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <a
                href="/how-it-works"
                onClick={(e) => handleNav(e, "/how-it-works")}
                className="rounded-sm border border-line bg-void px-3.5 py-2 text-phosphor hover:border-phosphor hover:no-underline"
              >
                view_pipeline_trace()
              </a>
              <a
                href="/model-data"
                onClick={(e) => handleNav(e, "/model-data")}
                className="rounded-sm border border-line bg-void px-3.5 py-2 text-text hover:border-phosphor hover:no-underline"
              >
                view_model_manifest()
              </a>
            </div>
          </div>
        </TerminalPanel>
      </div>

      {/* System Runtime Stack */}
      <TerminalPanel pathLabel="/etc/runtime/stack.list">
        <div className="grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="border border-line bg-void p-3.5">
            <div className="text-text-dim">backend_api</div>
            <div className="mt-1 text-text">FastAPI + Uvicorn + Pydantic v2</div>
          </div>
          <div className="border border-line bg-void p-3.5">
            <div className="text-text-dim">nlp_classifier</div>
            <div className="mt-1 text-text">
              {model?.model_version || "spamguard-sms-v3.0.0"} · TF-IDF + LogReg
            </div>
          </div>
          <div className="border border-line bg-void p-3.5">
            <div className="text-text-dim">audit_store</div>
            <div className="mt-1 text-text">SQLite (WAL) + SQLAlchemy ORM</div>
          </div>
          <div className="border border-line bg-void p-3.5">
            <div className="text-text-dim">frontend_ui</div>
            <div className="mt-1 text-text">
              React + Tailwind ({typeof tm.accuracy === "number" ? `${(tm.accuracy * 100).toFixed(2)}% acc` : "Liminal Terminal"})
            </div>
          </div>
        </div>
      </TerminalPanel>

      {/* FAQ Log Entries */}
      <TerminalPanel pathLabel="/usr/share/doc/spamguard/FAQ">
        <div className="divide-y divide-line text-xs">
          {FAQS.map((item) => (
            <details key={item.q} open={item.open} className="group py-3.5 first:pt-1 last:pb-1">
              <summary className="cursor-pointer font-medium text-text hover:text-phosphor focus-visible:outline-2 focus-visible:outline-phosphor">
                <span className="text-phosphor">? </span>
                {item.q}
              </summary>
              <p className="mt-2.5 pl-4 leading-relaxed text-text-dim">{item.a}</p>
            </details>
          ))}
        </div>
      </TerminalPanel>
    </div>
  );
}
