// Ragas-style scores for the whole pipeline (retrieve, answer, judge).   node eval/ragas.mjs --retriever hybrid --k 3 --out results/ragas-hybrid.json
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadGolden } from '../src/load.mjs';
import { getIndex } from '../src/index.mjs';
import { NAMES } from '../src/retrieve/index.mjs';
import { answerQuestion } from '../src/rag.mjs';
import { ragas, meter } from '../../engine/index.mjs';

const { values } = parseArgs({ options: { retriever: { type: 'string', default: 'dense' }, k: { type: 'string', default: '5' }, out: { type: 'string' } } });
const name = values.retriever;
const k = Number(values.k);
if (!Number.isInteger(k) || k < 1) { console.error(`--k must be a positive integer, got "${values.k}"`); process.exit(1); }
if (!NAMES.includes(name)) { console.error(`unknown retriever "${name}". Use one of: ${NAMES.join(', ')}`); process.exit(1); }
const out = values.out ?? path.join('results', `ragas-${name}.json`);

getIndex();      // one-time cost, not charged to the questions
meter.reset();

const SCORES = ['context_recall', 'context_precision', 'faithfulness', 'answer_relevancy'];
const t0 = Date.now();
const rows = [];
for (const g of loadGolden()) {
  const { contexts, answer } = await answerQuestion(g.question, name, { k });
  const s = await ragas({ question: g.question, answer, contexts, facts: g.facts, gold: g.gold });
  rows.push({ id: g.id, type: g.type, question: g.question, answer, contexts: contexts.map(c => c.section), ...Object.fromEntries(SCORES.map(m => [m, s[m]])) });
}
const wallMs = Date.now() - t0;
const snap = meter.snapshot();

const agg = rs => ({ ...Object.fromEntries(SCORES.map(m => [m, Number((100 * rs.reduce((a, r) => a + r[m], 0) / rs.length).toFixed(1))])), n: rs.length });
const types = [...new Set(rows.map(r => r.type))];
const byType = Object.fromEntries(types.map(t => [t, agg(rows.filter(r => r.type === t))]));
const overall = agg(rows);
const cost = { perQueryMs: Number((snap.ms / rows.length).toFixed(2)), perQueryUsd: Number((snap.usd / rows.length).toFixed(6)), ...snap, wallMs };

mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ retriever: name, k, queries: rows.length, overall, byType, cost, rows }, null, 2) + '\n');

const W = m => (m.length > 15 ? 19 : 17);
const line = (label, a) => label.padEnd(14) + String(a.n).padStart(3) + SCORES.map(m => a[m].toFixed(1).padStart(W(m))).join('');
console.log(`retriever=${name} k=${k} engine=${snap.engine}`);
console.log('type'.padEnd(14) + 'n'.padStart(3) + SCORES.map(m => m.padStart(W(m))).join(''));
for (const t of types) console.log(line(t, byType[t]));
console.log(line('OVERALL', overall));
console.log(`cost/query: ${cost.perQueryMs} ms, $${cost.perQueryUsd}  (wrote ${out})`);
