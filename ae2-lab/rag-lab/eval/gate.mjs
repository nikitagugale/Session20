// Retrieval regression gate.   node eval/gate.mjs --baseline results/hybrid.json --candidate results/hyde.json
// Exit 0: the candidate is acceptable. Exit 1: it is not (the reasons are printed). Exit 2: the two runs cannot be compared.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const EPS = 1e-9;   // a drop exactly equal to a limit passes, so float noise must not tip it over
const cannot = msg => { console.error(`GATE: cannot compare: ${msg}`); process.exit(2); };

let values;
try {
  ({ values } = parseArgs({ options: {
    baseline: { type: 'string' }, candidate: { type: 'string' },
    'max-drop': { type: 'string', default: '2.0' }, 'max-drop-type': { type: 'string', default: '5.0' },
    'max-ms': { type: 'string', default: '400' }, 'max-usd': { type: 'string', default: '0.005' },
  } }));
} catch (e) { cannot(e.message); }
if (!values.baseline || !values.candidate) cannot('both --baseline and --candidate are required');
const limit = {};
for (const [key, flag] of [['drop', 'max-drop'], ['dropType', 'max-drop-type'], ['ms', 'max-ms'], ['usd', 'max-usd']]) {
  limit[key] = Number(values[flag]);
  if (!Number.isFinite(limit[key]) || limit[key] < 0) cannot(`--${flag} must be a non-negative number, got "${values[flag]}"`);
}

function load(file, label) {
  let r;
  try { r = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { cannot(`${label} file "${file}" is missing or unreadable (${e.code ?? e.message})`); }
  if (!r || !Number.isInteger(r.k) || !r.overall || !r.byType || !(r.queries > 0) || !Array.isArray(r.rows) || !r.rows.length) cannot(`${label} file "${file}" has no results`);
  if (typeof r.overall[`recall@${r.k}`] !== 'number') cannot(`${label} file "${file}" has no recall@${r.k} score`);
  return r;
}
const base = load(values.baseline, 'baseline');
const cand = load(values.candidate, 'candidate');
if (base.k !== cand.k) cannot(`different k (baseline ${base.k}, candidate ${cand.k})`);

const field = `recall@${base.k}`;
const failures = [];
const fmt = n => Number(n.toFixed(4));

const dropAll = base.overall[field] - cand.overall[field];
if (dropAll > limit.drop + EPS) failures.push(`overall ${field} fell ${fmt(dropAll)} points (${base.overall[field]} -> ${cand.overall[field]}), limit ${limit.drop}`);

for (const [type, b] of Object.entries(base.byType)) {
  const c = cand.byType[type];
  if (!c) { failures.push(`slice "${type}" is missing from the candidate`); continue; }
  const d = b[field] - c[field];
  if (d > limit.dropType + EPS) failures.push(`slice "${type}" ${field} fell ${fmt(d)} points (${b[field]} -> ${c[field]}), limit ${limit.dropType}`);
}

const ms = cand.cost?.perQueryMs, usd = cand.cost?.perQueryUsd;
if (typeof ms !== 'number' || typeof usd !== 'number') cannot('candidate file has no cost.perQueryMs / cost.perQueryUsd');
if (ms > limit.ms + EPS) failures.push(`latency ${ms} ms per question is over the limit ${limit.ms} ms`);
if (usd > limit.usd + EPS) failures.push(`cost $${usd} per question is over the limit $${limit.usd}`);

console.log(`baseline  ${base.retriever}: ${field} ${base.overall[field]}, MRR ${base.overall.mrr}, ${base.cost?.perQueryMs} ms, $${base.cost?.perQueryUsd}`);
console.log(`candidate ${cand.retriever}: ${field} ${cand.overall[field]}, MRR ${cand.overall.mrr}, ${ms} ms, $${usd}`);
if (failures.length) {
  console.log('GATE: FAIL');
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log('GATE: PASS');
