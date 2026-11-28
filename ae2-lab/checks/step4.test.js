// MILESTONE 4: fuse the two with Reciprocal Rank Fusion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imp, evaluate, engine } from '../../../checks/lib/helpers.mjs';

const hit = id => ({ id, section: `s#${id}`, doc: 's', text: id, score: Math.random() });   // the score is random on purpose: RRF must use ranks only

test('4.1 fuse() merges ranked lists by rank alone, and a chunk in both lists beats one in a single list', async () => {
  const { fuse } = await imp('src/retrieve/hybrid.mjs');
  assert.equal(typeof fuse, 'function', 'hybrid.mjs must export fuse(lists, { k, c })');
  const out = fuse([[hit('a'), hit('b'), hit('c')], [hit('c'), hit('a'), hit('d')]], { k: 4, c: 60 });
  assert.deepEqual(out.map(h => h.id), ['a', 'c', 'b', 'd'], `with c = 60 the fused order should be a, c, b, d. Score = the sum of 1 / (c + rank), rank counted from 1. You got ${out.map(h => h.id).join(', ')}`);
  const small = fuse([[hit('a'), hit('b'), hit('c')], [hit('c'), hit('a'), hit('d')]], { k: 4, c: 1 });
  assert.deepEqual(small.map(h => h.id), ['a', 'c', 'b', 'd']);
});

test('4.2 fuse() honours k and c, returns each chunk once, and is deterministic when scores tie', async () => {
  const { fuse } = await imp('src/retrieve/hybrid.mjs');
  const lists = [[hit('a'), hit('b')], [hit('b'), hit('a')]];
  assert.equal(fuse(lists, { k: 1 }).length, 1);
  const tie = () => fuse([[hit('x')], [hit('y')]], { k: 2 }).map(h => h.id);
  assert.deepEqual(tie(), tie(), 'a tie must always break the same way');
  assert.equal(new Set(fuse(lists, { k: 5 }).map(h => h.id)).size, 2, 'a chunk in two lists must appear once');
  // the constant matters: with a tiny c the top of one list can beat a chunk that is mid-rank in two
  const lone = fuse([[hit('p'), hit('q'), hit('r'), hit('s'), hit('m')], [hit('x'), hit('y'), hit('z'), hit('w'), hit('m')]], { k: 1, c: 0.5 });
  assert.notEqual(lone[0].id, 'm', 'with a very small c, a chunk at rank 1 of one list should beat one at rank 5 of both');
});

test('4.3 the hybrid retriever uses BOTH searches: one embedding of the question, and BM25 results', async () => {
  const { search } = await imp('src/retrieve/hybrid.mjs');
  const { meter } = await engine();
  const { getIndex } = await imp('src/index.mjs'); getIndex();
  meter.reset();
  const hits = search('What does error E-5012 mean?', { k: 3 });
  assert.equal(meter.snapshot().embedCalls, 1, 'the dense half should embed the question once');
  assert.ok(hits.length === 3 && hits.every(h => h.id && h.section && h.text), 'three hits with id, section and text');
  assert.equal(hits[0].section, 'errors#e-5012');
  assert.equal(new Set(hits.map(h => h.id)).size, 3, 'no duplicates');
});

test('4.4 it beats either search on its own, on the whole golden set', async () => {
  const hybrid = (await imp('src/retrieve/hybrid.mjs')).search;
  const dense = (await imp('src/retrieve/dense.mjs')).search;
  const bm25 = (await imp('src/retrieve/bm25.mjs')).search;
  const [h, d, b] = [await evaluate(hybrid, 3), await evaluate(dense, 3), await evaluate(bm25, 3)];
  const pct = x => (x * 100).toFixed(1);
  assert.ok(h.overall.recall > d.overall.recall && h.overall.recall > b.overall.recall, `hybrid recall@3 is ${pct(h.overall.recall)}%, dense ${pct(d.overall.recall)}%, BM25 ${pct(b.overall.recall)}%. Hybrid should beat both. If it is not better than BM25, look at the RRF constant (60 is the textbook value) and at the pool: the lists are short here`);
  assert.ok(h.overall.recall >= 0.93, `hybrid recall@3 is ${pct(h.overall.recall)}%: it should reach at least 93%`);
  assert.ok(h.byType.code.recall >= 0.95 && h.byType.semantic.recall >= 0.9, `code ${pct(h.byType.code.recall)}%, semantic ${pct(h.byType.semantic.recall)}%: hybrid should keep the strength of BOTH halves`);
});

test('4.5 the pool is a real option: a smaller pool means fewer candidates', async () => {
  const { search } = await imp('src/retrieve/hybrid.mjs');
  const wide = search('roaming pack', { k: 50, pool: 8 });
  const narrow = search('roaming pack', { k: 50, pool: 2 });
  assert.ok(wide.length <= 16 && wide.length > narrow.length, `pool 8 gave ${wide.length} and pool 2 gave ${narrow.length}: each search should contribute its top pool chunks, fused`);
  assert.ok(narrow.length <= 4);
});
