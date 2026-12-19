import Papa from 'papaparse';
import { runChecks, runModels, verdict, toMarkdown } from './audit.js';
import { sampleCsv } from './sample.js';
const $ = id => document.getElementById(id); let data = null, fileName = '', lastMd = '', lastSummary = '';
function load(text, name) {
  const p = Papa.parse(text.trim(), { header: true, skipEmptyLines: true });
  if (!p.data.length) return alert('No rows found in that CSV.');
  data = { rows: p.data, cols: p.meta.fields }; fileName = name;
  for (const id of ['target', 'group', 'time']) { const s = $(id); s.innerHTML = (id === 'target' ? '' : '<option value="-">(none)</option>') + data.cols.map(c => `<option>${c.replace(/</g, '&lt;')}</option>`).join(''); }
  const guess = data.cols.find(c => /^(target|label|class|y|outcome|churn|default|fraud|diagnosis)$/i.test(c)); if (guess) $('target').value = guess;
  $('cols').hidden = false; $('out').hidden = true;
}
$('file').onchange = e => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => load(r.result, f.name); r.readAsText(f); };
$('sample').onclick = () => { load(sampleCsv(), 'sample_churn.csv'); $('target').value = 'churned'; $('group').value = 'customer_id'; $('time').value = 'month'; };
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
$('run').onclick = () => {
  const opts = { target: $('target').value, group: $('group').value, time: $('time').value };
  const base = runChecks(data.rows, data.cols, opts); if (base.error) return alert(base.error);
  const models = runModels(data.rows, data.cols, opts, base); const v = verdict(base.findings, models.results);
  $('out').hidden = false; const colour = v.crit ? '#d62839' : v.warn ? '#f0a202' : '#2a9d5c';
  $('verdict').innerHTML = `<div class="big" style="color:${colour}">${v.level}</div><p>${v.crit} critical, ${v.warn} warnings. ${v.drop !== null && v.drop > 0.02 ? `Balanced accuracy drops by ${(v.drop * 100).toFixed(1)} points from the first to the last evaluation below.` : ''}</p>`;
  const order = { critical: 0, warning: 1, ok: 2 };
  $('findings').innerHTML = base.findings.slice().sort((a, b) => order[a.severity] - order[b.severity]).map(f => `<div class="f ${f.severity}"><span class="tag">${f.severity}</span> <b>${esc(f.title)}</b><div>${esc(f.detail)}</div></div>`).join('');
  $('results').innerHTML = `<table><tr><th>Evaluation</th><th>Accuracy</th><th>Balanced acc.</th><th>F1</th><th>Test rows</th></tr>${models.results.map(r => `<tr><td>${esc(r.name)}</td><td>${(r.accuracy * 100).toFixed(1)}%</td><td>${(r.balanced * 100).toFixed(1)}%</td><td>${(r.f1 * 100).toFixed(1)}%</td><td>${r.n}</td></tr>`).join('')}</table><p class="muted">Always predicting the majority class scores ${(models.majorityAccuracy * 100).toFixed(1)}% accuracy. Simple logistic regression with class weights${models.sampled ? `; ${models.sampled} rows sampled for speed` : ''}.</p>`;
  lastMd = toMarkdown(fileName, v, base.findings, models); lastSummary = lastMd; $('llm').textContent = '';
};
$('download').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lastMd], { type: 'text/markdown' })); a.download = 'modelproof-report.md'; a.click(); };
$('explain').onclick = async () => {
  const key = $('key').value.trim(); if (!key) return alert('Paste a free Gemini API key first (aistudio.google.com).');
  $('llm').textContent = 'Thinking...';
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent($('model').value.trim())}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ parts: [{ text: 'You are an ML reviewer. Explain this audit report to a student in simple language and give a prioritised fix list. Do not invent numbers.\n\n' + lastSummary }] }] }) });
    const j = await res.json(); $('llm').textContent = j.candidates?.[0]?.content?.parts?.[0]?.text || JSON.stringify(j.error || j, null, 2);
  } catch (e) { $('llm').textContent = 'Request failed: ' + e.message; }
};
