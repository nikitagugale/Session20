// MILESTONE 6: multi-query and HyDE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { imp, evaluate, engine, run, tmpDir, readJson } from '../../../checks/lib/helpers.mjs';

const mods = async () => imp('src/retrieve/multi.mjs');

test('6.1 both retrievers exist and return the usual shape', async () => {
  const { searchMulti, searchHyde } = await mods();
  assert.equal(typeof searchMulti, 'function', 'multi.mjs must export searchMulti');
  assert.equal(typeof searchHyde, 'function', 'multi.mjs must export searchHyde');
  for (const f of [searchMulti, searchHyde]) {
    const hits = await f('I paid late and got a late fee. Can I dispute it, and how fast will you reply?', { k: 3 });
    assert.equal(hits.length, 3);
    assert.equal(new Set(hits.map(h => h.id)).size, 3, 'no duplicates');
    for (const h of hits) assert.ok(h.id && h.section && h.text, 'id, section and text');
  }
});

test('6.2 each costs exactly one model call to rewrite, and no more', async () => {
  const { searchMulti, searchHyde } = await mods();
  const { meter } = await engine();
  const { getIndex } = await imp('src/index.mjs'); getIndex();
  for (const [name, f] of [['multi-query', searchMulti], ['HyDE', searchHyde]]) {
    meter.reset();
    await f('I am on LITE-10 and travelling to the USA. What are my options and what do they cost?', { k: 3 });
    assert.equal(meter.snapshot().llmCalls, 1, `${name} should call the language model once (expand or hyde), and it called it ${meter.snapshot().llmCalls} times`);
  }
});

test('6.3 multi-query searches once for each rewritten query', async () => {
  const { searchMulti } = await mods();
  const { meter } = await engine();
  const { getIndex } = await imp('src/index.mjs'); getIndex();
  meter.reset();
  await searchMulti('I paid late and got a late fee. Can I dispute it, and how fast will you reply?', { k: 3, n: 3 });
  const embeds = meter.snapshot().embedCalls;
  assert.ok(embeds >= 2, `${embeds} embeddings: a question with several parts should be searched once for each rewritten query`);
});

test('6.4 neither is a disaster: both still find the right section most of the time', async () => {
  const { searchMulti, searchHyde } = await mods();
  for (const [name, f] of [['multi-query', searchMulti], ['HyDE', searchHyde]]) {
    const r = await evaluate(f, 3);
    assert.ok(r.overall.recall >= 0.9, `${name} recall@3 is ${(r.overall.recall * 100).toFixed(1)}%: it should be at least 90% (the plain hybrid search gets about 97%)`);
  }
});

test('6.5 both run through your harness, and the harness reports their cost', () => {
  for (const name of ['multiquery', 'hyde']) {
    const out = path.join(tmpDir(), `${name}.json`);
    const r = run(['eval/run.mjs', '--retriever', name, '--k', '3', '--out', out]);
    assert.equal(r.status, 0, `eval/run.mjs --retriever ${name} failed:\n${r.out.slice(-500)}`);
    const j = readJson(out);
    assert.equal(j.cost.llmCalls, j.queries, `${name}: the harness should show one model call for each question (${j.cost.llmCalls} calls, ${j.queries} questions)`);
    assert.ok(j.cost.perQueryMs >= 400, `${name}: a model call is slow, and perQueryMs says ${j.cost.perQueryMs}`);
  }
});
