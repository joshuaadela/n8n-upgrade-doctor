import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeWorkflow, parseWorkflows, summarize, REMOVED_IN_V3 } from '../src/engine.js';

const B = 'n8n-nodes-base.';
const L = '@n8n/n8n-nodes-langchain.';
const wf = (...nodes) => ({ name: 'T', nodes: nodes.map((n, i) => ({ id: `${i}`, name: `N${i}`, position: [0, 0], typeVersion: 1, parameters: {}, ...n })), connections: {} });
const one = (n) => { const r = analyzeWorkflow(wf(n)); return { r, f: r.findings[0], node: r.migratedWorkflow?.nodes[0] }; };
const cron = (item) => one({ type: B + 'cron', parameters: { triggerTimes: { item: [item] } } }).node?.parameters.rule.interval[0];

test('37 node types are listed as removed in 3.0', () => assert.equal(Object.keys(REMOVED_IN_V3).length, 37));
test('page engine is in sync', () => assert.equal(readFileSync('docs/engine.js', 'utf8'), readFileSync('src/engine.js', 'utf8')));
test('clean workflow is ready and untouched', () => {
  const r = analyzeWorkflow(wf({ type: B + 'code', typeVersion: 2, parameters: { jsCode: 'return $input.all();' } }));
  assert.equal(r.status, 'ready'); assert.equal(r.migratedWorkflow, null);
});
test('input is not mutated and other node fields survive', () => {
  const w = wf({ type: B + 'function', parameters: { functionCode: 'return items;' }, continueOnFail: true, credentials: { a: 1 } });
  const before = JSON.stringify(w);
  const n = analyzeWorkflow(w).migratedWorkflow.nodes[0];
  assert.equal(JSON.stringify(w), before); assert.equal(n.continueOnFail, true); assert.equal(n.name, 'N0'); assert.equal(n.type, B + 'code');
});
test('legacy-only helpers are left for a person', () => {
  const { f, node } = one({ type: B + 'function', parameters: { functionCode: 'await setBinaryDataAsync(items[0], x); return items;' } });
  assert.equal(f.fix, 'manual'); assert.equal(node, undefined); assert.match(f.notes[0], /setBinaryDataAsync/);
});
test('property names that look like helpers do not block the fix', () => {
  assert.equal(one({ type: B + 'function', parameters: { functionCode: 'items[0].json.helpers = 1; return items;' } }).f.fix, 'auto');
});
test('$env and require are fixed but flagged', () => {
  assert.equal(one({ type: B + 'function', parameters: { functionCode: 'const x = $env.KEY; return items;' } }).f.fix, 'auto-review');
  assert.equal(one({ type: B + 'function', parameters: { functionCode: 'const c = require("crypto"); return items;' } }).f.fix, 'auto-review');
});
test('cron modes', () => {
  assert.deepEqual(cron({}), { triggerAtHour: 14, triggerAtMinute: 0 });
  assert.deepEqual(cron({ mode: 'everyWeek', hour: 9, weekday: '5' }), { field: 'weeks', triggerAtDay: [5], triggerAtHour: 9, triggerAtMinute: 0 });
  assert.deepEqual(cron({ mode: 'everyMonth', dayOfMonth: 3, hour: 0, minute: 5 }), { field: 'months', triggerAtDayOfMonth: 3, triggerAtHour: 0, triggerAtMinute: 5 });
  assert.deepEqual(cron({ mode: 'everyX', value: 7, unit: 'minutes' }), { field: 'cronExpression', expression: '*/7 * * * *' });
  assert.deepEqual(cron({ mode: 'custom', cronExpression: ' 0 0 1 * * ' }), { field: 'cronExpression', expression: '0 0 1 * *' });
  assert.equal(cron({ mode: 'everyX', value: 90, unit: 'minutes' }), undefined);
});
test('intervals convert only when exact', () => {
  const iv = (interval, unit) => one({ type: B + 'interval', parameters: { interval, unit } }).node?.parameters.rule.interval[0];
  assert.deepEqual(iv(300, 'seconds'), { field: 'minutes', minutesInterval: 5 });
  assert.deepEqual(iv(1440, 'minutes'), { field: 'days', daysInterval: 1 });
  assert.equal(iv(90, 'seconds'), undefined);
});
test('old Item Lists versions are not guessed at', () => assert.equal(one({ type: B + 'itemLists', typeVersion: 2, parameters: { operation: 'sort' } }).f.fix, 'manual'));
test('read files keeps once-per-run behaviour', () => assert.equal(one({ type: B + 'readBinaryFiles', parameters: { fileSelector: '*.txt' } }).node.executeOnce, true));
test('agent modes', () => {
  assert.equal(one({ type: L + 'agent', typeVersion: 1.5 }).r.status, 'breaks');
  assert.equal(one({ type: L + 'agent', typeVersion: 1.7 }).r.status, 'ready');
  assert.equal(one({ type: L + 'agent', typeVersion: 1.7, parameters: { agent: 'sqlAgent' } }).r.status, 'breaks');
});
test('disabled nodes do not mark a workflow as breaking', () => assert.equal(one({ type: B + 'orbit', disabled: true }).r.status, 'ready'));
test('removed expression helper is found in any node', () => assert.equal(one({ type: B + 'set', parameters: { v: '={{ $getPairedItem("A") }}' } }).f.rule, 'get-paired-item'));
test('parsing', () => {
  assert.equal(parseWorkflows(JSON.stringify({ data: [wf(), wf()] })).length, 2);
  assert.throws(() => parseWorkflows('{"a":1}'), /No n8n workflow/);
});
test('summary', () => assert.equal(summarize([analyzeWorkflow(wf({ type: B + 'cron' }))]).willBreak, 1));
