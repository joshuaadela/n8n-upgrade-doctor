import { Actor, log } from 'apify';
import { analyzeWorkflow, parseWorkflows, summarize } from './engine.js';

const SCAN = 'workflow-scanned';
const FIX = 'workflow-migrated';
const MAX_BYTES = 20 * 1024 * 1024;

async function fetchJson(url, headers = {}) {
  const u = new URL(url);
  if (u.protocol !== 'https:') throw new Error('Only https:// addresses are accepted.');
  // Do not follow redirects while carrying an API key.
  const res = await fetch(u, { headers, redirect: headers['X-N8N-API-KEY'] ? 'error' : 'follow', signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new Error('File is larger than 20 MB.');
  return JSON.parse(text);
}

async function* fromInstance(base, key) {
  let cursor;
  do {
    const u = new URL(`${base.replace(/\/+$/, '')}/api/v1/workflows`);
    u.searchParams.set('limit', '100');
    if (cursor) u.searchParams.set('cursor', cursor);
    const page = await fetchJson(u.href, { 'X-N8N-API-KEY': key });
    yield* page.data ?? [];
    cursor = page.nextCursor;
  } while (cursor);
}

async function collect(input) {
  const workflows = [];
  const errors = [];
  const attempt = async (source, fn) => {
    try { workflows.push(...await fn()); } catch (e) { errors.push({ source, error: e.message }); }
  };
  if (input.workflowJson) await attempt('Pasted JSON', () => parseWorkflows(input.workflowJson));
  for (const url of input.workflowUrls ?? []) await attempt(url, async () => parseWorkflows(await fetchJson(url)));
  if (input.n8nUrl && input.n8nApiKey) {
    await attempt('n8n instance', async () => {
      const list = [];
      for await (const w of fromInstance(input.n8nUrl, input.n8nApiKey)) if (!input.activeOnly || w.active) list.push(w);
      return list;
    });
  } else if (input.n8nUrl || input.n8nApiKey) errors.push({ source: 'n8n instance', error: 'Give both the instance URL and the API key.' });
  return { workflows, errors };
}

await Actor.init();
try {
  const input = (await Actor.getInput()) ?? {};
  const { workflows, errors } = await collect(input);
  if (!workflows.length && !errors.length) errors.push({ source: 'Input', error: 'Paste workflow JSON, add workflow URLs, or connect an n8n instance.' });

  const charging = Actor.getChargingManager();
  const canAfford = (event) => !charging.getPricingInfo().isPayPerEvent || charging.calculateMaxEventChargeCountWithinLimit(event) >= 1;
  const store = await Actor.openKeyValueStore();
  const results = [];
  let stopped = false;

  for (const [i, workflow] of workflows.entries()) {
    if (!canAfford(SCAN)) { stopped = true; break; }
    const { migratedWorkflow, ...report } = analyzeWorkflow(workflow, { fix: input.fix !== false });
    let migratedUrl = null;
    let fixSkipped = null;
    if (migratedWorkflow) {
      if (canAfford(FIX)) {
        const key = `migrated-${i + 1}.json`;
        await store.setValue(key, migratedWorkflow);
        migratedUrl = store.getPublicUrl(key);
        const { chargedCount } = await Actor.charge({ eventName: FIX });
        if (charging.getPricingInfo().isPayPerEvent && !chargedCount) { await store.setValue(key, null); migratedUrl = null; fixSkipped = 'Run budget reached'; }
      } else fixSkipped = 'Run budget reached';
    }
    await Actor.pushData({ ...report, migratedWorkflowUrl: migratedUrl, fixSkipped });
    await Actor.charge({ eventName: SCAN });
    results.push(report);
  }
  for (const e of errors) { log.warning(`${e.source}: ${e.error}`); }
  const summary = { ...summarize(results), errors, stoppedAtBudget: stopped };
  await Actor.setValue('OUTPUT', summary);
  const status = results.length
    ? `${summary.willBreak} of ${summary.workflows} workflows break in n8n 3.0. ${summary.autoFixed} nodes fixed automatically.${stopped ? ' Stopped at your run budget.' : ''}`
    : `Nothing scanned. ${errors[0].source}: ${errors[0].error}`;
  await Actor.exit(status);
} catch (e) {
  await Actor.fail(e.message);
}
