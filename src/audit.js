// ModelProof AI - audit engine. Pure JS, no backend. Binary classification only.
export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const isMissing = v => v === null || v === undefined || String(v).trim() === '' || /^(na|n\/a|nan|null|none)$/i.test(String(v).trim());
const toNum = v => (isMissing(v) ? NaN : Number(String(v).replace(/,/g, '')));

export function profile(rows, cols) {
  const n = rows.length, info = {};
  for (const c of cols) {
    const vals = rows.map(r => r[c]); const present = vals.filter(v => !isMissing(v));
    const nums = present.map(toNum); const numeric = present.length > 0 && nums.filter(x => !Number.isNaN(x)).length / present.length >= 0.95;
    info[c] = { numeric, missing: n - present.length, unique: new Set(present.map(String)).size, present: present.length };
  }
  return info;
}

function targetBinary(rows, target) {
  const vals = rows.map(r => String(r[target]).trim());
  const counts = {}; vals.forEach(v => { if (!isMissing(v)) counts[v] = (counts[v] || 0) + 1; });
  const classes = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  return { classes, counts };
}

export function runChecks(rows, cols, opts) {
  const { target, group, time } = opts; const n = rows.length; const findings = [];
  const add = (severity, title, detail, evidence) => findings.push({ severity, title, detail, evidence });
  const { classes, counts } = targetBinary(rows, target);
  if (classes.length !== 2) return { error: `Target "${target}" has ${classes.length} distinct values. This version supports binary targets (exactly 2 classes).` };
  const minority = classes[1], majority = classes[0];
  const y = rows.map(r => (String(r[target]).trim() === minority ? 1 : 0));
  const info = profile(rows, cols); const feats = cols.filter(c => c !== target);

  // 1 class imbalance
  const share = counts[minority] / (counts[minority] + counts[majority]);
  if (share < 0.05) add('critical', 'Severe class imbalance', `Minority class "${minority}" is only ${(share * 100).toFixed(1)}% of rows. A model that always predicts "${majority}" scores ${((1 - share) * 100).toFixed(1)}% accuracy, so accuracy is misleading. Use recall, precision, PR-AUC or balanced accuracy.`, counts);
  else if (share < 0.2) add('warning', 'Class imbalance', `Minority class "${minority}" is ${(share * 100).toFixed(1)}% of rows. Always predicting "${majority}" already gives ${((1 - share) * 100).toFixed(1)}% accuracy. Report balanced accuracy or F1 as well.`, counts);
  else add('ok', 'Class balance', `Minority class is ${(share * 100).toFixed(1)}% of rows. Accuracy is a reasonable metric here.`, counts);

  // 2 duplicates
  const key = (r, skipTarget) => feats.map(c => r[c]).join('\u0001') + (skipTarget ? '' : '\u0002' + r[target]);
  const seen = new Map(); let dupRows = 0; const conflict = new Set();
  rows.forEach(r => { const k = key(r, true); const t = String(r[target]); if (seen.has(k)) { dupRows++; if (seen.get(k) !== t) conflict.add(k); } else seen.set(k, t); });
  if (dupRows / n > 0.01) add(dupRows / n > 0.1 ? 'critical' : 'warning', 'Duplicate rows', `${dupRows} rows (${(dupRows / n * 100).toFixed(1)}%) repeat another row's feature values. In a random split, copies land in both train and test, which inflates test scores.${conflict.size ? ` ${conflict.size} feature patterns appear with different target values (label noise).` : ''} Remove duplicates before splitting.`, { duplicateRows: dupRows });
  else add('ok', 'Duplicate rows', `${dupRows} duplicate rows (${(dupRows / n * 100).toFixed(2)}%).`);

  // 3 target leakage per feature
  const leaky = [];
  for (const c of feats) {
    const inf = info[c]; if (inf.present < n * 0.5) continue; let score = 0, how = '';
    if (inf.numeric) {
      const x = rows.map(r => toNum(r[c])); const idx = x.map((v, i) => (Number.isNaN(v) ? -1 : i)).filter(i => i >= 0);
      const mx = idx.reduce((s, i) => s + x[i], 0) / idx.length, my = idx.reduce((s, i) => s + y[i], 0) / idx.length;
      let sxy = 0, sxx = 0, syy = 0; idx.forEach(i => { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; });
      const corr = sxx && syy ? Math.abs(sxy / Math.sqrt(sxx * syy)) : 0;
      // best single threshold accuracy (stump), robust to non-linear relations
      const sorted = idx.slice().sort((a, b) => x[a] - x[b]); const tot1 = idx.reduce((s, i) => s + y[i], 0); let left1 = 0, best = Math.max(tot1, idx.length - tot1) / idx.length;
      for (let k = 0; k < sorted.length - 1; k++) { left1 += y[sorted[k]]; if (x[sorted[k]] === x[sorted[k + 1]]) continue; const l = k + 1, r = sorted.length - l; const acc = (Math.max(left1, l - left1) + Math.max(tot1 - left1, r - (tot1 - left1))) / sorted.length; if (acc > best) best = acc; }
      const base = Math.max(tot1, idx.length - tot1) / idx.length; const lift = (best - base) / Math.max(1 - base, 1e-9);
      score = Math.max(corr, lift); how = `|correlation| with target ${corr.toFixed(3)}, best single threshold gets ${(best * 100).toFixed(1)}% vs ${(base * 100).toFixed(1)}% baseline`;
    } else if (inf.unique <= 0.3 * inf.present) {
      const m = {}; rows.forEach((r, i) => { if (isMissing(r[c])) return; const v = String(r[c]); (m[v] = m[v] || [0, 0])[y[i]]++; });
      let correct = 0, tot = 0, b1 = 0; Object.values(m).forEach(([a, b]) => { correct += Math.max(a, b); tot += a + b; b1 += b; });
      const acc = correct / tot, base = Math.max(b1, tot - b1) / tot; const lift = (acc - base) / Math.max(1 - base, 1e-9);
      score = lift; how = `category alone predicts target with ${(acc * 100).toFixed(1)}% accuracy vs ${(base * 100).toFixed(1)}% baseline`;
    } else continue;
    if (score >= 0.95) leaky.push({ c, score, how, sev: 'critical' }); else if (score >= 0.8) leaky.push({ c, score, how, sev: 'warning' });
  }
  leaky.sort((a, b) => b.score - a.score);
  leaky.forEach(l => add(l.sev, `Possible target leakage: "${l.c}"`, l.sev === 'critical' ? `This column almost fully determines the target (${l.how}). Unless it is genuinely known before the prediction is made, it leaks the answer. Check how it is created.` : `This column is suspiciously predictive (${l.how}). Confirm it would be available at prediction time.`, { column: l.c, score: +l.score.toFixed(3) }));
  if (!leaky.length) add('ok', 'Target leakage (single columns)', 'No single column almost fully determines the target. Leakage can still hide in combinations of columns or in how features were built.');

  // 4 ID-like columns
  feats.forEach(c => { const inf = info[c]; if (inf.present > 20 && inf.unique / inf.present > 0.95 && (!inf.numeric || /id$|^id|index|uuid|key/i.test(c))) add('warning', `ID-like column: "${c}"`, 'Almost every value is unique. Models can memorise it. Drop it from features, or use it as the group column.', { unique: inf.unique }); });

  // 5 group / time overlap under random split
  const r = rng(42); const perm = rows.map((_, i) => i).sort(() => r() - 0.5); const cut = Math.floor(n * 0.8); const trSet = new Set(perm.slice(0, cut));
  if (group && group !== '-') {
    const trG = new Set(), teG = new Set(); rows.forEach((row, i) => (trSet.has(i) ? trG : teG).add(row[group]));
    const shared = [...teG].filter(g => trG.has(g)).length;
    if (shared / Math.max(teG.size, 1) > 0.2) add(shared / teG.size > 0.5 ? 'critical' : 'warning', 'Group overlap in a random split', `${shared} of ${teG.size} groups in "${group}" appear in both train and test with a random 80/20 split (${(shared / teG.size * 100).toFixed(0)}%). The model can learn who the group is instead of the pattern. Split by group.`, { shared, testGroups: teG.size });
    else add('ok', 'Group overlap', `Only ${shared} of ${teG.size} test groups also appear in train.`);
  } else add('warning', 'No group column given', 'If rows come from the same person, patient, customer or device, a random split leaks identity. If you have such a column, select it and rerun.');
  if (!time || time === '-') add('warning', 'No time column given', 'If rows are ordered in time, a random split lets the model see the future. If you have a date or time column, select it and rerun.');
  return { findings, minority, majority, y, info, feats, leaky };
}

// ---- small logistic regression ----
function design(rows, feats, info, trainIdx) {
  const specs = [];
  for (const c of feats) {
    if (info[c].numeric) { const v = trainIdx.map(i => toNum(rows[i][c])).filter(x => !Number.isNaN(x)).sort((a, b) => a - b); const med = v.length ? v[v.length >> 1] : 0; const mean = v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0; const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(v.length, 1)) || 1; specs.push({ c, kind: 'num', med, mean, sd }); }
    else if (info[c].unique <= 20) { const cats = [...new Set(trainIdx.map(i => String(rows[i][c])))].slice(0, 20); cats.forEach(k => specs.push({ c, kind: 'cat', k })); }
  }
  const enc = i => specs.map(s => { const raw = rows[i][s.c]; if (s.kind === 'num') { const v = toNum(raw); return ((Number.isNaN(v) ? s.med : v) - s.mean) / s.sd; } return String(raw) === s.k ? 1 : 0; });
  return enc;
}
function fitPredict(rows, feats, info, y, tr, te) {
  if (!feats.length) return null; const enc = design(rows, feats, info, tr); const X = tr.map(enc), Y = tr.map(i => y[i]); const d = X[0].length; if (!d) return null;
  const pos = Y.reduce((s, v) => s + v, 0) / Y.length; const wPos = 0.5 / Math.max(pos, 1e-6), wNeg = 0.5 / Math.max(1 - pos, 1e-6); // balanced weights
  const w = new Array(d).fill(0); let b = 0; const lr = 0.1, l2 = 1e-3;
  for (let ep = 0; ep < 150; ep++) { const g = new Array(d).fill(0); let gb = 0; for (let k = 0; k < X.length; k++) { let z = b; const x = X[k]; for (let j = 0; j < d; j++) z += w[j] * x[j]; const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z)))); const e = (p - Y[k]) * (Y[k] ? wPos : wNeg); for (let j = 0; j < d; j++) g[j] += e * x[j]; gb += e; } for (let j = 0; j < d; j++) w[j] -= lr * (g[j] / X.length + l2 * w[j]); b -= lr * gb / X.length; }
  return te.map(i => { const x = enc(i); let z = b; for (let j = 0; j < d; j++) z += w[j] * x[j]; return z > 0 ? 1 : 0; });
}
function metrics(yt, yp) {
  let tp = 0, tn = 0, fp = 0, fn = 0; yt.forEach((t, i) => { const p = yp[i]; if (t && p) tp++; else if (!t && !p) tn++; else if (!t && p) fp++; else fn++; });
  const rec = tp / Math.max(tp + fn, 1), spec = tn / Math.max(tn + fp, 1), prec = tp / Math.max(tp + fp, 1);
  return { accuracy: (tp + tn) / yt.length, balanced: (rec + spec) / 2, f1: prec + rec ? 2 * prec * rec / (prec + rec) : 0, n: yt.length };
}

export function runModels(rows, cols, opts, base) {
  const { group, time } = opts; const { y, info, feats, leaky } = base; const MAX = 6000; let idx = rows.map((_, i) => i);
  const rr = rng(7); if (idx.length > MAX) idx = idx.sort(() => rr() - 0.5).slice(0, MAX);
  const leakCols = new Set(leaky.filter(l => l.sev === 'critical').map(l => l.c)); const clean = feats.filter(c => !leakCols.has(c) && !(info[c].unique / Math.max(info[c].present, 1) > 0.95 && !info[c].numeric));
  const out = []; const evalSplit = (name, f, tr, te) => { if (!tr.length || !te.length) return; const yp = fitPredict(rows, f, info, y, tr, te); if (!yp) return; out.push({ name, ...metrics(te.map(i => y[i]), yp) }); };
  const r2 = rng(42); const sh = idx.slice().sort(() => r2() - 0.5); const cut = Math.floor(sh.length * 0.8); const rtr = sh.slice(0, cut), rte = sh.slice(cut);
  const majAcc = (() => { const p = rte.reduce((s, i) => s + y[i], 0) / rte.length; return Math.max(p, 1 - p); })();
  evalSplit('Random split, all columns (what many projects report)', feats.filter(c => !(info[c].unique / Math.max(info[c].present, 1) > 0.95 && !info[c].numeric)), rtr, rte);
  if (leakCols.size) evalSplit(`Random split, without suspected leaky columns (${[...leakCols].join(', ')})`, clean, rtr, rte);
  if (group && group !== '-') { const gs = [...new Set(idx.map(i => rows[i][group]))]; const r3 = rng(3); gs.sort(() => r3() - 0.5); const trG = new Set(gs.slice(0, Math.floor(gs.length * 0.8))); const cf = clean.filter(c => c !== group); evalSplit(`Group split by "${group}", without leaky columns`, cf, idx.filter(i => trG.has(rows[i][group])), idx.filter(i => !trG.has(rows[i][group]))); }
  if (time && time !== '-') { const tv = i => { const v = rows[i][time]; const nn = toNum(v); return Number.isNaN(nn) ? Date.parse(v) : nn; }; const s = idx.filter(i => !Number.isNaN(tv(i))).sort((a, b) => tv(a) - tv(b)); const c2 = Math.floor(s.length * 0.8); evalSplit(`Time split by "${time}" (train on past, test on future), without leaky columns`, clean.filter(c => c !== time), s.slice(0, c2), s.slice(c2)); }
  return { results: out, majorityAccuracy: majAcc, sampled: idx.length < rows.length ? idx.length : null };
}

export function verdict(findings, results) {
  const crit = findings.filter(f => f.severity === 'critical').length, warn = findings.filter(f => f.severity === 'warning').length;
  let drop = null; if (results.length > 1) { drop = results[0].balanced - results[results.length - 1].balanced; }
  const level = crit ? 'NOT TRUSTWORTHY YET' : warn ? 'USE WITH CAUTION' : 'LOOKS SOUND';
  return { level, crit, warn, drop };
}

export function toMarkdown(fileName, v, findings, models) {
  let m = `# ModelProof AI audit report\n\nFile: ${fileName}\n\n**Verdict: ${v.level}** (${v.crit} critical, ${v.warn} warnings)\n\n## Findings\n`;
  findings.forEach(f => { m += `\n### [${f.severity.toUpperCase()}] ${f.title}\n${f.detail}\n`; });
  m += `\n## Model results\n\n| Evaluation | Accuracy | Balanced acc. | F1 | Test rows |\n|---|---|---|---|---|\n`;
  models.results.forEach(r => { m += `| ${r.name} | ${(r.accuracy * 100).toFixed(1)}% | ${(r.balanced * 100).toFixed(1)}% | ${(r.f1 * 100).toFixed(1)}% | ${r.n} |\n`; });
  m += `\nAlways-predict-majority accuracy on the random test split: ${(models.majorityAccuracy * 100).toFixed(1)}%.\n\nChecks are heuristics: they flag risks, they do not prove a problem. Model: simple logistic regression with class weights.\n`;
  return m;
}
