// MILESTONE 3: BM25 keyword search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imp, evaluate, originalGolden } from '../../../checks/lib/helpers.mjs';

const bm25 = async () => (await imp('src/retrieve/bm25.mjs')).search;

test('3.1 it finds an exact code that the dense retriever gets wrong', async () => {
  const search = await bm25();
  const dense = (await imp('src/retrieve/dense.mjs')).search;
  const q = 'What does error E-5012 mean?';
  const hits = search(q, { k: 3 });
  assert.ok(Array.isArray(hits) && hits.length > 0, 'search must return a list of chunks');
  assert.equal(hits[0].section, 'errors#e-5012', `the top hit for "${q}" is ${hits[0]?.section}`);
  void dense;
});

test('3.2 on the exact-code questions it finds the right section in the top 3, nearly every time', async () => {
  const r = await evaluate(await bm25(), 3);
  assert.ok(r.byType.code.recall >= 0.95, `recall@3 on the code questions is ${(r.byType.code.recall * 100).toFixed(1)}% (dense gets about 62%). Is the code (E-5012, UP-24) one token in your tokeniser?`);
});

test('3.3 it ranks by RARE words: a code beats a common word', async () => {
  const search = await bm25();
  const top = q => search(q, { k: 1 })[0]?.score ?? 0;
  const code = top('e-5012'), plan = top('plan'), the = top('the');
  assert.ok(code > 2 * plan, `a one-word search for the code e-5012 scores ${code.toFixed(2)} and for the common word "plan" ${plan.toFixed(2)}. A word that is in one section should count far more than one that is in half of them (inverse document frequency)`);
  assert.ok(code > 10 * the, `"the" is in nearly every chunk, and it scores ${the.toFixed(2)} against ${code.toFixed(2)} for the code. A word that is everywhere should barely count`);
});

test('3.4 it is a proper search function: sorted, at most k, scored, no matches means an empty list', async () => {
  const search = await bm25();
  const hits = search('roaming pack for the UK and the USA', { k: 4 });
  assert.ok(hits.length > 0 && hits.length <= 4, `asked for k = 4, got ${hits.length}`);
  for (const h of hits) { assert.ok(h.id && h.section && h.text, 'each hit needs id, section and text'); assert.equal(typeof h.score, 'number'); }
  for (let i = 1; i < hits.length; i++) assert.ok(hits[i - 1].score >= hits[i].score, 'hits must be best first');
  assert.deepEqual(search('', { k: 3 }), [], 'an empty question has no matches');
  assert.deepEqual(search('zzqqxx wwvvuu', { k: 3 }), [], 'words that are in no chunk give an empty list');
  assert.equal(search('roaming', { k: 2 }).length, 2, 'k is honoured');
});

test('3.5 it is deterministic and does not change the index', async () => {
  const search = await bm25();
  const { getIndex } = await imp('src/index.mjs');
  const before = JSON.stringify(getIndex().chunks.map(c => c.text));
  const a = search('late fee after the due date', { k: 5 }).map(h => h.id);
  const b = search('late fee after the due date', { k: 5 }).map(h => h.id);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(getIndex().chunks.map(c => c.text)), before, 'searching must not change the chunks');
});
