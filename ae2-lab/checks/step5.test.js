// MILESTONE 5: rerank the candidates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imp, evaluate, engine } from '../../../checks/lib/helpers.mjs';

const loadRerank = async () => (await imp('src/retrieve/rerank.mjs')).search;

test('5.1 it returns the top k, best first, in the usual shape', async () => {
  const search = await loadRerank();
  const hits = await search('How much does the UP-24 plan cost per month?', { k: 3 });
  assert.equal(hits.length, 3);
  for (const h of hits) assert.ok(h.id && h.section && h.text && typeof h.score === 'number', 'each hit needs id, section, text and a numeric score');
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i - 1].score >= hits[i].score, 'best first: scores must not go up');
  assert.equal(hits[0].section, 'plans#up-24');
});

test('5.2 the pool is the cost dial: it reranks about `pool` candidates, no more, and not the whole index', async () => {
  const search = await loadRerank();
  const { meter } = await engine();
  const { getIndex } = await imp('src/index.mjs'); getIndex();
  for (const pool of [5, 8]) {
    meter.reset();
    await search('What does error E-5012 mean?', { k: 3, pool });
    const pairs = meter.snapshot().rerankPairs;
    assert.ok(pairs >= 3 && pairs <= 2 * pool, `with pool = ${pool} it ran the reranker ${pairs} times: one run for each candidate, and only for the candidates that the search returned`);
  }
  meter.reset();
  await search('What does error E-5012 mean?', { k: 3 });
  assert.ok(meter.snapshot().rerankPairs <= 30, `with the default pool it reranked ${meter.snapshot().rerankPairs} candidates. Each is a model call: keep the default pool small`);
  assert.ok(meter.snapshot().rerankPairs > 0, 'it never called the reranker');
});

test('5.3 the order really comes from the reranker, not from the search', async () => {
  const search = await loadRerank();
  const { rerank } = await engine();
  const q = 'What does error E-5012 mean?';
  const hits = await search(q, { k: 5, pool: 10 });
  const fresh = new Map(rerank(q, hits.map(h => ({ id: h.id, text: h.text }))).map(r => [r.id, r.score]));
  for (const h of hits) assert.ok(Math.abs(h.score - fresh.get(h.id)) < 1e-6, `the score of ${h.id} is ${h.score}, but the reranker gives it ${fresh.get(h.id)}: return the reranker's score, and order by it`);
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i - 1].score >= hits[i].score, 'best first');
});

test('5.4 it improves the ranking: the right chunk is nearer the top than with hybrid alone, with recall kept', async () => {
  const rr = await evaluate(await loadRerank(), 3);
  const hy = await evaluate((await imp('src/retrieve/hybrid.mjs')).search, 3);
  const f = x => x.toFixed(3);
  assert.ok(rr.overall.mrr >= hy.overall.mrr + 0.05, `MRR is ${f(rr.overall.mrr)} with the reranker and ${f(hy.overall.mrr)} with hybrid alone. Reranking should move the right chunk up by a clear margin`);
  assert.ok(rr.overall.recall >= hy.overall.recall - 0.001, 'reranking must not lose recall: it only reorders the pool');
  assert.ok(rr.overall.mrr >= 0.9, `MRR ${f(rr.overall.mrr)}: should reach 0.9`);
});
