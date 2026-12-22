// Runs each legacy node and its migrated version on a real n8n 2.x (which has both) and compares output.
// Usage: N8N_BIN=/path/to/node_modules/.bin/n8n node test/differential.mjs
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, openSync, closeSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { analyzeWorkflow } from '../src/engine.js';

const bin = process.env.N8N_BIN;
if (!bin) { console.error('Set N8N_BIN'); process.exit(2); }
const home = mkdtempSync(join(tmpdir(), 'n8n-diff-'));
mkdirSync(join(home, 'files'));
writeFileSync(join(home, 'files', 'a.txt'), 'hello');
const env = { ...process.env, N8N_USER_FOLDER: home, N8N_DIAGNOSTICS_ENABLED: 'false', N8N_RESTRICT_FILE_ACCESS_TO: join(home, 'files'), N8N_LOG_LEVEL: 'error', N8N_DEPRECATED_NODES_BLOCK: 'false', N8N_RUNNERS_BROKER_PORT: '5699' };
const run = (...a) => spawnSync(bin, a, { env, encoding: 'utf8', timeout: 120000, maxBuffer: 5e7 });

const seedItems = [
  { json: { id: 2, n: 'b', tags: ['x', 'y'], html: '<h1> Hi </h1><a href="/q">link</a><a href="/z">two</a>' } },
  { json: { id: 1, n: 'a', tags: ['z'], html: '<h1>Yo</h1>' } },
  { json: { id: 2, n: 'b', tags: ['x', 'y'], html: '<h1> Hi </h1><a href="/q">link</a><a href="/z">two</a>' } },
];
const base = 'n8n-nodes-base.';
const cases = {
  'function: map and mutate': [base + 'function', 1, { functionCode: 'for (const i of items) { i.json.sum = i.json.id + 1; }\nreturn items;' }],
  'function: implicit global': [base + 'function', 1, { functionCode: 'total = 0;\nfor (const i of items) total += i.json.id;\nreturn [{ json: { total } }];' }],
  'function: $node, $json and $item': [base + 'function', 1, { functionCode: 'return [{ json: { a: $node["Seed"].json.id, b: $json.n, c: $item(1).$json.n } }];' }],
  'function: static data': [base + 'function', 1, { functionCode: 'const s = getWorkflowStaticData("global"); s.k = (s.k || 0) + 1; return [{ json: { k: s.k } }];' }],
  'function: await and comment on last line': [base + 'function', 1, { functionCode: 'await Promise.resolve();\nreturn items; // done' }],
  'functionItem: mutate': [base + 'functionItem', 1, { functionCode: 'item.up = item.n.toUpperCase();\nreturn item;' }],
  'functionItem: new object, last-line comment': [base + 'functionItem', 1, { functionCode: 'return { v: item.id * 2, prev: $json.n }; // ok' }],
  'htmlExtract: text and attribute array': [base + 'htmlExtract', 1, { dataPropertyName: 'html', extractionValues: { values: [{ key: 't', cssSelector: 'h1' }, { key: 'l', cssSelector: 'a', returnValue: 'attribute', attribute: 'href', returnArray: true }] }, options: {} }],
  'htmlExtract: trim off': [base + 'htmlExtract', 1, { dataPropertyName: 'html', extractionValues: { values: [{ key: 't', cssSelector: 'h1' }] }, options: { trimValues: false } }],
  'readBinaryFiles': [base + 'readBinaryFiles', 1, { fileSelector: join(home, 'files', '*.txt'), dataPropertyName: 'doc' }, true],
  'itemLists: split out': [base + 'itemLists', 3, { fieldToSplitOut: 'tags', options: {} }],
  'itemLists: split out + other fields': [base + 'itemLists', 3.1, { fieldToSplitOut: 'tags', include: 'selectedOtherFields', fieldsToInclude: 'n', options: { destinationFieldName: 'tag' } }],
  'itemLists: aggregate fields': [base + 'itemLists', 3, { operation: 'concatenateItems', fieldsToAggregate: { fieldToAggregate: [{ fieldToAggregate: 'n' }] }, options: {} }],
  'itemLists: aggregate all': [base + 'itemLists', 3.1, { operation: 'concatenateItems', aggregate: 'aggregateAllItemData', destinationFieldName: 'rows', options: {} }],
  'itemLists: limit': [base + 'itemLists', 3, { operation: 'limit', maxItems: 2, keep: 'lastItems' }],
  'itemLists: limit v1': [base + 'itemLists', 1, { operation: 'limit', maxItems: 2 }],
  'itemLists: remove duplicates': [base + 'itemLists', 3, { operation: 'removeDuplicates', compare: 'selectedFields', fieldsToCompare: 'id', options: {} }],
  'itemLists: sort': [base + 'itemLists', 3, { operation: 'sort', sortFieldsUi: { sortField: [{ fieldName: 'id' }] }, options: {} }],
  'itemLists: summarize': [base + 'itemLists', 3, { operation: 'summarize', fieldsToSummarize: { values: [{ aggregation: 'sum', field: 'id' }] }, fieldsToSplitBy: 'n', options: {} }],
};

function execute(wf) {
  const file = join(home, `${wf.id}.json`);
  writeFileSync(file, JSON.stringify(wf));
  const imp = run('import:workflow', `--input=${file}`);
  if (imp.status) throw new Error(`import failed: ${imp.stderr || imp.stdout}`);
  // n8n exits before a pipe drains, so send stdout to a file.
  const outFile = join(home, `${wf.id}.out`);
  const fd = openSync(outFile, 'w');
  const ex = spawnSync(bin, ['execute', `--id=${wf.id}`, '--rawOutput'], { env: { ...env, N8N_LOG_LEVEL: 'info' }, encoding: 'utf8', timeout: 120000, stdio: ['ignore', fd, 'pipe'] });
  closeSync(fd);
  ex.stdout = readFileSync(outFile, 'utf8');
  const at = ex.stdout.search(/^\{$/m);
  let data;
  try { data = JSON.parse(ex.stdout.slice(at, ex.stdout.search(/^\}$/m) + 1)); } catch { throw new Error(`no output: ${(ex.stdout + ex.stderr).slice(0, 600)}`); }
  const r = data.data.resultData;
  if (r.error) throw new Error(r.error.message + ' ' + (r.error.description ?? ''));
  return r.runData.Target[0].data.main[0].map((i) => ({ json: i.json, binary: Object.keys(i.binary ?? {}) }));
}

let failed = 0; let n = 0;
const only = process.env.ONLY;
for (const [name, [type, typeVersion, parameters, binaryOnly]] of Object.entries(cases)) {
  if (only && !name.includes(only)) continue;
  n += 1;
  const wf = {
    id: `old${n}`, name, active: false, settings: {}, 
    nodes: [
      { id: 'm', name: 'Manual', type: base + 'manualTrigger', typeVersion: 1, position: [0, 0], parameters: {} },
      { id: 's', name: 'Seed', type: base + 'code', typeVersion: 2, position: [200, 0], parameters: { jsCode: `return ${JSON.stringify(seedItems)};` } },
      { id: 't', name: 'Target', type, typeVersion, position: [400, 0], parameters },
    ],
    connections: { Manual: { main: [[{ node: 'Seed', type: 'main', index: 0 }]] }, Seed: { main: [[{ node: 'Target', type: 'main', index: 0 }]] } },
  };
  try {
    const { migratedWorkflow } = analyzeWorkflow(wf);
    assert(migratedWorkflow, 'engine did not migrate it');
    const before = execute(wf);
    const after = execute({ ...migratedWorkflow, id: `new${n}` });
    // binaryOnly: the engine flags the JSON difference for review, so compare files only.
    const view = (r) => (binaryOnly ? r.map((x) => x.binary) : r);
    assert.deepEqual(view(after), view(before));
    console.log(`ok   ${name}`);
  } catch (e) { failed += 1; console.log(`FAIL ${name}\n     ${e.message.slice(0, 700)}`); }
}
console.log(`${n - failed}/${n} identical`);
process.exit(failed ? 1 : 0);
