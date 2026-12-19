// Synthetic churn data with deliberate problems: repeated customers, a leaky column, imbalance, a time column.
import { rng } from './audit.js';
export function sampleCsv() {
  const r = rng(11); const lines = ['customer_id,month,age,tenure,monthly_spend,support_calls,cancellation_survey_done,churned'];
  for (let c = 1; c <= 400; c++) {
    const risk = r(); const churnCust = risk > 0.88 ? 1 : 0; const age = Math.round(20 + r() * 50);
    for (let m = 1; m <= 6; m++) { const spend = Math.round((30 + r() * 70 + churnCust * -10) * 10) / 10; lines.push([`C${c}`, m, age, Math.round(r() * 60), spend, Math.round(r() * 5 + churnCust * 2), churnCust ? 'yes' : 'no', churnCust].join(',')); }
  }
  return lines.join('\n');
}
