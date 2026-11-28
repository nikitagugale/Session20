// MILESTONE 1: the retrieval eval harness.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { app, run, tmpDir, readJson, writeJson, imp, score } from '../../../checks/lib/helpers.mjs';

// Rankings for each golden question, made up on purpose so the right numbers are known without running any search.
async function fixture(variant) {
  const { loadGolden } = await imp('src/load.mjs');
  const golden = loadGolden();
  const rankings = {}; const map = new Map();
  golden.forEach((g, i) => {
    const miss = ['z#a', 'z#b', 'z#c'];
    const mode = (i + variant) % 4;
    const secs = mode === 0 ? miss
      : mode === 1 ? [g.gold[0], 'z#a', 'z#b']
      : mode === 2 ? ['z#a', g.gold[g.gold.length - 1], g.gold[0], 'z#b']
      : ['z#a', 'z#b', g.gold[0], g.gold[g.gold.length - 1]];
    rankings[g.question] = secs; map.set(g.id, secs);
  });
  return { golden, rankings, map };
}

async function harness(variant, k, name = 'fixture') {
  const dir = tmpDir();
  const f = await fixture(variant);
  writeJson(path.join(dir, 'fixture.json'), f.rankings);
  const out = path.join(dir, 'result.json');
  const r = run(['eval/run.mjs', '--retriever', name, '--k', String(k), '--out', out], { env: { AE2_FIXTURE: path.join(dir, 'fixture.json') } });
  return { ...r, out, f };
}

test('1.1 it runs, writes the file named by --out, and exits 0', async () => {
  const r = await harness(0, 3);
  assert.equal(r.status, 0, `eval/run.mjs exited ${r.status}. Output:\n${r.out.slice(-600)}`);
  const j = readJson(r.out);
  assert.equal(j.queries, r.f.golden.length, 'the file should say how many questions were run (queries)');
  assert.equal(j.k, 3);
  assert.ok(Array.isArray(j.rows) && j.rows.length === r.f.golden.length, 'one row for each question, in rows');
});

test('1.2 recall@k and MRR are what the card says, overall (a question with two answer sections scores a fraction)', async () => {
  for (const variant of [0, 1]) {
    const r = await harness(variant, 3);
    const j = readJson(r.out);
    const want = score(r.f.golden, r.f.map, 3);
    assert.ok(j.overall && 'recall@3' in j.overall, 'overall must hold "recall@3" (the k is in the name) and "mrr"');
    assert.ok(Math.abs(j.overall['recall@3'] - want.overall.recall * 100) < 0.2, `overall recall@3 is ${j.overall['recall@3']}, expected about ${(want.overall.recall * 100).toFixed(1)} (a percentage, one decimal)`);
    assert.ok(Math.abs(j.overall.mrr - want.overall.mrr) < 0.002, `overall mrr is ${j.overall.mrr}, expected about ${want.overall.mrr.toFixed(3)}`);
  }
});

test('1.3 it breaks the results down by question type', async () => {
  const r = await harness(1, 3);
  const j = readJson(r.out);
  const want = score(r.f.golden, r.f.map, 3);
  assert.deepEqual(Object.keys(j.byType ?? {}).sort(), Object.keys(want.byType).sort(), 'byType needs one entry for each question type');
  assert.equal(j.overall.n, r.f.golden.length, 'overall.n should be the number of questions');
  for (const t of Object.keys(want.byType)) assert.equal(j.byType[t].n, r.f.golden.filter(g => g.type === t).length, `byType.${t}.n should be how many ${t} questions there are`);
  for (const [t, w] of Object.entries(want.byType)) {
    assert.ok(Math.abs(j.byType[t]['recall@3'] - w.recall * 100) < 0.2, `${t}: recall@3 is ${j.byType[t]['recall@3']}, expected about ${(w.recall * 100).toFixed(1)}`);
    assert.ok(Math.abs(j.byType[t].mrr - w.mrr) < 0.002, `${t}: mrr is ${j.byType[t].mrr}, expected about ${w.mrr.toFixed(3)}`);
  }
});

test('1.4 k is honoured: the same run at k = 1 scores differently, and the field is named for it', async () => {
  const r = await harness(1, 1);
  const j = readJson(r.out);
  const want = score(r.f.golden, r.f.map, 1);
  assert.ok('recall@1' in j.overall, 'with --k 1 the field should be called "recall@1"');
  assert.ok(Math.abs(j.overall['recall@1'] - want.overall.recall * 100) < 0.2, `recall@1 is ${j.overall['recall@1']}, expected about ${(want.overall.recall * 100).toFixed(1)}`);
});

test('1.5 it measures what a question costs, and does not count building the index against the questions', () => {
  const dir = tmpDir();
  const out = path.join(dir, 'dense.json');
  const r = run(['eval/run.mjs', '--retriever', 'dense', '--k', '3', '--out', out]);
  assert.equal(r.status, 0, r.out.slice(-500));
  const j = readJson(out);
  assert.ok(j.cost && typeof j.cost.perQueryMs === 'number' && typeof j.cost.perQueryUsd === 'number', 'cost needs perQueryMs and perQueryUsd');
  assert.ok(j.cost.embedCalls >= j.queries, 'dense search embeds the question, so there should be at least one embedding for each question');
  assert.ok(j.cost.embedCalls <= j.queries + 2, `${j.cost.embedCalls} embeddings for ${j.queries} questions: the one-time cost of building the index is being counted against the questions. Reset the meter after getIndex()`);
  assert.ok(j.cost.perQueryMs > 0 && j.cost.perQueryMs <= 4, `perQueryMs is ${j.cost.perQueryMs}`);
});

test('1.6 an unknown retriever name stops with a message that lists the real ones', () => {
  const r = run(['eval/run.mjs', '--retriever', 'nonsense', '--out', path.join(tmpDir(), 'x.json')]);
  assert.notEqual(r.status, 0, 'an unknown retriever must not exit 0');
  assert.match(r.out, /dense|bm25|hybrid/, 'say which names are valid');
});
