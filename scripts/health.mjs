// Runs in GitHub Actions. Writes metrics/latest.json and appends metrics/history.jsonl.
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const token = process.env.APIFY_TOKEN;
const api = async (path, init = {}) => {
  const res = await fetch(`https://api.apify.com/v2${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`${path.split('?')[0]}: HTTP ${res.status}`);
  return res.json();
};
const out = { date: new Date().toISOString().slice(0, 10), healthy: false, problem: null, stats: null };
if (!token) out.problem = 'APIFY_TOKEN secret is not set';
else {
  try {
    const { data: me } = await api('/users/me');
    const id = `${me.username}~n8n-upgrade-doctor`;
    out.stats = (await api(`/acts/${id}`)).data.stats;
    const schema = JSON.parse(readFileSync('.actor/input_schema.json', 'utf8'));
    const items = await api(`/acts/${id}/run-sync-get-dataset-items?timeout=120`, { method: 'POST', body: JSON.stringify({ workflowJson: schema.properties.workflowJson.prefill }) });
    out.healthy = items[0]?.autoFixed === 2 && items[0]?.autoFixedNeedsReview === 1 && Boolean(items[0]?.migratedWorkflowUrl);
    if (!out.healthy) out.problem = 'Live run did not return the expected result';
  } catch (e) { out.problem = e.message; }
}
mkdirSync('metrics', { recursive: true });
writeFileSync('metrics/latest.json', `${JSON.stringify(out, null, 2)}\n`);
appendFileSync('metrics/history.jsonl', `${JSON.stringify(out)}\n`);
console.log(out);
