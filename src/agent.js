import { evaluate, profile } from './audit.js';
export const SYSTEM = `You are ModelProof AI, an expert ML reviewer. You audit machine learning projects for data leakage, bad train/test splits and misleading metrics.
Rules: use the tools to gather evidence before concluding. Never invent numbers, columns or results: quote only what tools return. Test a theory with retrain_without_columns before claiming an effect size.
Write the final answer in markdown with these sections: "## Verdict" (one or two sentences), "## What is wrong" (ranked list, each with evidence), "## Fix plan" (numbered, concrete steps), "## Expected effect" (numbers from your retraining tests). Be concise and plain-spoken for a student audience. State clearly that the checks are heuristics when a finding is uncertain.`;
const fn = (name, description, properties = {}, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
export const TOOLS = [
  fn('get_dataset_profile', 'Row count, target, class balance and per-column type, missing count and unique count.'),
  fn('get_findings', 'All audit findings with severity (critical, warning, ok) and details.'),
  fn('get_model_results', 'Accuracy, balanced accuracy, recall and F1 under each evaluation method (naive random split vs corrected splits).'),
  fn('get_column_detail', 'Detail and target-signal score for one column.', { column: { type: 'string' } }, ['column']),
  fn('retrain_without_columns', 'Retrain the baseline model with the given columns removed and return the metrics, to measure how much a suspect column inflates the score.', { columns: { type: 'array', items: { type: 'string' } }, split: { type: 'string', enum: ['random', 'group', 'time'] }, dedupe: { type: 'boolean' } }, ['columns', 'split']),
];
export function makeTools(ctx) {
  const { rows, base, opts, models, findings } = ctx; const pct = x => +(x * 100).toFixed(1);
  const m = r => (r.error ? r : { accuracy_pct: pct(r.accuracy), balanced_accuracy_pct: pct(r.balanced), recall_pct: pct(r.recall), f1_pct: pct(r.f1), test_rows: r.n, features_used: r.features });
  return {
    get_dataset_profile: () => ({ rows: base.n, target: opts.target, group_column: opts.group, time_column: opts.time, minority_class: base.minority, minority_share_pct: pct(base.share), duplicate_rows: base.dupRows, columns: Object.fromEntries(Object.entries(base.info).map(([c, i]) => [c, { numeric: i.numeric, missing: i.missing, unique: i.unique }])) }),
    get_findings: () => findings.map(f => ({ severity: f.severity, title: f.title, detail: f.detail })),
    get_model_results: () => ({ always_predict_majority_accuracy_pct: pct(models.majorityAccuracy ?? 0), evaluations: models.results.map(r => ({ evaluation: r.name, ...m(r) })) }),
    get_column_detail: ({ column }) => { const s = base.scores.find(x => x.column === column); const i = base.info[column]; return i ? { column, ...i, signal_score: s ? +s.score.toFixed(3) : null, explanation: s?.how || 'Not scored (too many missing values or high-cardinality text).' } : { error: `Unknown column "${column}".` }; },
    retrain_without_columns: ({ columns = [], split = 'random', dedupe = false }) => { const bad = columns.filter(c => !(c in base.info)); if (bad.length) return { error: `Unknown columns: ${bad.join(', ')}` }; return { removed: columns, split, dedupe, ...m(evaluate(rows, base, opts, { split, drop: columns, dedupe })) }; },
  };
}
async function callApi(messages, withTools) {
  const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages, tools: withTools ? TOOLS : undefined }) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`); return j.message;
}
export async function agentLoop(history, impl, onStep) {
  for (let i = 0; i < 7; i++) {
    const msg = await callApi(history, true); history.push(msg);
    if (msg.tool_calls?.length) {
      for (const tc of msg.tool_calls) { let args = {}; try { args = JSON.parse(tc.function.arguments || '{}'); } catch { /* ignore */ } const f = impl[tc.function.name]; const out = f ? f(args) : { error: 'Unknown tool' }; onStep(tc.function.name, args, out); history.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(out).slice(0, 7000) }); }
      continue;
    }
    return msg.content || '';
  }
  return 'The agent stopped after too many tool calls. Try a narrower question.';
}
export async function agentStatus() { try { const r = await fetch('/api/chat'); const j = await r.json(); return j.configured ? 'on' : 'nokey'; } catch { return 'off'; } }
