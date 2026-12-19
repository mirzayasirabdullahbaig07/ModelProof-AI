// ModelProof AI audit engine. Pure JS, runs in the browser. Binary classification.
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const isMissing = v => v === null || v === undefined || String(v).trim() === '' || /^(na|n\/a|nan|null|none)$/i.test(String(v).trim());
export const toNum = v => (isMissing(v) ? NaN : Number(String(v).replace(/,/g, '')));
const shuffled = (arr, seed) => { const r = rng(seed); return arr.map(v => [r(), v]).sort((a, b) => a[0] - b[0]).map(x => x[1]); };

export function profile(rows, cols) {
  const n = rows.length, info = {};
  for (const c of cols) {
    const present = rows.map(r => r[c]).filter(v => !isMissing(v)); const nums = present.map(toNum);
    const numeric = present.length > 0 && nums.filter(x => !Number.isNaN(x)).length / present.length >= 0.95;
    info[c] = { numeric, missing: n - present.length, unique: new Set(present.map(String)).size, present: present.length };
  }
  return info;
}
const idLike = (info, c) => info[c].present > 20 && info[c].unique / info[c].present > 0.95 && !info[c].numeric;

export function runChecks(rows, cols, opts) {
  const { target, group, time } = opts; const n = rows.length; const findings = [], scores = [];
  const add = (severity, title, detail, evidence) => findings.push({ severity, title, detail, evidence });
  const counts = {}; rows.forEach(r => { const v = String(r[target]).trim(); if (!isMissing(v)) counts[v] = (counts[v] || 0) + 1; });
  const classes = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  if (classes.length !== 2) return { error: `Target "${target}" has ${classes.length} distinct values. This version supports binary targets (exactly 2 classes).` };
  const [majority, minority] = classes; const y = rows.map(r => (String(r[target]).trim() === minority ? 1 : 0));
  const info = profile(rows, cols); const feats = cols.filter(c => c !== target);

  const share = counts[minority] / (counts[minority] + counts[majority]);
  const maj = ((1 - share) * 100).toFixed(1), sh = (share * 100).toFixed(1);
  if (share < 0.05) add('critical', 'Severe class imbalance', `Minority class "${minority}" is only ${sh}% of rows. A model that always predicts "${majority}" scores ${maj}% accuracy, so accuracy is misleading. Judge it by recall, precision, PR-AUC or balanced accuracy.`, counts);
  else if (share < 0.2) add('warning', 'Class imbalance', `Minority class "${minority}" is ${sh}% of rows. Always predicting "${majority}" already gives ${maj}% accuracy. Report balanced accuracy or F1 as well.`, counts);
  else add('ok', 'Class balance', `Minority class is ${sh}% of rows. Accuracy is a reasonable metric here.`, counts);

  const seen = new Map(); let dupRows = 0; const conflict = new Set();
  rows.forEach(r => { const k = feats.map(c => r[c]).join('\u0001'); const t = String(r[target]); if (seen.has(k)) { dupRows++; if (seen.get(k) !== t) conflict.add(k); } else seen.set(k, t); });
  if (dupRows / n > 0.01) add(dupRows / n > 0.1 ? 'critical' : 'warning', 'Duplicate rows', `${dupRows} rows (${(dupRows / n * 100).toFixed(1)}%) repeat another row's feature values. In a random split, copies land in both train and test and inflate the score.${conflict.size ? ` ${conflict.size} feature patterns appear with different target values (label noise).` : ''} Remove duplicates before splitting.`, { duplicateRows: dupRows });
  else add('ok', 'Duplicate rows', `${dupRows} duplicate rows (${(dupRows / n * 100).toFixed(2)}%).`);

  const leaky = [];
  for (const c of feats) {
    const inf = info[c]; if (inf.present < n * 0.5 || c === group) continue; let score = 0, how = '';
    if (inf.numeric) {
      const x = rows.map(r => toNum(r[c])); const idx = x.map((v, i) => (Number.isNaN(v) ? -1 : i)).filter(i => i >= 0);
      const mx = idx.reduce((s, i) => s + x[i], 0) / idx.length, my = idx.reduce((s, i) => s + y[i], 0) / idx.length;
      let sxy = 0, sxx = 0, syy = 0; idx.forEach(i => { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; });
      const corr = sxx && syy ? Math.abs(sxy / Math.sqrt(sxx * syy)) : 0;
      const sorted = idx.slice().sort((a, b) => x[a] - x[b]); const P = idx.reduce((s, i) => s + y[i], 0), N = idx.length - P; let l1 = 0, best = 0.5;
      for (let k = 0; k < sorted.length - 1; k++) { l1 += y[sorted[k]]; if (x[sorted[k]] === x[sorted[k + 1]]) continue; const l = k + 1, rr = sorted.length - l; if (l < 5 || rr < 5) continue; const l0 = l - l1, r1c = P - l1, r0 = N - l0; const tp = (l1 > l0 ? l1 : 0) + (r1c > r0 ? r1c : 0), tn = (l1 > l0 ? 0 : l0) + (r1c > r0 ? 0 : r0); const bal = (tp / Math.max(P, 1) + tn / Math.max(N, 1)) / 2; if (bal > best) best = bal; }
      score = Math.max(corr, (best - 0.5) / 0.5);
      how = `|correlation| ${corr.toFixed(3)}; best single threshold reaches ${(best * 100).toFixed(1)}% balanced accuracy (50% = no signal)`;
    } else if (inf.unique <= 0.3 * inf.present) {
      const m = {}; rows.forEach((r, i) => { if (isMissing(r[c])) return; (m[String(r[c])] = m[String(r[c])] || [0, 0])[y[i]]++; });
      let tp = 0, tn = 0, P = 0, N = 0; Object.values(m).forEach(([a, b]) => { P += b; N += a; if (b > a) tp += b; else tn += a; });
      const bal = (tp / Math.max(P, 1) + tn / Math.max(N, 1)) / 2; score = (bal - 0.5) / 0.5;
      how = `this column alone reaches ${(bal * 100).toFixed(1)}% balanced accuracy (50% = no signal)`;
    } else continue;
    const sev = score >= 0.9 ? 'critical' : score >= 0.7 ? 'warning' : 'ok'; scores.push({ column: c, score: Math.max(0, Math.min(1, score)), how, severity: sev });
    if (sev !== 'ok') leaky.push({ c, score, how, sev });
  }
  scores.sort((a, b) => b.score - a.score); leaky.sort((a, b) => b.score - a.score);
  leaky.forEach(l => add(l.sev, `Possible target leakage: "${l.c}"`, l.sev === 'critical' ? `This column almost fully determines the target (${l.how}). Unless it is truly known before the prediction is made, it leaks the answer. Check how it is created.` : `This column is suspiciously predictive (${l.how}). Confirm it would exist at prediction time.`, { column: l.c, score: +l.score.toFixed(3) }));
  if (!leaky.length) add('ok', 'Target leakage (single columns)', 'No single column almost fully determines the target. Leakage can still hide in combinations of columns or in how features were built.');

  feats.forEach(c => { if (c !== group && idLike(info, c)) add('warning', `ID-like column: "${c}"`, 'Almost every value is unique. Models can memorise it. Drop it from the features, or use it as the group column.', { unique: info[c].unique }); });
  const missCols = feats.filter(c => info[c].missing / n > 0.3);
  if (missCols.length) add('warning', 'Heavy missing values', `${missCols.length} column(s) are more than 30% empty: ${missCols.slice(0, 6).join(', ')}. Check whether missingness itself encodes the label.`, missCols);
  const constant = feats.filter(c => info[c].unique <= 1); if (constant.length) add('warning', 'Constant columns', `${constant.join(', ')} hold a single value and carry no information.`, constant);

  const perm = shuffled(rows.map((_, i) => i), 42); const trSet = new Set(perm.slice(0, Math.floor(n * 0.8)));
  if (group && group !== '-') {
    const trG = new Set(), teG = new Set(); rows.forEach((row, i) => (trSet.has(i) ? trG : teG).add(row[group]));
    const shared = [...teG].filter(g => trG.has(g)).length, pct = shared / Math.max(teG.size, 1);
    if (pct > 0.2) add(pct > 0.5 ? 'critical' : 'warning', 'Group overlap in a random split', `${shared} of ${teG.size} groups in "${group}" appear in both train and test with a random 80/20 split (${(pct * 100).toFixed(0)}%). The model can learn who the group is instead of the pattern. Split by group.`, { shared, testGroups: teG.size });
    else add('ok', 'Group overlap', `Only ${shared} of ${teG.size} test groups also appear in train.`);
  } else add('warning', 'No group column given', 'If rows come from the same person, patient, customer or device, a random split leaks identity. If you have such a column, select it and rerun.');
  if (!time || time === '-') add('warning', 'No time column given', 'If rows are ordered in time, a random split lets the model see the future. If you have a date or time column, select it and rerun.');

  const missingness = feats.map(c => ({ column: c, pct: info[c].missing / n * 100 })).filter(m => m.pct > 0).sort((a, b) => b.pct - a.pct);
  return { findings, scores, minority, majority, counts, y, info, feats, leaky, share, dupRows, n, missingness };
}

export function trustScore(findings) { const c = findings.filter(f => f.severity === 'critical').length, w = findings.filter(f => f.severity === 'warning').length; return Math.max(5, Math.min(100, 100 - 28 * c - 9 * w)); }
export function verdict(findings, results) {
  const crit = findings.filter(f => f.severity === 'critical').length, warn = findings.filter(f => f.severity === 'warning').length;
  const drop = results.length > 1 ? results[0].balanced - results[results.length - 1].balanced : null;
  return { level: crit ? 'NOT TRUSTWORTHY YET' : warn ? 'USE WITH CAUTION' : 'LOOKS SOUND', crit, warn, drop, trust: trustScore(findings) };
}

// ---- small logistic regression (class-weighted) ----
function design(rows, feats, info, trainIdx) {
  const specs = [];
  for (const c of feats) {
    if (info[c].numeric) { const v = trainIdx.map(i => toNum(rows[i][c])).filter(x => !Number.isNaN(x)).sort((a, b) => a - b); const med = v.length ? v[v.length >> 1] : 0, mean = v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0; const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(v.length, 1)) || 1; specs.push({ c, kind: 'num', med, mean, sd }); }
    else if (info[c].unique <= 20) [...new Set(trainIdx.map(i => String(rows[i][c])))].forEach(k => specs.push({ c, kind: 'cat', k }));
  }
  return i => specs.map(s => { const raw = rows[i][s.c]; if (s.kind === 'num') { const v = toNum(raw); return ((Number.isNaN(v) ? s.med : v) - s.mean) / s.sd; } return String(raw) === s.k ? 1 : 0; });
}
function fitPredict(rows, feats, info, y, tr, te) {
  if (!feats.length) return null; const enc = design(rows, feats, info, tr); const X = tr.map(enc), Y = tr.map(i => y[i]); const d = X[0]?.length; if (!d) return null;
  const pos = Y.reduce((s, v) => s + v, 0) / Y.length; const wPos = 0.5 / Math.max(pos, 1e-6), wNeg = 0.5 / Math.max(1 - pos, 1e-6);
  const w = new Array(d).fill(0); let b = 0; const lr = 0.1, l2 = 1e-3;
  for (let ep = 0; ep < 150; ep++) { const g = new Array(d).fill(0); let gb = 0; for (let k = 0; k < X.length; k++) { let z = b; const x = X[k]; for (let j = 0; j < d; j++) z += w[j] * x[j]; const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z)))); const e = (p - Y[k]) * (Y[k] ? wPos : wNeg); for (let j = 0; j < d; j++) g[j] += e * x[j]; gb += e; } for (let j = 0; j < d; j++) w[j] -= lr * (g[j] / X.length + l2 * w[j]); b -= lr * gb / X.length; }
  return te.map(i => { const x = enc(i); let z = b; for (let j = 0; j < d; j++) z += w[j] * x[j]; return z > 0 ? 1 : 0; });
}
function metrics(yt, yp) {
  let tp = 0, tn = 0, fp = 0, fn = 0; yt.forEach((t, i) => { const p = yp[i]; if (t && p) tp++; else if (!t && !p) tn++; else if (!t && p) fp++; else fn++; });
  const rec = tp / Math.max(tp + fn, 1), spec = tn / Math.max(tn + fp, 1), prec = tp / Math.max(tp + fp, 1);
  return { accuracy: (tp + tn) / yt.length, balanced: (rec + spec) / 2, recall: rec, f1: prec + rec ? 2 * prec * rec / (prec + rec) : 0, n: yt.length };
}

// split: 'random' | 'group' | 'time'. drop: extra columns to exclude. dedupe: remove repeated feature rows first.
export function evaluate(rows, base, opts, { split = 'random', drop = [], dedupe = false } = {}) {
  const { y, info, feats } = base; const { group, time } = opts; const MAX = 6000; const dropSet = new Set(drop);
  let idx = rows.map((_, i) => i);
  if (dedupe) { const s = new Set(); idx = idx.filter(i => { const k = feats.map(c => rows[i][c]).join('\u0001'); if (s.has(k)) return false; s.add(k); return true; }); }
  if (idx.length > MAX) idx = shuffled(idx, 7).slice(0, MAX);
  const hasGroup = group && group !== '-', hasTime = time && time !== '-';
  if (split === 'group' && !hasGroup) return { error: 'No group column selected.' };
  if (split === 'time' && !hasTime) return { error: 'No time column selected.' };
  let f = feats.filter(c => !dropSet.has(c) && !idLike(info, c)); if (split === 'group') f = f.filter(c => c !== group); if (split === 'time') f = f.filter(c => c !== time);
  let tr, te;
  if (split === 'group') { const gs = shuffled([...new Set(idx.map(i => rows[i][group]))], 3); const trG = new Set(gs.slice(0, Math.floor(gs.length * 0.8))); tr = idx.filter(i => trG.has(rows[i][group])); te = idx.filter(i => !trG.has(rows[i][group])); }
  else if (split === 'time') { const tv = i => { const nn = toNum(rows[i][time]); return Number.isNaN(nn) ? Date.parse(rows[i][time]) : nn; }; const s = idx.filter(i => !Number.isNaN(tv(i))).sort((a, b) => tv(a) - tv(b)); const c2 = Math.floor(s.length * 0.8); tr = s.slice(0, c2); te = s.slice(c2); }
  else { const sh = shuffled(idx, 42); const cut = Math.floor(sh.length * 0.8); tr = sh.slice(0, cut); te = sh.slice(cut); }
  if (!tr.length || !te.length) return { error: 'Not enough rows for this split.' };
  const yp = fitPredict(rows, f, info, y, tr, te); if (!yp) return { error: 'No usable feature columns left.' };
  const maj = (() => { const p = te.reduce((s, i) => s + y[i], 0) / te.length; return Math.max(p, 1 - p); })();
  return { ...metrics(te.map(i => y[i]), yp), majority: maj, features: f.length, trainRows: tr.length };
}

export function runModels(rows, opts, base) {
  const crit = base.leaky.filter(l => l.sev === 'critical').map(l => l.c); const out = []; const push = (name, short, r) => { if (!r.error) out.push({ name, short, ...r }); };
  const naive = evaluate(rows, base, opts); push('Random split, all columns (what many projects report)', 'Naive random', naive);
  if (crit.length) push(`Random split, leaky columns removed (${crit.join(', ')})`, 'Leaks removed', evaluate(rows, base, opts, { drop: crit }));
  if (base.dupRows > 0) push('Random split, leaky columns and duplicates removed', 'Deduplicated', evaluate(rows, base, opts, { drop: crit, dedupe: true }));
  if (opts.group && opts.group !== '-') push(`Group split by "${opts.group}", fixed pipeline`, 'Group split', evaluate(rows, base, opts, { split: 'group', drop: crit, dedupe: true }));
  if (opts.time && opts.time !== '-') push(`Time split by "${opts.time}" (train on past, test on future), fixed pipeline`, 'Time split', evaluate(rows, base, opts, { split: 'time', drop: crit, dedupe: true }));
  return { results: out, majorityAccuracy: naive.majority ?? null };
}

export function cleanDataset(rows, cols, base, opts) {
  const removeCols = new Set(base.leaky.filter(l => l.sev === 'critical').map(l => l.c)); base.feats.forEach(c => { if (c !== opts.group && idLike(base.info, c)) removeCols.add(c); });
  const keep = cols.filter(c => !removeCols.has(c)); const feats = base.feats.filter(c => keep.includes(c)); const seen = new Set(); const out = [];
  rows.forEach(r => { const k = feats.map(c => r[c]).join('\u0001'); if (seen.has(k)) return; seen.add(k); const o = {}; keep.forEach(c => { o[c] = r[c]; }); out.push(o); });
  return { rows: out, cols: keep, removedCols: [...removeCols], removedRows: rows.length - out.length };
}

export function toMarkdown(fileName, v, findings, models, agentText) {
  let m = `# ModelProof AI audit report\n\nFile: ${fileName}\n\n**Verdict: ${v.level}** | Trust score ${v.trust}/100 (${v.crit} critical, ${v.warn} warnings)\n\n## Findings\n`;
  findings.forEach(f => { m += `\n### [${f.severity.toUpperCase()}] ${f.title}\n${f.detail}\n`; });
  m += `\n## Model results\n\n| Evaluation | Accuracy | Balanced acc. | Recall | F1 | Test rows |\n|---|---|---|---|---|---|\n`;
  models.results.forEach(r => { m += `| ${r.name} | ${(r.accuracy * 100).toFixed(1)}% | ${(r.balanced * 100).toFixed(1)}% | ${(r.recall * 100).toFixed(1)}% | ${(r.f1 * 100).toFixed(1)}% | ${r.n} |\n`; });
  if (agentText) m += `\n## AI agent review\n\n${agentText}\n`;
  return m + `\nChecks are heuristics: they flag risks, they do not prove a problem. Model: class-weighted logistic regression.\n`;
}
