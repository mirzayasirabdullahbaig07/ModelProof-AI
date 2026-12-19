// Synthetic demo datasets with deliberate, realistic ML-evaluation mistakes.
import { rng } from './audit.js';
const r1 = x => Math.round(x * 10) / 10;
function churn() {
  const r = rng(11), L = ['customer_id,month,age,tenure_months,monthly_spend,support_calls,cancellation_survey_done,churned'];
  for (let c = 1; c <= 400; c++) { const ch = r() > 0.88 ? 1 : 0, age = Math.round(20 + r() * 50);
    for (let m = 1; m <= 6; m++) L.push([`C${c}`, m, age, Math.round(r() * 60), r1(30 + r() * 70 - ch * 10), Math.round(r() * 5 + ch * 2), ch ? 'yes' : 'no', ch].join(',')); }
  return L.join('\n');
}
function hospital() {
  const r = rng(21), L = ['patient_id,admit_day,age,prior_admissions,length_of_stay,lab_risk_score,discharge_followup_billed,readmitted_30d'];
  for (let p = 1; p <= 500; p++) { const age = Math.round(30 + r() * 55), risk = r() * 0.5 + (age > 70 ? 0.2 : 0), visits = 1 + Math.floor(r() * 4);
    for (let v = 0; v < visits; v++) { const y = r() < risk * 0.45 ? 1 : 0; L.push([`P${p}`, Math.floor(r() * 700), age, Math.round(risk * 6 + r() * 2), Math.round(2 + r() * 9 + y * 2), r1(40 + risk * 40 + r() * 30), r() < 0.99 ? (y ? 'yes' : 'no') : (y ? 'no' : 'yes'), y].join(',')); } }
  return L.join('\n');
}
function loans() {
  const r = rng(31), rows = [];
  for (let i = 1; i <= 1800; i++) { const credit = Math.round(520 + r() * 300), income = Math.round(25000 + r() * 90000), dti = r1(5 + r() * 40), p = 0.01 + (700 - credit) / 3000 + dti / 800, d = r() < Math.max(0.005, p) ? 1 : 0;
    rows.push([`L${i}`, 1 + Math.floor(r() * 24), credit, income, Math.round(3000 + r() * 30000), dti, d ? 'in_collections' : (r() < 0.02 ? 'in_collections' : 'current'), d]); }
  for (let k = 0; k < 160; k++) rows.push(rows[Math.floor(r() * 1800)].slice()); // duplicated applications
  return ['loan_id,issue_month,credit_score,annual_income,loan_amount,debt_to_income,account_status,defaulted', ...rows.map(x => x.join(','))].join('\n');
}
function fraud() {
  const r = rng(41), cats = ['grocery', 'fuel', 'online', 'travel', 'dining', 'electronics'], L = ['txn_id,customer_id,txn_day,hour,amount,merchant_category,distance_from_home_km,card_age_days,chargeback_filed,is_fraud']; let t = 1;
  for (let c = 1; c <= 500; c++) { const cardAge = Math.round(30 + r() * 2000); for (let k = 0; k < 6; k++) { const f = r() < 0.035 ? 1 : 0; L.push([`T${t++}`, `U${c}`, Math.floor(r() * 365), Math.floor(r() * 24), r1(10 + r() * (f ? 520 : 300)), cats[Math.floor(r() * cats.length)], r1(r() * (f ? 130 : 70)), cardAge, r() < 0.99 ? (f ? 'yes' : 'no') : (f ? 'no' : 'yes'), f].join(',')); } }
  return L.join('\n');
}
function maintenance() {
  const r = rng(51), L = ['machine_id,day,temperature_c,vibration_mm_s,pressure_bar,hours_since_service,maintenance_ticket_opened,failed_within_7d'];
  for (let m = 1; m <= 60; m++) { const bt = 55 + r() * 25, bv = 2 + r() * 3; for (let d = 0; d < 40; d++) { const f = r() < 0.09 ? 1 : 0; L.push([`M${m}`, d * 3, r1(bt + r() * 8 + f * 6), r1(bv + r() * 1.5 + f * 1.2), r1(5 + r() * 2), Math.round(r() * 900 + f * 150), r() < 0.98 ? (f ? 'yes' : 'no') : (f ? 'no' : 'yes'), f].join(',')); } }
  return L.join('\n');
}
function dropout() {
  const r = rng(61), L = ['student_id,semester,attendance_pct,gpa,late_assignments,financial_aid,advisor_meetings,withdrawal_form_submitted,dropped_out'];
  for (let s = 1; s <= 700; s++) { const risk = r(), aid = r() < 0.4 ? 'yes' : 'no', n = 1 + Math.floor(r() * 4), start = 1 + Math.floor(r() * 4);
    for (let k = 0; k < n; k++) { const d = r() < risk * 0.3 ? 1 : 0; L.push([`S${s}`, start + k, r1(95 - risk * 35 - d * 10 + r() * 10), r1(Math.max(0.5, 3.6 - risk * 1.6 - d * 0.4 + r() * 0.5)), Math.round(risk * 6 + r() * 2), aid, Math.round(r() * 4), r() < 0.985 ? (d ? 'yes' : 'no') : (d ? 'no' : 'yes'), d].join(',')); } }
  return L.join('\n');
}
function clean() {
  const r = rng(71), L = ['customer_id,week,age,visits_last_30d,cart_items,email_opened,avg_order_value,purchased'];
  for (let i = 1; i <= 1500; i++) { const v = Math.round(r() * 20), cart = Math.round(r() * 6), em = r() < 0.5 ? 'yes' : 'no', z = -3.2 + 0.18 * v + 0.35 * cart + (em === "yes" ? 0.6 : 0) + (r() - 0.5) * 2; L.push([`C${i}`, 1 + Math.floor(r() * 52), Math.round(18 + r() * 55), v, cart, em, r1(15 + r() * 120), r() < 1 / (1 + Math.exp(-z)) ? 1 : 0].join(',')); }
  return L.join('\n');
}
export const SAMPLES = {
  hospital: { label: 'Hospital readmission', icon: '🏥', csv: hospital, target: 'readmitted_30d', group: 'patient_id', time: 'admit_day', expect: 'Expect: leakage + repeated patients', blurb: 'Same patients appear many times, and a billing field is only filled in after readmission.' },
  loans: { label: 'Loan default', icon: '🏦', csv: loans, target: 'defaulted', group: '-', time: 'issue_month', expect: 'Expect: leakage + imbalance + duplicates', blurb: 'Only a few percent default, an account-status field leaks the answer, and applications are duplicated.' },
  churn: { label: 'Customer churn', icon: '📉', csv: churn, target: 'churned', group: 'customer_id', time: 'month', expect: 'Expect: leakage + repeated customers', blurb: 'Six rows per customer and a cancellation survey that exists only for people who already left.' },
  fraud: { label: 'Card fraud', icon: '💳', csv: fraud, target: 'is_fraud', group: 'customer_id', time: 'txn_day', expect: 'Expect: imbalance + leakage', blurb: 'Under 4% of transactions are fraud, and a chargeback flag is filed only after fraud is found.' },
  maintenance: { label: 'Machine failure', icon: '🏭', csv: maintenance, target: 'failed_within_7d', group: 'machine_id', time: 'day', expect: 'Expect: leakage + repeated machines', blurb: 'Sensor readings from 60 machines, plus a maintenance ticket that is opened because of the failure.' },
  dropout: { label: 'Student dropout', icon: '🎓', csv: dropout, target: 'dropped_out', group: 'student_id', time: 'semester', expect: 'Expect: leakage + repeated students', blurb: 'Students appear in several semesters, and a withdrawal form exists only for those who already left.' },
  clean: { label: 'Clean control', icon: '✅', csv: clean, target: 'purchased', group: 'customer_id', time: 'week', expect: 'Control: should pass', blurb: 'A well-built dataset with no planted problems. A good auditor should not raise false alarms here.' },
};
