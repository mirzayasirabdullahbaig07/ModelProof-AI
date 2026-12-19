import { runChecks, runModels } from '../src/audit.js';
import { sampleCsv } from '../src/sample.js';
import Papa from 'papaparse';
const p = Papa.parse(sampleCsv(), { header: true, skipEmptyLines: true });
const opts = { target: 'churned', group: 'customer_id', time: 'month' };
const base = runChecks(p.data, p.meta.fields, opts); const m = runModels(p.data, p.meta.fields, opts, base);
const titles = base.findings.map(f => f.severity + ': ' + f.title); console.log(titles.join('\n')); console.log(m.results.map(r => `${r.name} acc=${r.accuracy.toFixed(3)} bal=${r.balanced.toFixed(3)}`).join('\n'));
const ok = titles.some(t => t.includes('cancellation_survey_done')) && titles.some(t => t.includes('Group overlap')) && m.results.length >= 3;
// clean data control: random noise must not raise critical leakage
let rr = []; for (let i = 0; i < 500; i++) rr.push({ a: Math.random(), b: Math.random(), y: Math.random() > 0.5 ? 1 : 0 });
const b2 = runChecks(rr, ['a', 'b', 'y'], { target: 'y' }); const falseAlarm = b2.findings.some(f => f.severity === 'critical');
console.log('control critical findings:', falseAlarm);
if (!ok || falseAlarm) { console.error('TEST FAILED'); process.exit(1); } console.log('TEST PASSED');
