// Score the whole RAG pipeline with Ragas-style metrics: retrieve, answer from what came back, then judge the answer.
//   node eval/ragas.mjs --retriever hybrid-rerank --k 3 --out results/ragas-hybrid-rerank.json
// Four scores, each 0 to 1 (shown here as percentages):
//   context_recall     are the facts the answer needs in the retrieved passages at all?        (retrieval)
//   context_precision  are the useful passages ranked near the top?                            (retrieval)
//   faithfulness       is every claim in the answer supported by the passages?                 (generation)
//   answer_relevancy   does the answer speak to the question?                                  (generation)
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ragas, meter } from '../../engine/index.mjs';
import { loadGolden } from '../src/load.mjs';
import { getIndex } from '../src/index.mjs';
import { answerQuestion } from '../src/rag.mjs';
import { getRetriever } from '../src/retrieve/index.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i > -1 ? args[i + 1] : fallback; };
const name = opt('retriever', 'hybrid');
const k = Number(opt('k', 3));
const out = opt('out', `results/ragas-${name}.json`);
try { await getRetriever(name); } catch (e) { console.error(e.message); process.exit(2); }

getIndex();
meter.reset();
const golden = loadGolden();
const METRICS = ['context_recall', 'context_precision', 'faithfulness', 'answer_relevancy'];
const rows = [];
for (const g of golden) {
  const r = await answerQuestion(g.question, name, { k });
  const scores = ragas({ question: g.question, answer: r.answer, contexts: r.contexts, facts: g.facts, gold: g.gold });
  rows.push({ id: g.id, type: g.type, ...scores, answer: r.answer });
}
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const summary = rs => ({ n: rs.length, ...Object.fromEntries(METRICS.map(m => [m, Number((mean(rs.map(r => r[m])) * 100).toFixed(1))])) });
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
console.log(`${pad('slice', 15)}${pad('n', 4)}${METRICS.map(m => pad(m, 19)).join('')}`);
for (const [label, s] of [['overall', result.overall], ...Object.entries(result.byType)]) console.log(`${pad(label, 15)}${pad(s.n, 4)}${METRICS.map(m => pad(s[m], 19)).join('')}`);
console.log(`\ncost per question (retrieval + answer + judge): ${result.cost.perQueryMs} ms and $${result.cost.perQueryUsd}  (${used.llmCalls} model calls in total)`);
