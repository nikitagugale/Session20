// Retrieval eval harness.   node eval/run.mjs --retriever dense --k 3 --out results/dense.json
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadGolden } from '../src/load.mjs';
import { getIndex } from '../src/index.mjs';
import { getRetriever, NAMES } from '../src/retrieve/index.mjs';
import { meter } from '../../engine/index.mjs';

const { values } = parseArgs({ options: { retriever: { type: 'string', default: 'dense' }, k: { type: 'string', default: '5' }, out: { type: 'string' } } });
const name = values.retriever;
const k = Number(values.k);
if (!Number.isInteger(k) || k < 1) { console.error(`--k must be a positive integer, got "${values.k}"`); process.exit(1); }
if (name !== 'fixture' && !NAMES.includes(name)) {
  console.error(`unknown retriever "${name}". Use one of: ${NAMES.join(', ')}`);
  process.exit(1);
}
const out = values.out ?? path.join('results', `${name}.json`);

const search = await getRetriever(name);
getIndex();      // build the index once, before measuring: a one-time cost, not a per-question one
meter.reset();

const t0 = Date.now();
const rows = [];
for (const g of loadGolden()) {
  const hits = await search(g.question, { k });
  const top = hits.slice(0, k);
  const sections = top.map(h => h.section);
  const gold = [...new Set(g.gold)];
  const found = gold.filter(s => sections.includes(s));
  const first = sections.findIndex(s => gold.includes(s));
  rows.push({
    id: g.id, type: g.type, question: g.question, gold: g.gold, got: sections,
    recall: found.length / gold.length,
    rr: first === -1 ? 0 : 1 / (first + 1),
  });
}
const wallMs = Date.now() - t0;
const snap = meter.snapshot();

const field = `recall@${k}`;
const agg = rs => ({
  [field]: Number((100 * rs.reduce((a, r) => a + r.recall, 0) / rs.length).toFixed(1)),
  mrr: Number((rs.reduce((a, r) => a + r.rr, 0) / rs.length).toFixed(3)),
  n: rs.length,
});
const types = [...new Set(rows.map(r => r.type))];
const byType = Object.fromEntries(types.map(t => [t, agg(rows.filter(r => r.type === t))]));
const overall = agg(rows);
const cost = {
  perQueryMs: Number((snap.ms / rows.length).toFixed(2)),
  perQueryUsd: Number((snap.usd / rows.length).toFixed(6)),
  ...snap,
  wallMs,
};

mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ retriever: name, k, queries: rows.length, overall, byType, cost, rows }, null, 2) + '\n');

const line = (label, a) => `${label.padEnd(14)}${String(a.n).padStart(3)}  ${a[field].toFixed(1).padStart(8)}%  ${a.mrr.toFixed(3).padStart(6)}`;
console.log(`retriever=${name} k=${k} engine=${snap.engine}`);
console.log(`${'type'.padEnd(14)}${'n'.padStart(3)}  ${field.padStart(9)}  ${'MRR'.padStart(6)}`);
for (const t of types) console.log(line(t, byType[t]));
console.log(line('OVERALL', overall));
console.log(`cost/query: ${cost.perQueryMs} ms, $${cost.perQueryUsd}  (wrote ${out})`);
