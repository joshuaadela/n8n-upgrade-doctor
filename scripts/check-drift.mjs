// Compares the engine's facts with the newest n8n packages on npm. Exit 1 = rules need updating.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REMOVED_IN_V3 } from '../src/engine.js';

const dir = mkdtempSync(join(tmpdir(), 'drift-'));
const sh = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', maxBuffer: 1e8, ...o });
const nodeNames = (pkg, tag, prefix) => {
  const out = mkdtempSync(join(dir, 'p-'));
  sh('npm', ['pack', `${pkg}@${tag}`, '--silent', '--pack-destination', out]);
  const tgz = readdirSync(out)[0];
  sh('tar', ['xzf', join(out, tgz), '-C', out, 'package/dist/types/nodes.json', 'package/package.json']);
  const { version } = JSON.parse(readFileSync(join(out, 'package/package.json'), 'utf8'));
  const names = new Set(JSON.parse(readFileSync(join(out, 'package/dist/types/nodes.json'), 'utf8')).map((n) => prefix + n.name));
  return { version, names };
};
const removed = [];
const versions = [];
try {
  for (const [pkg, prefix] of [['n8n-nodes-base', 'n8n-nodes-base.'], ['@n8n/n8n-nodes-langchain', '@n8n/n8n-nodes-langchain.']]) {
    const v2 = nodeNames(pkg, 'release-v2', prefix);
    const now = nodeNames(pkg, 'stable', prefix);
    versions.push(`${pkg} ${v2.version} -> ${now.version}`);
    removed.push(...[...v2.names].filter((n) => !now.names.has(n)));
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
const missing = removed.filter((n) => !(n in REMOVED_IN_V3));
const stale = Object.keys(REMOVED_IN_V3).filter((n) => !removed.includes(n));
console.log(JSON.stringify({ versions, removed: removed.length, missingFromEngine: missing, noLongerRemoved: stale }, null, 2));
process.exit(missing.length || stale.length ? 1 : 0);
