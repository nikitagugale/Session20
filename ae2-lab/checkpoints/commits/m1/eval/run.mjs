// The retrieval eval harness: run every golden question through one retriever and score what comes back.
//   node eval/run.mjs --retriever dense --k 5 --out results/dense.json
// Recall@k: of the sections that hold the answer, the share that appear in the top k chunks (averaged over questions).
// MRR: 1 / the rank of the first chunk from a right section (0 if none), averaged. Both are also broken down by question type.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { meter } from '../../engine/index.mjs';
import { loadGolden } from '../src/load.mjs';
import { getIndex } from '../src/index.mjs';
import { getRetriever } from '../src/retrieve/index.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i > -1 ? args[i + 1] : fallback; };
const name = opt('retriever', 'dense');
const k = Number(opt('k', 5));
const out = opt('out', `results/${name}.json`);

let search;
try { search = await getRetriever(name); } catch (e) { console.error(e.message); process.exit(2); }

getIndex();            // build the index first, so that its cost is not counted against the questions
meter.reset();
const golden = loadGolden();
const rows = [];
for (const g of golden) {
  const hits = await search(g.question, { k });
  const sections = hits.map(h => h.section);
  const rank = sections.findIndex(s => g.gold.includes(s)) + 1;
  rows.push({ id: g.id, type: g.type, recall: g.gold.filter(s => sections.includes(s)).length / g.gold.length, rr: rank ? 1 / rank : 0, top: sections[0] ?? null });
}

const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const summary = rs => ({ n: rs.length, [`recall@${k}`]: Number((mean(rs.map(r => r.recall)) * 100).toFixed(1)), mrr: Number(mean(rs.map(r => r.rr)).toFixed(3)) });
const types = [...new Set(golden.map(g => g.type))];
const used = meter.snapshot();
const result = {
  retriever: name, k, queries: rows.length, overall: summary(rows),
  byType: Object.fromEntries(types.map(t => [t, summary(rows.filter(r => r.type === t))])),
  cost: { perQueryMs: Math.round(used.ms / rows.length), perQueryUsd: Number((used.usd / rows.length).toFixed(5)), ...used },
  rows,
};
mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
writeFileSync(out, JSON.stringify(result, null, 2));

const pad = (s, n) => String(s).padEnd(n);
console.log(`retriever ${name}, k = ${k}, ${rows.length} questions  ->  ${out}\n`);
console.log(`${pad('slice', 16)}${pad('n', 4)}${pad(`recall@${k}`, 11)}mrr`);
for (const [label, s] of [['overall', result.overall], ...Object.entries(result.byType)]) console.log(`${pad(label, 16)}${pad(s.n, 4)}${pad(s[`recall@${k}`], 11)}${s.mrr}`);
console.log(`\ncost per question: ${result.cost.perQueryMs} ms and $${result.cost.perQueryUsd}  (${used.embedCalls} embeddings, ${used.rerankPairs} rerank pairs, ${used.llmCalls} model calls)`);
