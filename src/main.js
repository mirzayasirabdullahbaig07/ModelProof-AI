import Papa from 'papaparse';
import Chart from 'chart.js/auto';
import { runChecks, runModels, verdict, toMarkdown, cleanDataset } from './audit.js';
import { SAMPLES } from './sample.js';
import { SYSTEM, makeTools, agentLoop, agentStatus } from './agent.js';
const $ = id => document.getElementById(id); const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
Chart.defaults.color = '#9aa6c7'; Chart.defaults.borderColor = 'rgba(255,255,255,.08)'; Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
let S = { data: null, name: '', opts: null, base: null, models: null, v: null, findings: [], charts: [], history: null, agentText: '' };

// ---------- router ----------
const pages = ['home', 'audit', 'how', 'team'];
function route() { const p = (location.hash.replace(/^#\/?/, '').split('?')[0] || 'home'); const page = pages.includes(p) ? p : 'home'; pages.forEach(x => { $('page-' + x).classList.toggle('on', x === page); document.querySelector(`[data-nav=${x}]`)?.classList.toggle('on', x === page); }); window.scrollTo(0, 0); }
window.addEventListener('hashchange', route); route();

// ---------- static content ----------
const sampleCard = (k, s) => `<div class="card sample"><i>${s.icon}</i><b>${s.label}</b><em class="exp ${k === 'clean' ? 'pass' : ''}">${s.expect}</em><span>${s.blurb}</span><div class="srow"><button class="btn sm" data-sample="${k}">Run audit</button><button class="btn sm ghost" data-dl="${k}">Download CSV</button></div></div>`;
const sampleRow = (k, s) => `<div class="srowitem"><i>${s.icon}</i><div><b>${s.label}</b> <em class="exp ${k === 'clean' ? 'pass' : ''}">${s.expect}</em><small>${s.blurb}</small></div><div class="srow"><button class="btn sm" data-sample="${k}">Run</button><button class="btn sm ghost" data-dl="${k}">CSV</button></div></div>`;
$('homeSamples').innerHTML = Object.entries(SAMPLES).slice(0, 3).map(([k, s]) => sampleCard(k, s)).join('');
$('sampleBtns').innerHTML = Object.entries(SAMPLES).map(([k, s]) => sampleRow(k, s)).join('');
document.addEventListener('click', e => { const b = e.target.closest('[data-sample]'); if (b) return startSample(b.dataset.sample); const d = e.target.closest('[data-dl]'); if (d) { const k = d.dataset.dl; save(SAMPLES[k].csv(), `sample_${k}.csv`, 'text/csv'); } });
const TEAM = [['Mirza Yasir Abdullah Baig', 'Team Leader', 1], ['Maham Fatima', 'AI Engineer'], ['Sana Batool', 'NLP Engineer'], ['Nishat Noor', 'Data Scientist'], ['Wajeeha Nisar', 'Web Developer'], ['Muhammad Zubair', 'Backend Engineer']];
$('teamGrid').innerHTML = TEAM.map(([n, r, l], i) => `<div class="card person"><div class="av" style="background:linear-gradient(135deg,hsl(${230 + i * 22} 80% 62%),hsl(${190 + i * 22} 80% 50%))">${n.split(' ').filter((_, j, a) => j === 0 || j === a.length - 1).map(w => w[0]).join('')}</div><h3>${esc(n)}</h3><div class="role">${r}</div>${l ? '<span class="lead-badge">LEADER</span>' : ''}</div>`).join('');

// ---------- load data ----------
function loadCsv(text, name, preset) {
  const p = Papa.parse(text.trim(), { header: true, skipEmptyLines: true });
  if (!p.data.length || p.meta.fields.length < 2) return alert('Could not read that CSV. It needs a header row and at least two columns.');
  S.data = { rows: p.data, cols: p.meta.fields }; S.name = name; $('dsName').textContent = `${name} | ${p.data.length.toLocaleString()} rows, ${p.meta.fields.length} columns`;
  const opt = (c) => `<option>${esc(c)}</option>`; const none = '<option value="-">(none)</option>';
  $('target').innerHTML = S.data.cols.map(opt).join(''); $('group').innerHTML = none + S.data.cols.map(opt).join(''); $('time').innerHTML = none + S.data.cols.map(opt).join('');
  const guess = S.data.cols.find(c => /^(target|label|class|y|outcome|churn|churned|default|defaulted|fraud|diagnosis)$/i.test(c)); if (guess) $('target').value = guess;
  if (preset) { $('target').value = preset.target; $('group').value = preset.group; $('time').value = preset.time; }
  const cols = S.data.cols.slice(0, 8); $('preview').innerHTML = `<table><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr>${S.data.rows.slice(0, 5).map(r => `<tr>${cols.map(c => `<td>${esc(r[c] ?? '')}</td>`).join('')}</tr>`).join('')}</table>`;
  $('cfgCard').hidden = false; $('out').hidden = true; $('cfgCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function startSample(k) { const s = SAMPLES[k]; location.hash = '#/audit'; loadCsv(s.csv(), `sample_${k}.csv`, s); setTimeout(() => $('run').click(), 250); }
$('file').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(t => loadCsv(t, f.name)); };
const drop = $('drop'); ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); })); ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) f.text().then(t => loadCsv(t, f.name)); });

// ---------- run audit ----------
$('run').onclick = () => {
  $('run').disabled = true; $('runmsg').textContent = 'Auditing...';
  setTimeout(() => { try { runAudit(); $('runmsg').textContent = ''; } catch (e) { console.error(e); $('runmsg').textContent = 'Something went wrong: ' + e.message; } $('run').disabled = false; }, 40);
};
function runAudit() {
  const opts = { target: $('target').value, group: $('group').value, time: $('time').value }; S.opts = opts;
  const base = runChecks(S.data.rows, S.data.cols, opts); if (base.error) { $('runmsg').textContent = ''; return alert(base.error); }
  const models = runModels(S.data.rows, opts, base); const v = verdict(base.findings, models.results);
  Object.assign(S, { base, models, v, findings: base.findings, history: null, agentText: '' });
  $('out').hidden = false; $('trace').innerHTML = ''; $('agentOut').innerHTML = ''; $('chatForm').hidden = true;
  const col = v.crit ? 'var(--bad)' : v.warn ? 'var(--warn)' : 'var(--ok)';
  const ring = $('ring'); ring.style.setProperty('--c', col); let t = 0; const id = setInterval(() => { t = Math.min(v.trust, t + 3); ring.style.setProperty('--v', t); $('ringnum').textContent = t; if (t >= v.trust) clearInterval(id); }, 12);
  $('vlevel').textContent = v.level; $('vlevel').style.color = col;
  const first = models.results[0], last = models.results[models.results.length - 1];
  $('vsum').textContent = v.drop !== null && v.drop > 0.02 ? `Balanced accuracy falls from ${(first.balanced * 100).toFixed(1)}% to ${(last.balanced * 100).toFixed(1)}% once the evaluation is done honestly.` : `${v.crit} critical issues and ${v.warn} warnings found.`;
  $('vchips').innerHTML = [`${base.n.toLocaleString()} rows`, `${base.feats.length} features`, `${v.crit} critical`, `${v.warn} warnings`].map(c => `<span class="chip">${c}</span>`).join('');
  renderFindings('all'); renderTable(); renderCharts(); $('out').scrollIntoView({ behavior: 'smooth' });
}
function renderFindings(f) { const order = { critical: 0, warning: 1, ok: 2 }; $('findings').innerHTML = S.findings.filter(x => f === 'all' || x.severity === f).sort((a, b) => order[a.severity] - order[b.severity]).map(x => `<div class="f ${x.severity}"><span class="tag">${x.severity}</span><b>${esc(x.title)}</b><div>${esc(x.detail)}</div></div>`).join('') || '<p class="muted">Nothing in this category.</p>'; document.querySelectorAll('#filters button').forEach(b => b.classList.toggle('on', b.dataset.f === f)); }
$('filters').onclick = e => { if (e.target.dataset.f) renderFindings(e.target.dataset.f); };
function renderTable() { const r = S.models.results; $('results').innerHTML = `<table><tr><th>Evaluation</th><th>Accuracy</th><th>Balanced acc.</th><th>Recall</th><th>F1</th><th>Test rows</th></tr>${r.map(x => `<tr><td>${esc(x.name)}</td><td>${(x.accuracy * 100).toFixed(1)}%</td><td>${(x.balanced * 100).toFixed(1)}%</td><td>${(x.recall * 100).toFixed(1)}%</td><td>${(x.f1 * 100).toFixed(1)}%</td><td>${x.n}</td></tr>`).join('')}</table>`; $('resNote').textContent = `Always predicting the majority class scores ${((S.models.majorityAccuracy ?? 0) * 100).toFixed(1)}% accuracy on the random test split. Baseline: class-weighted logistic regression${S.base.n > 6000 ? ' on a 6,000-row sample' : ''}.`; }
function renderCharts() {
  S.charts.forEach(c => c.destroy()); S.charts = []; const b = S.base, r = S.models.results; const mk = (id, cfg) => S.charts.push(new Chart($(id), cfg)); const base = { maintainAspectRatio: false, responsive: true };
  mk('cEval', { type: 'bar', data: { labels: r.map(x => x.short), datasets: [{ label: 'Accuracy', data: r.map(x => +(x.accuracy * 100).toFixed(1)), backgroundColor: '#6d7cff', borderRadius: 6 }, { label: 'Balanced accuracy', data: r.map(x => +(x.balanced * 100).toFixed(1)), backgroundColor: '#22d3ee', borderRadius: 6 }] }, options: { ...base, scales: { y: { min: 0, max: 100, ticks: { callback: v => v + '%' } } } } });
  const top = b.scores.slice(0, 8); mk('cSignal', { type: 'bar', data: { labels: top.map(x => x.column), datasets: [{ label: 'Signal', data: top.map(x => +x.score.toFixed(3)), backgroundColor: top.map(x => (x.score >= 0.9 ? '#ff5d73' : x.score >= 0.7 ? '#fbbf24' : '#6d7cff')), borderRadius: 6 }] }, options: { ...base, indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { min: 0, max: 1 } } } });
  const cls = Object.entries(b.counts); $('classNote').textContent = `Minority class "${b.minority}" is ${(b.share * 100).toFixed(1)}% of rows.`;
  mk('cClass', { type: 'doughnut', data: { labels: cls.map(c => c[0]), datasets: [{ data: cls.map(c => c[1]), backgroundColor: ['#6d7cff', '#ff5d73', '#22d3ee'], borderWidth: 0 }] }, options: { ...base, cutout: '62%' } });
  const ms = b.missingness.slice(0, 8); $('missNote').textContent = ms.length ? 'Share of empty cells per column.' : 'No missing values found.';
  mk('cMiss', { type: 'bar', data: { labels: ms.length ? ms.map(x => x.column) : ['(none)'], datasets: [{ label: '% missing', data: ms.length ? ms.map(x => +x.pct.toFixed(1)) : [0], backgroundColor: '#fbbf24', borderRadius: 6 }] }, options: { ...base, plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 100, ticks: { callback: v => v + '%' } } } } });
}

// ---------- downloads ----------
const save = (text, name, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
$('dlReport').onclick = () => save(toMarkdown(S.name, S.v, S.findings, S.models, S.agentText), 'modelproof-report.md', 'text/markdown');
$('dlClean').onclick = () => { const c = cleanDataset(S.data.rows, S.data.cols, S.base, S.opts); save(Papa.unparse({ fields: c.cols, data: c.rows.map(r => c.cols.map(k => r[k])) }), 'cleaned_' + S.name, 'text/csv'); alert(`Cleaned file saved. Removed columns: ${c.removedCols.join(', ') || 'none'}. Removed duplicate rows: ${c.removedRows}.`); };

// ---------- AI agent ----------
const badge = $('agentBadge');
agentStatus().then(s => { badge.textContent = s === 'on' ? 'AI agent online' : s === 'nokey' ? 'AI agent: add GROQ_API_KEY' : 'AI agent unavailable offline'; badge.className = 'agentbadge ' + (s === 'on' ? 'on' : 'off'); });
function md(t) {
  const lines = esc(t).split('\n'); let h = '', list = null; const close = () => { if (list) { h += `</${list}>`; list = null; } };
  const inl = s => s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
  for (const l of lines) { let m; if ((m = l.match(/^#{1,3}\s+(.*)/))) { close(); h += `<h3>${inl(m[1])}</h3>`; } else if ((m = l.match(/^\s*[-*]\s+(.*)/))) { if (list !== 'ul') { close(); h += '<ul>'; list = 'ul'; } h += `<li>${inl(m[1])}</li>`; } else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); h += '<ol>'; list = 'ol'; } h += `<li>${inl(m[1])}</li>`; } else if (l.trim()) { close(); h += `<p>${inl(l)}</p>`; } else close(); }
  close(); return h;
}
const brief = o => { const s = JSON.stringify(o); return s.length > 160 ? s.slice(0, 160) + '...' : s; };
async function run(history, label) {
  const impl = makeTools({ rows: S.data.rows, base: S.base, opts: S.opts, models: S.models, findings: S.findings });
  const tr = $('trace'); const live = document.createElement('div'); live.className = 'tr'; live.innerHTML = `<span class="spin"></span>${label}`; tr.appendChild(live);
  try {
    const text = await agentLoop(history, impl, (name, args, out) => { const d = document.createElement('div'); d.className = 'tr'; d.innerHTML = `<div>🔧 <code>${name}</code>(${esc(brief(args))})<small>${esc(brief(out))}</small></div>`; tr.insertBefore(d, live); });
    live.remove(); return text;
  } catch (e) { live.remove(); const d = document.createElement('div'); d.className = 'tr'; d.innerHTML = `⚠️ ${esc(e.message)}`; tr.appendChild(d); return null; }
}
$('runAgent').onclick = async () => {
  const b = $('runAgent'); b.disabled = true; $('trace').innerHTML = ''; $('agentOut').innerHTML = '';
  S.history = [{ role: 'system', content: SYSTEM }, { role: 'user', content: `Audit this ML project. File: ${S.name}. Target: ${S.opts.target}. Group column: ${S.opts.group}. Time column: ${S.opts.time}. Investigate with your tools, test your main theory by retraining, then write the report.` }];
  const text = await run(S.history, 'Agent is investigating...'); b.disabled = false;
  if (text) { S.agentText = text; $('agentOut').innerHTML = md(text); $('chatForm').hidden = false; }
};
$('chatForm').onsubmit = async e => {
  e.preventDefault(); const q = $('chatIn').value.trim(); if (!q || !S.history) return; $('chatIn').value = '';
  const out = $('agentOut'); out.insertAdjacentHTML('beforeend', `<div class="q">You: ${esc(q)}</div>`); S.history.push({ role: 'user', content: q });
  const text = await run(S.history, 'Thinking...'); if (text) { out.insertAdjacentHTML('beforeend', md(text)); S.agentText += `\n\n**Q: ${q}**\n\n${text}`; }
};
