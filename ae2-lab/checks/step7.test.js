// MILESTONE 7: score the answers with Ragas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { imp, engine, run, tmpDir, readJson } from '../../../checks/lib/helpers.mjs';

const METRICS = ['context_recall', 'context_precision', 'faithfulness', 'answer_relevancy'];

async function expected(retriever, k) {
  const { loadGolden } = await imp('src/load.mjs');
  const { answerQuestion } = await imp('src/rag.mjs');
  const { getIndex } = await imp('src/index.mjs'); getIndex();
  const { ragas } = await engine();
  const rows = [];
  for (const g of loadGolden()) {
    const r = await answerQuestion(g.question, retriever, { k });
    rows.push({ type: g.type, ...ragas({ question: g.question, answer: r.answer, contexts: r.contexts, facts: g.facts, gold: g.gold }) });
  }
  const mean = (rs, m) => Number((rs.reduce((a, r) => a + r[m], 0) / rs.length * 100).toFixed(1));
  const types = [...new Set(rows.map(r => r.type))];
  return { overall: Object.fromEntries(METRICS.map(m => [m, mean(rows, m)])), byType: Object.fromEntries(types.map(t => [t, Object.fromEntries(METRICS.map(m => [m, mean(rows.filter(r => r.type === t), m)]))])), n: rows.length };
}

function runRagas(retriever, k = 3) {
  const out = path.join(tmpDir(), 'ragas.json');
  const r = run(['eval/ragas.mjs', '--retriever', retriever, '--k', String(k), '--out', out]);
  return { ...r, out };
}

test('7.1 it runs the whole pipeline for each question and writes the four scores, overall', async () => {
  const r = runRagas('dense');
  assert.equal(r.status, 0, `eval/ragas.mjs exited ${r.status}:\n${r.out.slice(-600)}`);
  const j = readJson(r.out);
  const want = await expected('dense', 3);
  assert.equal(j.queries, want.n);
  for (const m of METRICS) {
    assert.ok(typeof j.overall?.[m] === 'number', `overall.${m} is missing: scores are percentages with one decimal`);
    assert.ok(Math.abs(j.overall[m] - want.overall[m]) <= 0.15, `overall ${m} is ${j.overall[m]}, expected about ${want.overall[m]}. Score the answer with ragas({ question, answer, contexts, facts, gold }), with the contexts in rank order`);
  }
});

test('7.2 it breaks the scores down by question type', async () => {
  const r = runRagas('hybrid');
  assert.equal(r.status, 0, r.out.slice(-500));
  const j = readJson(r.out);
  const want = await expected('hybrid', 3);
  assert.deepEqual(Object.keys(j.byType ?? {}).sort(), Object.keys(want.byType).sort());
  for (const [t, w] of Object.entries(want.byType)) for (const m of METRICS) assert.ok(Math.abs(j.byType[t][m] - w[m]) <= 0.15, `${t} ${m}: ${j.byType[t][m]}, expected about ${w[m]}`);
});

test('7.3 it reports the cost of scoring, and k is honoured', async () => {
  const r = runRagas('dense', 2);
  const j = readJson(r.out);
  assert.equal(j.k, 2);
  assert.ok(j.cost && j.cost.llmCalls >= j.queries * 5, `scoring a question takes several model calls (one to answer, four to judge). The cost says ${j.cost?.llmCalls} calls for ${j.queries} questions`);
  assert.ok(j.cost.perQueryUsd > 0.005, `perQueryUsd is ${j.cost.perQueryUsd}: judging is the expensive part, and it must show`);
});

test('7.4 better retrieval shows up in the retrieval scores', async () => {
  const dense = readJson(runRagas('dense').out), hybrid = readJson(runRagas('hybrid').out);
  assert.ok(hybrid.overall.context_recall > dense.overall.context_recall, `context_recall: hybrid ${hybrid.overall.context_recall}, dense ${dense.overall.context_recall}`);
  assert.ok(hybrid.overall.context_precision > dense.overall.context_precision, `context_precision: hybrid ${hybrid.overall.context_precision}, dense ${dense.overall.context_precision}`);
});

test('7.5 an unknown retriever stops with a message', () => {
  const r = run(['eval/ragas.mjs', '--retriever', 'nonsense', '--out', path.join(tmpDir(), 'x.json')]);
  assert.notEqual(r.status, 0);
});
