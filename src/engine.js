// n8n Upgrade Doctor engine. No dependencies; runs in Node and in the browser.
// Facts (removed node types, version cut-offs) come from diffing the published n8n 2.x and 3.x packages.
// scripts/check-drift.mjs re-verifies them against npm.

const B = 'n8n-nodes-base.';
const L = '@n8n/n8n-nodes-langchain.';

/** Node types that exist in the last 2.x packages but not in 3.x -> suggested replacement. */
export const REMOVED_IN_V3 = {
  [B + 'function']: 'Code node, "Run Once for All Items"',
  [B + 'functionItem']: 'Code node, "Run Once for Each Item"',
  [B + 'itemLists']: 'Split Out, Aggregate, Sort, Limit, Remove Duplicates or Summarize',
  [B + 'cron']: 'Schedule Trigger',
  [B + 'interval']: 'Schedule Trigger',
  [B + 'htmlExtract']: 'HTML node, "Extract HTML Content"',
  [B + 'iCal']: 'Convert to File, "Convert to ICS"',
  [B + 'moveBinaryData']: 'Convert to File, or Extract from File',
  [B + 'readBinaryFile']: 'Read/Write Files from Disk',
  [B + 'readBinaryFiles']: 'Read/Write Files from Disk',
  [B + 'writeBinaryFile']: 'Read/Write Files from Disk',
  [B + 'readPDF']: 'Extract from File, "Extract From PDF"',
  [B + 'workflowTrigger']: 'n8n Trigger',
  [B + 'openAi']: 'the current OpenAI node',
  [B + 'orbit']: null,
  [B + 'aiTransform']: 'Code node (copy the generated code across while still on 2.x)',
  [L + 'openAiAssistant']: 'OpenAI node, Assistant resource',
  [L + 'code']: null,
  [L + 'lmOpenAi']: 'OpenAI Chat Model',
  [L + 'toolHttpRequest']: 'HTTP Request node connected to the AI Agent as a tool',
  [L + 'toolSerpApi']: 'HTTP Request tool calling the SerpApi REST API',
  [L + 'manualChatTrigger']: 'Chat Trigger',
  [L + 'memoryChatRetriever']: 'Chat Memory Manager',
  [L + 'memoryMotorhead']: 'another supported memory node, such as Postgres or Redis Chat Memory',
  [L + 'memoryZep']: 'another supported memory node, such as Postgres or Redis Chat Memory',
  [L + 'documentBinaryInputLoader']: 'Default Data Loader',
  [L + 'documentJsonInputLoader']: 'Default Data Loader',
  [L + 'documentGithubLoader']: 'GitHub node followed by Default Data Loader',
  [L + 'vectorStoreInMemoryInsert']: 'Simple Vector Store, Insert mode',
  [L + 'vectorStoreInMemoryLoad']: 'Simple Vector Store, Retrieve mode',
  [L + 'vectorStorePineconeInsert']: 'Pinecone Vector Store, Insert mode',
  [L + 'vectorStorePineconeLoad']: 'Pinecone Vector Store, Retrieve mode',
  [L + 'vectorStoreSupabaseInsert']: 'Supabase Vector Store, Insert mode',
  [L + 'vectorStoreSupabaseLoad']: 'Supabase Vector Store, Retrieve mode',
  [L + 'vectorStoreZep']: 'another supported vector store',
  [L + 'vectorStoreZepInsert']: 'another supported vector store',
  [L + 'vectorStoreZepLoad']: 'another supported vector store',
};

/** Already gone in 2.0; matters to anyone still on 1.x. */
export const REMOVED_IN_V2 = {
  [B + 'start']: 'Manual Trigger, or Execute Workflow Trigger for sub-workflows',
  [B + 'spontit']: null,
  [B + 'crowdDev']: null,
  [B + 'kitemaker']: null,
  [B + 'automizy']: null,
};

// OpenAI models with a shutdown date, from https://developers.openai.com/api/docs/deprecations (read 22 December 2026).
// Only models that OpenAI lists by name belong here. Fine-tuned versions follow their base model.
const JAN = '14 January 2027';
const DEC = '11 December 2026';
const OCT = '23 October 2026';
const SEP = '28 September 2026';
export const RETIRED_MODELS = Object.fromEntries([
  [JAN, 'gpt-6-luna', ['gpt-4o', 'gpt-4o-2024-08-06', 'gpt-4o-2024-11-20', 'gpt-4o-mini', 'gpt-4o-mini-2024-07-18', 'gpt-4.1', 'gpt-4.1-2025-04-14', 'gpt-4.1-mini', 'gpt-4.1-mini-2025-04-14']],
  [DEC, 'gpt-6.2-sol', ['gpt-5', 'gpt-5-2025-08-07', 'o3', 'o3-2025-04-16']],
  [DEC, 'gpt-6.1-terra', ['gpt-5-mini', 'gpt-5-mini-2025-08-07']],
  [DEC, 'gpt-6-luna', ['gpt-5-nano', 'gpt-5-nano-2025-08-07']],
  [DEC, 'gpt-6.2-sol in pro mode', ['gpt-5-pro', 'gpt-5-pro-2025-10-06', 'o3-pro', 'o3-pro-2025-06-10']],
  [OCT, 'gpt-5.6-terra', ['gpt-3.5-turbo', 'gpt-3.5-turbo-0125', 'o4-mini', 'o4-mini-2025-04-16']],
  [OCT, 'gpt-5.6-sol', ['gpt-4', 'gpt-4-0613', 'gpt-4-1106-preview', 'gpt-4-turbo', 'gpt-4-turbo-2024-04-09', 'gpt-4o-2024-05-13', 'o1', 'o1-2024-12-17', 'o3-mini', 'o3-mini-2025-01-31']],
  [OCT, 'gpt-5.6-luna', ['gpt-4.1-nano', 'gpt-4.1-nano-2025-04-14']],
  [SEP, 'gpt-5.6-terra', ['gpt-3.5-turbo-1106', 'gpt-3.5-turbo-instruct']],
].flatMap(([date, replacement, ids]) => ids.map((id) => [id, { date, replacement }])));

const AGENT_MODES = {
  conversationalAgent: 'Conversational Agent',
  openAiFunctionsAgent: 'OpenAI Functions Agent',
  planAndExecuteAgent: 'Plan and Execute Agent',
  reActAgent: 'ReAct Agent',
  sqlAgent: 'SQL Agent',
};

const clone = (v) => JSON.parse(JSON.stringify(v));
const isExpr = (v) => typeof v === 'string' && v.startsWith('=');
const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const uses = (code, name) => new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}\\b`).test(code);

// ---------------------------------------------------------------- fixers
// Each returns { type, typeVersion, parameters, notes[], review } or { manual: reason }.
// review:true means the result needs a human check because behaviour can differ.

function portCode(code) {
  const blocked = ['getNodeParameter', 'getBinaryDataAsync', 'setBinaryDataAsync', 'getBinaryData', 'setBinaryData', 'helpers', '$getPairedItem', '$evaluateExpression']
    .filter((n) => uses(code, n));
  if (blocked.length) return { manual: `Uses ${blocked.join(', ')}, which the Code node does not provide in the same form. Rewrite this part by hand.` };
  const notes = [];
  if (uses(code, '$env')) notes.push('Reads $env. Code nodes cannot read environment variables by default since n8n 2.0.');
  if (uses(code, 'require')) notes.push('Uses require(). Allow the module with NODE_FUNCTION_ALLOW_BUILTIN or NODE_FUNCTION_ALLOW_EXTERNAL on the task runner.');
  return { code: code.replace(/(?<![\w$.])getWorkflowStaticData\b/g, '$getWorkflowStaticData'), notes };
}

function fixFunction(node) {
  const src = node.parameters?.functionCode;
  if (typeof src !== 'string') return { manual: 'The node has no saved code; it relied on the default example.' };
  if (isExpr(src)) return { manual: 'The code is set by an expression.' };
  const p = portCode(src);
  if (p.manual) return p;
  return { type: B + 'code', typeVersion: 2, parameters: { jsCode: p.code }, notes: p.notes, review: p.notes.length > 0 };
}

function fixFunctionItem(node) {
  const src = node.parameters?.functionCode;
  if (typeof src !== 'string') return { manual: 'The node has no saved code; it relied on the default example.' };
  if (isExpr(src)) return { manual: 'The code is set by an expression.' };
  const p = portCode(src);
  if (p.manual) return p;
  // The old node exposed `item` as plain JSON and returned JSON. Keep that contract.
  const jsCode = `const migrated = await (async function (item) {\n${p.code}\n})(JSON.parse(JSON.stringify($input.item.json)));\n`
    + `if (migrated === undefined) throw new Error('No data got returned. Always return an object.');\n`
    + `const out = { json: migrated };\nif ($input.item.binary) out.binary = $input.item.binary;\nreturn out;`;
  return { type: B + 'code', typeVersion: 2, parameters: { mode: 'runOnceForEachItem', jsCode }, notes: p.notes, review: p.notes.length > 0 };
}

const schedule = (interval, notes = [], review = false) => ({ type: B + 'scheduleTrigger', typeVersion: 1.2, parameters: { rule: { interval } }, notes, review });

function fixCron(node) {
  const items = node.parameters?.triggerTimes?.item;
  if (!Array.isArray(items) || !items.length) return { manual: 'No trigger times are configured, so this trigger never fired.' };
  if (JSON.stringify(items).includes('"=')) return { manual: 'A trigger time is set by an expression.' };
  const out = [];
  for (const t of items) {
    const mode = t.mode ?? 'everyDay';
    const triggerAtMinute = t.minute ?? 0;
    const triggerAtHour = t.hour ?? 14;
    if (mode === 'everyMinute') out.push({ field: 'minutes', minutesInterval: 1 });
    else if (mode === 'everyHour') out.push({ field: 'hours', triggerAtMinute });
    else if (mode === 'everyDay') out.push({ triggerAtHour, triggerAtMinute });
    else if (mode === 'everyWeek') out.push({ field: 'weeks', triggerAtDay: [Number(t.weekday ?? 1)], triggerAtHour, triggerAtMinute });
    else if (mode === 'everyMonth') out.push({ field: 'months', triggerAtDayOfMonth: t.dayOfMonth ?? 1, triggerAtHour, triggerAtMinute });
    else if (mode === 'everyX') {
      const v = t.value ?? 2;
      const unit = t.unit ?? 'hours';
      if (!Number.isInteger(v) || v < 1 || v > (unit === 'minutes' ? 59 : 23)) return { manual: `"Every ${v} ${unit}" is outside the range a schedule can express.` };
      out.push({ field: 'cronExpression', expression: unit === 'minutes' ? `*/${v} * * * *` : `0 */${v} * * *` });
    } else if (mode === 'custom') out.push({ field: 'cronExpression', expression: String(t.cronExpression ?? '* * * * * *').trim() });
    else return { manual: `Unknown mode "${mode}".` };
  }
  return schedule(out);
}

function fixInterval(node) {
  let v = node.parameters?.interval ?? 1;
  let unit = node.parameters?.unit ?? 'seconds';
  if (!Number.isInteger(v) || v < 1) return { manual: 'The interval is not a whole positive number.' };
  if (unit === 'seconds' && v > 59 && v % 60 === 0) { v /= 60; unit = 'minutes'; }
  if (unit === 'minutes' && v > 59 && v % 60 === 0) { v /= 60; unit = 'hours'; }
  if (unit === 'hours' && v > 23 && v % 24 === 0) { v /= 24; unit = 'days'; }
  const max = { seconds: 59, minutes: 59, hours: 23, days: 31 }[unit];
  if (!max || v > max) return { manual: `Every ${v} ${unit} has no direct Schedule Trigger equivalent. Pick the nearest interval.` };
  return schedule([{ field: unit, [`${unit}Interval`]: v }], ['Interval counted from activation. Schedule Trigger runs on clock boundaries, so run times shift.'], true);
}

function fixHtmlExtract(node) {
  const p = clone(node.parameters ?? {});
  // The old node trimmed unless told otherwise; the new one only trims when the option is set.
  return { type: B + 'html', typeVersion: 1, parameters: { ...p, operation: 'extractHtmlContent', options: { trimValues: true, ...(p.options ?? {}) } }, notes: [] };
}

const PATH_NOTE = 'File access is limited to ~/.n8n-files by default since n8n 2.0. Set N8N_RESTRICT_FILE_ACCESS_TO if the path is elsewhere.';
const fixRead = (key, extra) => (node) => {
  const p = node.parameters ?? {};
  return {
    type: B + 'readWriteFile', typeVersion: 1,
    parameters: { operation: 'read', fileSelector: p[key] ?? '', options: p.dataPropertyName && p.dataPropertyName !== 'data' ? { dataPropertyName: p.dataPropertyName } : {} },
    notes: [...extra, PATH_NOTE], review: true,
  };
};
const fixReadFile = fixRead('filePath', ['The new node outputs file details as JSON instead of passing the input JSON through. Check nodes that read earlier fields.']);
// The old node read the selector once per run, not once per input item.
const fixReadFiles = (node) => ({ ...fixRead('fileSelector', [])(node), node: { executeOnce: true } });

function fixWriteFile(node) {
  const p = node.parameters ?? {};
  return {
    type: B + 'readWriteFile', typeVersion: 1,
    parameters: { operation: 'write', fileName: p.fileName ?? '', dataPropertyName: p.dataPropertyName ?? 'data', options: clone(p.options ?? {}) },
    notes: [PATH_NOTE], review: true,
  };
}

function fixReadPdf(node) {
  const p = node.parameters ?? {};
  return {
    type: B + 'extractFromFile', typeVersion: 1,
    parameters: defined({
      operation: 'pdf',
      binaryPropertyName: p.binaryPropertyName ?? 'data',
      options: defined({ keepSource: 'binary', password: p.encrypted ? p.password : undefined }),
    }),
    notes: [],
  };
}

const ITEM_LIST_OPS = {
  splitOutItems: 'splitOut', concatenateItems: 'aggregate', limit: 'limit', removeDuplicates: 'removeDuplicates', sort: 'sort', summarize: 'summarize',
};
function fixItemLists(node) {
  const { resource, operation = 'splitOutItems', ...rest } = clone(node.parameters ?? {});
  const target = ITEM_LIST_OPS[operation];
  if (!target) return { manual: `Unknown operation "${operation}".` };
  if ((node.typeVersion ?? 1) < 3 && operation !== 'limit') return { manual: `Item Lists before version 3 stored "${operation}" settings differently. Rebuild it with the ${target} node.` };
  return { type: B + target, typeVersion: 1, parameters: rest, notes: [] };
}

const fixWorkflowTrigger = (node) => ({ type: B + 'n8nTrigger', typeVersion: 1, parameters: clone(node.parameters ?? {}), notes: [] });

/** Keys are node types. Only conversions covered by test/differential.mjs or by exact parameter parity belong here. */
export const FIXERS = {
  [B + 'function']: fixFunction,
  [B + 'functionItem']: fixFunctionItem,
  [B + 'cron']: fixCron,
  [B + 'interval']: fixInterval,
  [B + 'htmlExtract']: fixHtmlExtract,
  [B + 'readBinaryFile']: fixReadFile,
  [B + 'readBinaryFiles']: fixReadFiles,
  [B + 'writeBinaryFile']: fixWriteFile,
  [B + 'readPDF']: fixReadPdf,
  [B + 'itemLists']: fixItemLists,
  [B + 'workflowTrigger']: fixWorkflowTrigger,
};

// ---------------------------------------------------------------- OpenAI model shutdowns

const CHAT = L + 'lmChatOpenAi';
const OPENAI = L + 'openAi';
const official = (url) => !url || String(url).startsWith('https://api.openai.com');
const fineTuneBase = (id) => (id.startsWith('ft:') ? id.split(':')[1] : null);
const lookup = (id) => {
  if (typeof id !== 'string') return null;
  const base = fineTuneBase(id);
  const key = base ?? id;
  return Object.hasOwn(RETIRED_MODELS, key) ? { ...RETIRED_MODELS[key], fineTuned: Boolean(base) } : null;
};
const ANSWERS = 'The new model writes differently. Compare a few real answers before you switch it on.';

/** Moves a chat node to a model that rejects some GPT-4 settings. Works on `p` in place; returns { notes } or { manual }. */
function moveChatModel(node, p, to, date) {
  const responses = Number(node.typeVersion ?? 1) >= 1.3 && p.responsesApiEnabled !== false;
  const o = p.options ?? {};
  let extra = {};
  if (o.extraBody !== undefined && o.extraBody !== '') {
    try { extra = typeof o.extraBody === 'string' ? JSON.parse(o.extraBody) : clone(o.extraBody); } catch { return { manual: 'Extra Body is set by an expression or is not valid JSON, so the new settings cannot be merged into it.' }; }
    if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return { manual: 'Extra Body is not a JSON object.' };
    if (extra.stop !== undefined) return { manual: `Extra Body sets stop, which ${to} does not accept.` };
  }
  if (isExpr(p.responsesApiEnabled)) return { manual: 'Use Responses API is set by an expression.' };
  // GPT-4 models never reasoned, so keep that. GPT-5 and o3 did, so keep their effort.
  const reasoned = date === DEC;
  if (reasoned && !responses) return { manual: `This node uses Chat Completions, where ${to} accepts tools only with reasoning off. Turn on Use Responses API (node version 1.3), then choose the model.` };
  if (isExpr(o.reasoningEffort) || isExpr(o.maxTokens)) return { manual: 'A model setting is set by an expression.' };
  const effort = reasoned ? o.reasoningEffort ?? 'medium' : 'none';
  const notes = [];
  const drop = (key, label) => { if (o[key]) notes.push(`Removed ${label}, which ${to} does not accept.`); delete o[key]; };
  drop('frequencyPenalty', 'Frequency Penalty');
  drop('presencePenalty', 'Presence Penalty');
  if (reasoned) { drop('temperature', 'Sampling Temperature'); drop('topP', 'Top P'); drop('topLogprobs', 'Top Logprobs'); }
  delete o.reasoningEffort;
  if (responses) extra.reasoning = { ...extra.reasoning, effort };
  else {
    extra.reasoning_effort = effort;
    const max = extra.max_tokens ?? (o.maxTokens > 0 ? o.maxTokens : undefined);
    delete extra.max_tokens;
    delete o.maxTokens;
    if (max !== undefined) extra.max_completion_tokens = max;
  }
  o.extraBody = JSON.stringify(extra);
  p.options = o;
  notes.push('Uses the Extra Body option, which needs n8n 2.34 or later. Update n8n before you import this.');
  return { notes };
}

function checkOpenAi(node, connectedTools) {
  const p = node.parameters ?? {};
  const v = Number(node.typeVersion ?? 1);
  const out = (rule, message, action, r = {}, severity = 'breaking') => ({ rule, severity, target: 'OpenAI', message, action, fix: r.fix ?? 'manual', notes: r.notes ?? [] });

  if (node.type === OPENAI && v < 2 && p.resource === 'assistant') return out('openai-assistants', 'OpenAI shut down the Assistants API on 26 August 2026.', 'Rebuild it with an AI Agent, or the OpenAI node, "Message a Model".');

  if (node.type === B + 'httpRequest' || node.type === B + 'code') {
    const text = JSON.stringify(p);
    if (!text.includes('api.openai.com')) return null;
    const hit = Object.keys(RETIRED_MODELS).find((id) => new RegExp(`["'\`\\\\]${id.replace(/\./g, '\\.')}["'\`\\\\]`).test(text));
    if (!hit) return null;
    const m = RETIRED_MODELS[hit];
    return out('openai-model-shutdown', `Calls ${hit}. OpenAI's shutdown date for it is ${m.date}.`, `Change the model to ${m.replacement} and check the other settings against OpenAI's guide.`);
  }

  const chat = node.type === CHAT;
  if (!chat && node.type !== OPENAI) return null;
  if (chat && !official(p.options?.baseURL)) return null; // someone else's server decides which models it keeps
  const field = chat ? 'model' : 'modelId';
  const raw = p[field];
  const id = raw && typeof raw === 'object' ? raw.value : raw;
  if (chat && (id === undefined || id === '')) return out('openai-model-default', 'No model is saved, so this node uses the default of your n8n version. Older defaults have been shut down by OpenAI.', 'Open the node and choose a current model.', {}, 'review');
  if (isExpr(id)) {
    const hit = Object.keys(RETIRED_MODELS).find((k) => new RegExp(`(?<![\\w.-])${k.replace(/\./g, '\\.')}(?![\\w.-])`).test(id));
    return hit ? out('openai-model-shutdown', `The model expression can choose ${hit}. OpenAI's shutdown date for it is ${RETIRED_MODELS[hit].date}.`, `Change it to ${RETIRED_MODELS[hit].replacement}.`) : null;
  }
  const m = lookup(id);
  if (!m) return null;
  const message = `Uses ${id}. OpenAI's shutdown date for ${m.fineTuned ? 'its base model' : 'it'} is ${m.date}.`;
  const action = `Replace with ${m.replacement}.`;
  const manual = (note) => out('openai-model-shutdown', message, action, { notes: note ? [note] : [] });
  if (m.fineTuned) return manual('This is your own fine-tuned model. It has no direct replacement, so test the new model with your prompts.');
  if (![JAN, DEC].includes(m.date) || m.replacement.includes(' ')) return manual();

  const next = clone(p);
  let r;
  if (chat) r = moveChatModel(node, next, m.replacement, m.date);
  else {
    if ((p.resource ?? 'text') !== 'text') return manual('For images, raise the token limit too: the new model spends part of it on reasoning.');
    const o = next.options ?? {};
    const notes = [];
    const drop = (key, label) => { if (o[key] !== undefined) notes.push(`Removed ${label}, which ${m.replacement} does not accept here.`); delete o[key]; };
    if (v < 2) {
      if (connectedTools) return manual(`This node version uses Chat Completions, where ${m.replacement} accepts tools only with reasoning off. Recreate the node (version 2) and reconnect the tools.`);
      drop('temperature', 'Output Randomness (Temperature)'); drop('topP', 'Output Randomness (Top P)'); drop('frequency_penalty', 'Frequency Penalty'); drop('presence_penalty', 'Presence Penalty');
    } else {
      drop('temperature', 'Output Randomness (Temperature)'); drop('topP', 'Output Randomness (Top P)'); drop('topLogprobs', 'Top Logprobs');
      if (m.date === JAN) o.reasoning = { reasoningOptions: { effort: 'low', summary: 'none' } };
    }
    if (o.maxTokens !== undefined) notes.push('The token limit now includes reasoning. Raise it if answers come back cut off or empty.');
    if (Object.keys(o).length || next.options) next.options = o;
    r = { notes };
  }
  if (r.manual) return manual(r.manual);
  next[field] = raw && typeof raw === 'object' ? { ...defined({ ...raw, cachedResultName: undefined, cachedResultUrl: undefined }), mode: 'id', value: m.replacement } : m.replacement;
  node.parameters = next;
  return out('openai-model-shutdown', message, action, { fix: 'auto-review', notes: [...r.notes, ANSWERS] });
}

// ---------------------------------------------------------------- checks for nodes that still exist

function checkNode(node) {
  const f = [];
  const add = (rule, severity, message, action, target = '3.0') => f.push({ rule, severity, message, action, target });
  const v = Number(node.typeVersion ?? 1);
  const p = node.parameters ?? {};
  const t = node.type;

  if (t === L + 'agent') {
    const mode = typeof p.agent === 'string' ? p.agent : v <= 1.5 ? 'conversationalAgent' : 'toolsAgent';
    if (AGENT_MODES[mode]) add('agent-mode-removed', 'breaking', `The ${AGENT_MODES[mode]} mode was removed.`, 'Replace it with a current AI Agent and reconnect its tools.');
  }
  if (t === B + 'editImage' && v < 2) add('edit-image-version', 'breaking', `Edit Image version ${v} was removed.`, 'Recreate the node (version 2) and compare the output image.');
  if (t === B + 'executeWorkflow' && ['localFile', 'url'].includes(p.source)) add('subworkflow-source', 'breaking', 'Loading a sub-workflow from a file or URL was removed.', 'Save the sub-workflow in n8n and use the Database source.');
  if (t === B + 'gmailTrigger' && v < 1.4) add('gmail-trigger-behaviour', 'review', 'Gmail Trigger now skips drafts and applies Max Emails per Poll to every poll.', 'Check the poll limit; turn on Include Drafts if you need them.');
  if (t === B + 'slackTrigger') add('slack-signing-secret', 'review', 'Slack Trigger needs a Signing Secret on its credential, or it stops receiving events.', "Add the Signing Secret from your Slack app's Basic Information page, then republish.");
  if (t === B + 'compression') add('compression-limits', 'review', 'Default limits fell to 256 MiB and 1,000 files per archive.', 'Raise the N8N_COMPRESSION_NODE_MAX_* variables if you unpack larger archives.');
  if (node.alwaysOutputData && [B + 'if', B + 'switch', B + 'compareDatasets'].includes(t)) add('always-output-data', 'review', 'Always Output Data now emits an empty item only when every output is empty.', 'Check branches that relied on that empty item.');
  if ([B + 'executeCommand', B + 'localFileTrigger'].includes(t)) add('disabled-by-default', 'breaking', 'This node is disabled by default since 2.0.', 'Remove it from NODES_EXCLUDE only if you accept the security risk.', '2.0');

  if (t === B + 'code') {
    if (p.language === 'python') add('pyodide-python', 'breaking', 'Pyodide Python was removed in 2.0.', 'Move to native Python: use _items or _item and bracket access.', '2.0');
    const code = String(p.jsCode ?? '');
    if (uses(code, '$env')) add('code-env-access', 'breaking', 'This Code node reads $env, which is blocked by default.', 'Move secrets to credentials, or set N8N_BLOCK_ENV_ACCESS_IN_NODE=false.', '2.0');
    if (uses(code, '$evaluateExpression')) add('evaluate-expression', 'breaking', '$evaluateExpression() no longer works in the Code node.', 'Evaluate it in an Edit Fields node first.');
  }
  // $getPairedItem was removed everywhere, including inside {{ }} expressions.
  if (/\$getPairedItem\b/.test(JSON.stringify(p))) add('get-paired-item', 'breaking', '$getPairedItem was removed.', "Use $('Node name').item or .itemMatching(index).");
  return f;
}

// ---------------------------------------------------------------- public API

/** Accepts a workflow, an array, an API page ({data:[]}) or {workflows:[]}, as an object or a JSON string. */
export function parseWorkflows(input) {
  const v = typeof input === 'string' ? JSON.parse(input) : input;
  const list = Array.isArray(v) ? v : Array.isArray(v?.workflows) ? v.workflows : Array.isArray(v?.data) ? v.data : [v];
  const ok = list.filter((w) => w && Array.isArray(w.nodes));
  if (!ok.length) throw new Error('No n8n workflow found. Expected JSON with a "nodes" list.');
  return ok;
}

export function analyzeWorkflow(workflow, { fix = true } = {}) {
  const migrated = clone(workflow);
  const findings = [];
  const withTools = new Set(Object.values(workflow.connections ?? {}).flatMap((c) => (c?.ai_tool ?? []).flat()).map((c) => c?.node));
  for (const node of migrated.nodes) {
    const base = { node: node.name, nodeType: node.type, disabled: Boolean(node.disabled) };
    const inV2 = Object.hasOwn(REMOVED_IN_V2, node.type);
    if (inV2 || Object.hasOwn(REMOVED_IN_V3, node.type)) {
      const target = inV2 ? '2.0' : '3.0';
      const replacement = (inV2 ? REMOVED_IN_V2 : REMOVED_IN_V3)[node.type];
      const finding = {
        ...base, rule: 'removed-node', severity: 'breaking', target,
        message: `This node was removed in n8n ${target}. The workflow fails when it runs.`,
        action: replacement ? `Replace with ${replacement}.` : 'No direct replacement. Rebuild this step.',
        fix: 'manual', notes: [],
      };
      const r = FIXERS[node.type]?.(node);
      if (r?.manual) finding.notes.push(r.manual);
      else if (r) {
        finding.fix = r.review ? 'auto-review' : 'auto';
        finding.notes = r.notes;
        node.type = r.type;
        node.typeVersion = r.typeVersion;
        node.parameters = r.parameters;
        Object.assign(node, r.node);
      }
      findings.push(finding);
      continue;
    }
    for (const c of checkNode(node)) findings.push({ ...base, ...c, fix: 'manual', notes: [] });
    const ai = checkOpenAi(node, withTools.has(node.name));
    if (ai) findings.push({ ...base, ...ai });
  }
  const live = findings.filter((x) => !x.disabled);
  const count = (k, v) => findings.filter((x) => x[k] === v).length;
  const fixed = count('fix', 'auto') + count('fix', 'auto-review');
  const breakingNow = live.filter((x) => x.severity === 'breaking').length;
  const breakingAfterFix = live.filter((x) => x.severity === 'breaking' && x.fix === 'manual').length;
  return {
    workflowId: workflow.id ?? null,
    workflowName: workflow.name ?? 'Untitled workflow',
    active: workflow.active ?? null,
    nodeCount: workflow.nodes.length,
    status: breakingNow ? 'breaks' : live.length ? 'review' : 'ready',
    breaking: breakingNow,
    breakingAfterFix,
    autoFixed: count('fix', 'auto'),
    autoFixedNeedsReview: count('fix', 'auto-review'),
    findings,
    migratedWorkflow: fix && fixed ? migrated : null,
  };
}

export function summarize(results) {
  const sum = (k) => results.reduce((a, r) => a + r[k], 0);
  const n = (s) => results.filter((r) => r.status === s).length;
  return { workflows: results.length, ready: n('ready'), needReview: n('review'), willBreak: n('breaks'), breakingIssues: sum('breaking'), openAiShutdowns: results.reduce((a, r) => a + r.findings.filter((f) => f.target === 'OpenAI' && f.severity === 'breaking').length, 0), breakingLeftAfterFix: sum('breakingAfterFix'), autoFixed: sum('autoFixed') + sum('autoFixedNeedsReview') };
}
