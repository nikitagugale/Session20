// The lab's own tests: they prove the KIT is sound (the data, the stand-in models, the provided code). They stay green all session.
// They are NOT the milestone checks. Those are hidden, and `npm run step -- N` runs them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDocs, loadGolden } from '../../src/load.mjs';
import { chunkDocs } from '../../src/chunk.mjs';
import { embed, cosine, rerank, expand, hyde, answer, ragas, meter } from '../../../engine/index.mjs';
import { NAMES } from '../../src/retrieve/index.mjs';

test('the knowledge base has 5 documents and 49 sections, each with an id', () => {
  const docs = loadDocs();
  assert.equal(docs.length, 5);
  assert.equal(docs.reduce((a, d) => a + d.sections.length, 0), 49);
  for (const d of docs) for (const s of d.sections) assert.match(s.id, /^[a-z]+#[a-z0-9-]+$/);
});

test('the golden set has 30 questions in 4 types, and every answer section exists', () => {
  const ids = new Set(loadDocs().flatMap(d => d.sections.map(s => s.id)));
  const g = loadGolden();
  assert.ok(g.length >= 30);
  assert.deepEqual([...new Set(g.map(x => x.type))].sort(), ['code', 'multi', 'needs-context', 'semantic']);
  for (const q of g) for (const s of q.gold) assert.ok(ids.has(s), `${q.id}: ${s}`);
});

test('the starting chunker runs, and labels every chunk with a real section', () => {
  const docs = loadDocs();
  const ids = new Set(docs.flatMap(d => d.sections.map(s => s.id)));
  const chunks = chunkDocs(docs);
  assert.ok(chunks.length > 20);
  for (const c of chunks) assert.ok(ids.has(c.section), c.id);
});

test('the embedder is deterministic and returns unit vectors', () => {
  const a = embed('payment gateway timeout'), b = embed('payment gateway timeout');
  assert.deepEqual([...a], [...b]);
  assert.ok(Math.abs(cosine(a, a) - 1) < 1e-5);
});

test('the embedder knows that different words can mean the same thing, and it blurs similar codes', () => {
  const q = embed('I was debited but the payment did not go through');
  assert.ok(cosine(q, embed('money was deducted and the payment failed')) > cosine(q, embed('roaming pack in the UAE')));
  assert.ok(cosine(embed('E-5012'), embed('E-5013')) > cosine(embed('E-5012'), embed('roaming pack')));
});

test('the reranker prefers the passage that holds the exact code', () => {
  const r = rerank('What does error E-5012 mean?', [{ id: 'other', text: 'Error E-5013 means the bank declined the card payment.' }, { id: 'right', text: 'Error E-5012 means the payment gateway did not answer in time.' }]);
  assert.equal(r[0].id, 'right');
});

test('the meter adds up what the calls would cost', () => {
  meter.reset();
  embed('one'); embed('two'); rerank('q', [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }]); expand('one two three four five'); hyde('one');
  const u = meter.snapshot();
  assert.equal(u.embedCalls, 2); assert.equal(u.rerankPairs, 2); assert.equal(u.llmCalls, 2);
  assert.ok(u.ms > 0 && u.usd > 0);
  meter.reset();
});

test('the answer writer uses the passages, and invents something when they say nothing', () => {
  const grounded = answer('What does error E-5012 mean?', [{ id: 'a', text: 'Error E-5012 means the payment gateway did not answer in time. The money may still have been taken.' }]);
  assert.equal(grounded.grounded, true);
  const lost = answer('What does error E-5012 mean?', [{ id: 'a', text: 'Pack R-7 gives you 7 days of roaming with 5 GB of data, for ₹899.' }]);
  assert.equal(lost.grounded, false);
});

test('the Ragas stand-in scores a faithful answer above an invented one', () => {
  const contexts = [{ id: 'a', section: 'errors#e-5012', text: 'Error E-5012 means the payment gateway did not answer in time.' }];
  const good = ragas({ question: 'What does error E-5012 mean?', answer: 'Error E-5012 means the payment gateway did not answer in time.', contexts, facts: ['did not answer in time'], gold: ['errors#e-5012'] });
  const bad = ragas({ question: 'What does error E-5012 mean?', answer: 'The standard charge is ₹150 and it normally applies after 10 days.', contexts, facts: ['did not answer in time'], gold: ['errors#e-5012'] });
  assert.ok(good.faithfulness > bad.faithfulness);
  assert.equal(good.context_recall, 1);
});

test('the retrievers are registered by name', () => {
  assert.deepEqual(NAMES, ['dense', 'bm25', 'hybrid', 'hybrid-rerank', 'multiquery', 'hyde']);
});
