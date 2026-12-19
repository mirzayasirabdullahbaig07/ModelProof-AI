import { runChecks, runModels, evaluate, cleanDataset } from '../src/audit.js';
import { SAMPLES } from '../src/sample.js';
import { makeTools } from '../src/agent.js';
import handler from '../api/chat.js';
import Papa from 'papaparse';
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const expect = { hospital: ['discharge_followup_billed', 'Group overlap'], loans: ['account_status', 'class imbalance'], churn: ['cancellation_survey_done', 'Group overlap'], fraud: ['chargeback_filed', 'class imbalance'], maintenance: ['maintenance_ticket_opened', 'Group overlap'], dropout: ['withdrawal_form_submitted', 'Group overlap'], clean: [] };
for (const [k, s] of Object.entries(SAMPLES)) {
  const p = Papa.parse(s.csv(), { header: true, skipEmptyLines: true }); const o = { target: s.target, group: s.group, time: s.time };
  const b = runChecks(p.data, p.meta.fields, o); const m = runModels(p.data, o, b); const t = b.findings.filter(f => f.severity === 'critical').map(f => f.title).join(' | ');
  if (k === 'clean') { ok(b.findings.every(f => f.severity === 'ok'), 'clean control: no critical findings or warnings'); ok(m.results.every(r => r.balanced > 0.6), 'clean control: model is genuinely predictive in every split'); continue; }
  expect[k].forEach(e => ok(t.toLowerCase().includes(e.toLowerCase()), `${k}: critical finding mentions ${e}`));
  ok(m.results[0].balanced - m.results[m.results.length - 1].balanced > 0.15, `${k}: honest evaluation lowers score by >15 points`);
  const tools = makeTools({ rows: p.data, base: b, opts: o, models: m, findings: b.findings });
  const leak = b.leaky[0]?.c; const r = tools.retrain_without_columns({ columns: [leak], split: 'random' }); ok(r.balanced_accuracy_pct < m.results[0].balanced * 100 - 15, `${k}: agent tool retrain drops score when ${leak} removed`);
  ok(tools.retrain_without_columns({ columns: ['nope'], split: 'random' }).error, `${k}: tool rejects unknown column`);
  const c = cleanDataset(p.data, p.meta.fields, b, o); ok(!c.cols.includes(leak) && c.rows.length <= p.data.length, `${k}: cleaned dataset drops leak column`);
}
const rr = []; for (let i = 0; i < 600; i++) rr.push({ a: Math.random(), b: Math.random(), c: ['x', 'y', 'z'][i % 3], y: Math.random() > 0.5 ? 1 : 0 });
ok(!runChecks(rr, ['a', 'b', 'c', 'y'], { target: 'y' }).findings.some(f => f.severity === 'critical'), 'noise control: no critical false alarm');
// API handler
const mkRes = () => { const r = { headers: {}, setHeader(k, v) { r.headers[k] = v; }, end(b) { r.body = JSON.parse(b); } }; return r; };
delete process.env.GROQ_API_KEY; let res = mkRes(); await handler({ method: 'POST', headers: {}, body: { messages: [{ role: 'user', content: 'hi' }] } }, res); ok(res.statusCode === 503, 'api: 503 without key');
process.env.GROQ_API_KEY = 'gsk_SECRET_TEST'; let sent; globalThis.fetch = async (u, o) => { sent = { u, o }; return { ok: true, status: 200, json: async () => ({ choices: [{ message: { role: 'assistant', content: 'ok', junk: 1 } }], usage: {} }) }; };
res = mkRes(); await handler({ method: 'POST', headers: {}, body: { messages: [{ role: 'user', content: 'hi' }], model: 'evil', tools: [] } }, res);
ok(res.statusCode === 200 && res.body.message.content === 'ok', 'api: proxies and returns message'); ok(JSON.parse(sent.o.body).model !== 'evil', 'api: client cannot choose model'); ok(sent.u.startsWith('https://api.groq.com/'), 'api: fixed endpoint'); ok(!JSON.stringify(res.body).includes('SECRET_TEST'), 'api: key never in response');
const tried = []; globalThis.fetch = async (u, o) => { const m = JSON.parse(o.body).model; tried.push(m); return m === 'openai/gpt-oss-20b' ? { ok: true, status: 200, json: async () => ({ choices: [{ message: { role: 'assistant', content: 'fallback ok' } }] }) } : { ok: false, status: 404, json: async () => ({ error: { message: `The model \`${m}\` does not exist or you do not have access to it.` } }) }; };
res = mkRes(); await handler({ method: 'POST', headers: {}, body: { messages: [{ role: 'user', content: 'hi' }] } }, res); ok(res.statusCode === 200 && res.body.message.content === 'fallback ok' && tried.length === 2, 'api: falls back to an accessible model');
res = mkRes(); await handler({ method: 'POST', headers: {}, body: { messages: [{ role: 'hacker', content: 'x' }] } }, res); ok(res.statusCode === 400, 'api: rejects bad role');
res = mkRes(); await handler({ method: 'GET', headers: {} }, res); ok(res.body.configured === true && !JSON.stringify(res.body).includes('gsk_'), 'api: GET reports configured without leaking key');
console.log(fail ? `\n${fail} FAILED` : '\nALL TESTS PASSED'); process.exit(fail ? 1 : 0);
