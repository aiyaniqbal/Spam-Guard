import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { formatUtcTimestamp } from "../lib/format";
import { TerminalPanel } from "../components/TerminalPanel";

function pct(v) {
  return typeof v === "number" ? `${(v * 100).toFixed(2)}%` : "--";
}

function barBlocks(val, width = 20) {
  const ratio = Math.max(0, Math.min(1, Number(val) || 0));
  const filled = Math.round(ratio * width);
  return `${"█".repeat(filled)}${"░".repeat(Math.max(0, width - filled))}`;
}

export function ModelDataPage() {
  const [model, setModel] = useState(null);
  const [datasets, setDatasets] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [m, d] = await Promise.all([api.modelInfo(), api.datasetsInfo()]);
        if (active) {
          setModel(m);
          setDatasets(d);
        }
      } catch (err) {
        if (active) setError(`[err] failed to read model manifest: ${err.message}`);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <TerminalPanel pathLabel="/etc/model/manifest.json">
        <div className="text-xs text-text-dim">[exec] loading training report &amp; dataset audit manifest...</div>
      </TerminalPanel>
    );
  }

  if (error || !model) {
    return (
      <TerminalPanel pathLabel="/etc/model/manifest.json">
        <div className="text-xs text-danger">{error || "[err] model metadata unavailable"}</div>
      </TerminalPanel>
    );
  }

  const thr = model.uncertainty_thresholds || {};
  const lo = Math.round((thr.low_threshold ?? 0.35) * 100);
  const hi = Math.round((thr.high_threshold ?? 0.65) * 100);
  const split = model.training_split || {};
  const tm = model.test_evaluation_hybrid || model.test_evaluation_ml_only || {};
  const decidedAcc = model.test_decided_excluding_uncertain?.accuracy;
  const cm = tm.confusion_matrix || {};
  const comp = model.model_comparison_validation || {};
  const perSrc = model.test_per_source_ml_only || {};
  const dsList = datasets?.manifest?.datasets || [];
  const maxDsRows = Math.max(...dsList.map((d) => Number(d.usable_rows || 0)), 1);

  return (
    <div className="space-y-10 sm:space-y-12">
      <header className="space-y-2 border-b border-line pb-8">
        <div className="text-xs text-phosphor">06 // /etc/model/manifest.json</div>
        <h1 className="text-lg font-semibold text-text">Model &amp; Dataset Provenance</h1>
        <p className="max-w-2xl text-xs leading-relaxed text-text-dim">
          Trained statistical NLP pipeline ({model.model_version}) audited from saved evaluation artifacts — zero synthetic leakage, zero external LLM calls.
        </p>
      </header>

      {/* Active Architecture Summary */}
      <div className="grid grid-cols-1 border-l border-t border-line sm:grid-cols-2 lg:grid-cols-3">
        <div className="border-b border-r border-line bg-panel p-3.5 text-xs">
          <div className="text-text-dim">algorithm</div>
          <div className="mt-1 font-semibold text-phosphor">{model.algorithm || "LogisticRegression"}</div>
          <div className="mt-0.5 text-[11px] text-text-dim">{model.selected_experiment}</div>
        </div>
        <div className="border-b border-r border-line bg-panel p-3.5 text-xs">
          <div className="text-text-dim">vectorization</div>
          <div className="mt-1 font-semibold text-text">Word + Char TF-IDF</div>
          <div className="mt-0.5 text-[11px] text-text-dim">1-2 word (25k) + 3-5 char_wb (30k)</div>
        </div>
        <div className="border-b border-r border-line bg-panel p-3.5 text-xs">
          <div className="text-text-dim">corpus_splits (sms)</div>
          <div className="mt-1 font-semibold text-phosphor tabular-nums">
            train={split.selected_model_train_rows ?? "--"}
          </div>
          <div className="mt-0.5 text-[11px] text-text-dim tabular-nums">
            val={split.val_rows ?? 0} · test={split.test_rows ?? 0}
          </div>
        </div>
        <div className="border-b border-r border-line bg-panel p-3.5 text-xs">
          <div className="text-text-dim">calibration_and_rules</div>
          <div className="mt-1 font-semibold text-text">{model.calibration || "Native logistic"}</div>
          <div className="mt-0.5 text-[11px] text-text-dim">
            hybrid_rule_weight={model.hybrid_rule_weight ?? 0}
          </div>
        </div>
        <div className="border-b border-r border-line bg-panel p-3.5 text-xs">
          <div className="text-text-dim">decision_thresholds</div>
          <div className="mt-1 font-semibold text-text">
            {lo}% - {hi}% uncertain
          </div>
          <div className="mt-0.5 text-[11px] text-text-dim">
            decided_coverage={pct(thr.decided_coverage)}
          </div>
        </div>
        <div className="border-b border-r border-line bg-panel p-3.5 text-xs">
          <div className="text-text-dim">last_trained_utc</div>
          <div className="mt-1 font-semibold text-text tabular-nums">
            {formatUtcTimestamp(model.last_trained_utc)}
          </div>
          <div className="mt-0.5 text-[11px] text-text-dim">scikit-learn local joblib</div>
        </div>
      </div>

      {/* Verdict Probability Bands */}
      <TerminalPanel pathLabel="/etc/model/thresholds.conf">
        <div className="space-y-2.5 text-xs">
          <div className="flex h-3 w-full overflow-hidden rounded-xs border border-line bg-void">
            <div className="h-full bg-safe" style={{ width: `${lo}%` }} title={`0-${lo}% NOT_SPAM`} />
            <div className="h-full bg-warn" style={{ width: `${hi - lo}%` }} title={`${lo}-${hi}% UNCERTAIN`} />
            <div className="h-full bg-danger" style={{ width: `${100 - hi}%` }} title={`${hi}-100% SPAM`} />
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <span>
              <span className="font-semibold text-safe">[NOT_SPAM]</span> 0-{lo}%
            </span>
            <span>
              <span className="font-semibold text-warn">[UNCERTAIN]</span> {lo}-{hi}% ({pct(thr.uncertain_rate)} val rate)
            </span>
            <span>
              <span className="font-semibold text-danger">[SPAM]</span> {hi}-100%
            </span>
          </div>
          <div className="text-text-dim">
            Excluding the {lo}-{hi}% manual-review zone raises untouched test accuracy to{" "}
            <span className="text-phosphor font-medium">{pct(decidedAcc)}</span> across{" "}
            <span className="text-text">{pct(thr.decided_coverage)}</span> decided coverage.
          </div>
        </div>
      </TerminalPanel>

      {/* Untouched Test Metrics & Confusion Matrix */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TerminalPanel pathLabel="/var/eval/untouched_test_metrics.log">
          <div className="space-y-2 text-xs">
            {[
              { label: "overall_accuracy", val: tm.accuracy },
              { label: "decided_only_accuracy", val: decidedAcc },
              { label: "spam_recall", val: tm.spam_recall },
              { label: "spam_precision", val: tm.spam_precision },
              { label: "macro_f1", val: tm.f1_macro },
              { label: "roc_auc", val: tm.roc_auc },
              { label: "pr_auc", val: tm.pr_auc },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-2">
                <span className="w-40 text-text-dim">{row.label}</span>
                <span className="text-phosphor">{barBlocks(row.val, 18)}</span>
                <span className="w-16 text-right font-medium text-text tabular-nums">
                  {pct(row.val)}
                </span>
              </div>
            ))}
            <div className="border-t border-line pt-2 text-text-dim">
              brier_score={tm.brier_score ?? "--"} · spam_f1={pct(tm.spam_f1)}
            </div>
          </div>
        </TerminalPanel>

        <TerminalPanel pathLabel="/var/eval/confusion_matrix.txt">
          <div className="grid grid-cols-3 border-l border-t border-line text-xs">
            <div className="border-b border-r border-line bg-void px-3 py-2 text-text-dim">matrix</div>
            <div className="border-b border-r border-line bg-void px-3 py-2 text-text-dim">pred:ham</div>
            <div className="border-b border-r border-line bg-void px-3 py-2 text-text-dim">pred:spam</div>

            <div className="border-b border-r border-line bg-void px-3 py-2.5 text-text-dim">actual:ham</div>
            <div className="border-b border-r border-line bg-panel px-3 py-2.5">
              <div className="text-sm font-semibold text-phosphor tabular-nums">{cm.tn ?? 0}</div>
              <div className="text-[11px] text-text-dim">TN correct</div>
            </div>
            <div className="border-b border-r border-line bg-panel px-3 py-2.5">
              <div className="text-sm font-semibold text-text tabular-nums">{cm.fp ?? 0}</div>
              <div className="text-[11px] text-text-dim">FP false alarm</div>
            </div>

            <div className="border-b border-r border-line bg-void px-3 py-2.5 text-text-dim">actual:spam</div>
            <div className="border-b border-r border-line bg-panel px-3 py-2.5">
              <div className="text-sm font-semibold text-text tabular-nums">{cm.fn ?? 0}</div>
              <div className="text-[11px] text-text-dim">FN missed</div>
            </div>
            <div className="border-b border-r border-line bg-panel px-3 py-2.5">
              <div className="text-sm font-semibold text-phosphor tabular-nums">{cm.tp ?? 0}</div>
              <div className="text-[11px] text-text-dim">TP caught</div>
            </div>
          </div>
          <div className="mt-3 text-xs text-text-dim">
            Evaluated on {split.test_rows ?? 2055} unseen real SMS rows with zero template/synthetic leakage.
          </div>
        </TerminalPanel>
      </div>

      {/* Per-source & Experiment comparison logs */}
      <TerminalPanel pathLabel="/var/eval/experiments_and_sources.log" bodyClassName="p-0">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-void text-text-dim">
                <th className="px-3 py-2 font-medium">experiment</th>
                <th className="px-3 py-2 font-medium">train_rows</th>
                <th className="px-3 py-2 font-medium">val_acc</th>
                <th className="px-3 py-2 font-medium">macro_f1</th>
                <th className="px-3 py-2 font-medium">spam_recall</th>
                <th className="px-3 py-2 font-medium">roc_auc</th>
                <th className="px-3 py-2 font-medium">brier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {Object.entries(comp).map(([ename, entry]) => {
                const vm = entry.val_metrics || {};
                const selected = ename === model.selected_experiment;
                return (
                  <tr key={ename} className={selected ? "bg-void font-medium text-phosphor" : "text-text"}>
                    <td className="px-3 py-2">
                      {ename} {selected ? " [ACTIVE]" : ""}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{entry.train_rows}</td>
                    <td className="px-3 py-2 tabular-nums">{pct(vm.accuracy)}</td>
                    <td className="px-3 py-2 tabular-nums">{pct(vm.f1_macro)}</td>
                    <td className="px-3 py-2 tabular-nums">{pct(vm.spam_recall)}</td>
                    <td className="px-3 py-2 tabular-nums">{vm.roc_auc ?? "--"}</td>
                    <td className="px-3 py-2 tabular-nums">{vm.brier_score ?? "--"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="border-t border-line px-3 py-2 text-xs text-text-dim">
          per_source test breakdown (untouched real holdout):
        </div>
        <div className="overflow-x-auto border-t border-line">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-void text-text-dim">
                <th className="px-3 py-2 font-medium">source</th>
                <th className="px-3 py-2 font-medium">rows</th>
                <th className="px-3 py-2 font-medium">accuracy</th>
                <th className="px-3 py-2 font-medium">macro_f1</th>
                <th className="px-3 py-2 font-medium">spam_recall</th>
                <th className="px-3 py-2 font-medium">roc_auc</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {Object.entries(perSrc).map(([src, m]) => (
                <tr key={src}>
                  <td className="px-3 py-2 text-text">{src}</td>
                  <td className="px-3 py-2 tabular-nums text-text-dim">{m.n}</td>
                  <td className="px-3 py-2 tabular-nums text-text">{pct(m.accuracy)}</td>
                  <td className="px-3 py-2 tabular-nums text-text">{pct(m.f1_macro)}</td>
                  <td className="px-3 py-2 tabular-nums text-phosphor">{pct(m.spam_recall)}</td>
                  <td className="px-3 py-2 tabular-nums text-text-dim">{m.roc_auc ?? "--"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </TerminalPanel>

      {/* Dataset Manifest */}
      <TerminalPanel pathLabel="/etc/datasets/manifest.json">
        <div className="space-y-3 text-xs">
          {dsList.map((ds) => {
            const ham = Number(ds.ham_count || 0);
            const spam = Number(ds.spam_count || 0);
            const usable = Number(ds.usable_rows || 0);
            const scaleRatio = usable / maxDsRows;
            return (
              <div key={ds.name} className="border border-line bg-void p-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-phosphor">{ds.name}</span>
                  <span className="text-text-dim">
                    channel={ds.channel || "sms"} · usable={usable.toLocaleString()} · license={ds.license}
                  </span>
                </div>
                <div className="text-text-dim">{ds.role}</div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-phosphor">{barBlocks(scaleRatio, 24)}</span>
                  <span className="tabular-nums text-text-dim">
                    ham={ham.toLocaleString()} · spam={spam.toLocaleString()} · raw={Number(ds.raw_rows || 0).toLocaleString()}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </TerminalPanel>

      {/* Known Limitations */}
      {(model.known_limitations || []).length > 0 ? (
        <TerminalPanel pathLabel="/etc/model/known_limitations.txt">
          <ul className="m-0 list-none space-y-1.5 p-0 text-xs text-text-dim">
            {model.known_limitations.map((lim, i) => (
              <li key={i}>
                <span className="text-phosphor">[{String(i + 1).padStart(2, "0")}]</span> {lim}
              </li>
            ))}
          </ul>
        </TerminalPanel>
      ) : null}
    </div>
  );
}
