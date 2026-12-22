// Runs OpenAI nodes on a real n8n against a local stand-in that enforces OpenAI's documented GPT-6 rules.
// Shows that a plain rename fails and the engine's version is accepted. No key and no OpenAI account needed.
// Usage: N8N_BIN=/path/to/node_modules/.bin/n8n node test/openai-requests.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyzeWorkflow } from '../src/engine.js';

const bin = process.env.N8N_BIN;
if (!bin) { console.error('Set N8N_BIN'); process.exit(2); }
let last;
const reject = (b, chat) => {
  if (!/^gpt-6/.test(b.model)) return null;
  const effort = chat ? b.reasoning_effort ?? 'medium' : b.reasoning?.effort ?? 'medium';
  if (chat && b.max_tokens !== undefined) return 'max_tokens';
  if (b.stop !== undefined) return 'stop';
  if (b.frequency_penalty || b.presence_penalty) return 'penalty';
  if (effort !== 'none' && (b.temperature !== undefined || b.top_p !== undefined)) return 'temperature/top_p';
  if (chat && effort !== 'none' && b.tools?.length) return 'tools';
  return null;
};
const server = createServer((req, res) => {
  let s = ''; req.on('data', (d) => { s += d; }); req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.method !== 'POST') { res.end('{"data":[]}'); return; }
    const b = JSON.parse(s); const chat = req.url.endsWith('/chat/completions');
    const bad = reject(b, chat); const { messages, input, ...rest } = b; last = { chat, bad, ...rest };
    if (bad) { res.statusCode = 400; res.end(JSON.stringify({ error: { message: `Unsupported: ${bad}`, type: 'invalid_request_error' } })); return; }
    const usage = { input_tokens: 1, output_tokens: 1, prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 };
    if (b.stream) {
      res.setHeader('content-type', 'text/event-stream');
      const ev = (o) => res.write(`${o.type ? `event: ${o.type}\n` : ''}data: ${JSON.stringify(o)}\n\n`);
      if (chat) {
        const chunk = (delta, finish_reason = null) => ({ id: 'c', object: 'chat.completion.chunk', created: 1, model: b.model, choices: [{ index: 0, delta, finish_reason }] });
        ev(chunk({ role: 'assistant', content: 'ok' })); ev(chunk({}, 'stop')); ev({ ...chunk({}), choices: [], usage }); res.end('data: [DONE]\n\n');
      } else {
        const item = { type: 'message', id: 'msg_1', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text: 'ok', annotations: [] }] };
        const response = { id: 'resp_1', object: 'response', created_at: 1, status: 'completed', model: b.model, error: null, output: [item], usage };
        ev({ type: 'response.created', response: { ...response, status: 'in_progress', output: [] } });
        ev({ type: 'response.output_item.added', output_index: 0, item: { ...item, content: [] } });
        ev({ type: 'response.output_text.delta', output_index: 0, content_index: 0, item_id: 'msg_1', delta: 'ok' });
        ev({ type: 'response.output_item.done', output_index: 0, item });
        ev({ type: 'response.completed', response }); res.end();
      }
      return;
    }
    res.end(JSON.stringify(chat
      ? { id: 'c', object: 'chat.completion', created: 1, model: b.model, choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'ok' } }], usage }
      : { id: 'resp_1', object: 'response', created_at: 1, status: 'completed', model: b.model, error: null, output: [{ type: 'message', id: 'msg_1', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text: 'ok', annotations: [] }] }], usage }));
  });
});
await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
const url = `http://127.0.0.1:${server.address().port}/v1`;

const home = mkdtempSync(join(tmpdir(), 'n8n-ai-'));
const env = { ...process.env, N8N_USER_FOLDER: home, N8N_DIAGNOSTICS_ENABLED: 'false', N8N_LOG_LEVEL: 'error', N8N_RUNNERS_BROKER_PORT: '5698', N8N_ENCRYPTION_KEY: 'test' };
const run = (...a) => new Promise((ok) => { const p = spawn(bin, a, { env }); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); p.on('close', (code) => ok({ code, out })); });
const cred = { openAiApi: { id: 'cred1', name: 'stub' } };
writeFileSync(join(home, 'c.json'), JSON.stringify([{ id: 'cred1', name: 'stub', type: 'openAiApi', data: { apiKey: 'sk-stub', url } }]));
const c = await run('import:credentials', `--input=${join(home, 'c.json')}`);
if (c.code) { console.error(c.out); process.exit(2); }

const L = '@n8n/n8n-nodes-langchain.';
const B = 'n8n-nodes-base.';
const rl = (value) => ({ __rl: true, mode: 'list', value, cachedResultName: value });
const all = { temperature: 0.2, topP: 0.9, maxTokens: 500, frequencyPenalty: 0.4, presencePenalty: 0.3 };
const link = (name, type) => ({ [type]: [[{ node: name, type, index: 0 }]] });
const chain = (typeVersion, parameters) => ({ nodes: [
  { name: 'Target', type: L + 'chainLlm', typeVersion: 1.5, parameters: { promptType: 'define', text: 'hi' } },
  { name: 'Model', type: L + 'lmChatOpenAi', typeVersion, parameters, credentials: cred }], connections: { Model: link('Target', 'ai_languageModel') } });
const agent = (typeVersion, parameters) => ({ nodes: [
  { name: 'Target', type: L + 'agent', typeVersion: 1.7, parameters: { promptType: 'define', text: 'hi', options: {} } },
  { name: 'Model', type: L + 'lmChatOpenAi', typeVersion, parameters, credentials: cred },
  { name: 'Calc', type: L + 'toolCalculator', typeVersion: 1, parameters: {} }], connections: { Model: link('Target', 'ai_languageModel'), Calc: link('Target', 'ai_tool') } });
const direct = (typeVersion, parameters) => ({ nodes: [{ name: 'Target', type: L + 'openAi', typeVersion, parameters, credentials: cred }], connections: {} });
const cases = {
  'chat model 1.2, all settings': chain(1.2, { model: rl('gpt-4o-mini'), options: all }),
  'chat model 1.2, no settings': chain(1.2, { model: rl('gpt-4o'), options: {} }),
  'chat model 1, plain model name': chain(1, { model: 'gpt-4.1', options: { temperature: 0, maxTokens: 50 } }),
  'chat model 1.3 Responses, all settings': chain(1.3, { model: rl('gpt-4.1-mini'), options: all }),
  'chat model 1.3, Responses off': chain(1.3, { model: rl('gpt-4.1-mini'), responsesApiEnabled: false, options: all }),
  'agent with a tool, 1.2': agent(1.2, { model: rl('gpt-4o'), options: { temperature: 0 } }),
  'agent with a tool, 1.3': agent(1.3, { model: rl('gpt-4o'), options: { temperature: 0 } }),
  'gpt-5-mini agent, 1.3': agent(1.3, { model: rl('gpt-5-mini'), options: { reasoningEffort: 'low' } }),
  'OpenAI node 1.8 message': direct(1.8, { modelId: rl('gpt-4o'), messages: { values: [{ content: 'hi' }] }, options: { temperature: 0.3, topP: 0.8, maxTokens: 200, frequency_penalty: 0.2 } }),
  'OpenAI node 2 response': direct(2, { modelId: rl('gpt-4o'), responses: { values: [{ content: 'hi' }] }, builtInTools: {}, options: { temperature: 0.3, topP: 0.8, maxTokens: 200 } }),
};
async function send(wf, id) {
  const nodes = [{ name: 'Manual', type: B + 'manualTrigger', typeVersion: 1, parameters: {} }, ...wf.nodes].map((n, i) => ({ id: `${i}`, position: [i * 200, 0], ...n }));
  const file = join(home, `${id}.json`);
  writeFileSync(file, JSON.stringify({ id, name: id, active: false, settings: {}, nodes, connections: { ...wf.connections, Manual: { main: [[{ node: 'Target', type: 'main', index: 0 }]] } } }));
  const i = await run('import:workflow', `--input=${file}`); if (i.code) throw new Error(i.out);
  last = undefined;
  const r = await run('execute', `--id=${id}`);
  return { ...last, ran: r.code === 0, log: r.out };
}
let failed = 0; let n = 0;
for (const [name, wf] of Object.entries(cases)) {
  n += 1;
  const { migratedWorkflow } = analyzeWorkflow({ name, ...wf });
  const before = await send(wf, `a${n}`);
  const renamed = JSON.parse(JSON.stringify(wf).replaceAll(/"(gpt-4[^"]*|gpt-5-mini)"/g, '"gpt-6-luna"'));
  const rename = await send(renamed, `b${n}`);
  const after = migratedWorkflow ? await send(migratedWorkflow, `c${n}`) : {};
  const ok = before.ran && !before.bad && before.model && after.ran && after.model?.startsWith('gpt-6') && !after.bad;
  if (!ok) failed += 1;
  const { log, ran, bad, chat, tools, ...sent } = after;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}\n     rename only: ${rename.bad ? `rejected (${rename.bad})` : rename.model ? 'accepted' : 'no request'}\n     engine: ${bad ? `rejected (${bad})` : 'accepted'} ${JSON.stringify(sent)}${tools?.length ? ` +${tools.length} tool` : ''}`);
  if (!ok) console.log((before.ran ? '' : `before: ${before.log}`).slice(0, 700), (after.log ?? '').slice(0, 900));
}
console.log(`${n - failed}/${n} accepted`);
server.close();
process.exit(failed ? 1 : 0);
