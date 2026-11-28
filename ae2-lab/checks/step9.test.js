// MILESTONE 9 (homework): grow the golden set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { imp, oracleApp, ORIGINAL_IDS, run, tmpDir, readJson } from '../../../checks/lib/helpers.mjs';

const load = async () => {
  const { loadGolden, loadDocs } = await imp('src/load.mjs');
  const docs = loadDocs();
  return { golden: loadGolden(), sections: new Map(docs.flatMap(d => d.sections.map(s => [s.id, s]))) };
};

test('9.1 the original thirty questions are untouched, and eight or more new ones are added', async () => {
  const { golden } = await load();
  assert.ok(golden.length >= 38, `${golden.length} questions: add at least 8 new ones`);
  const original = golden.filter(g => ORIGINAL_IDS.has(g.id));
  assert.equal(original.length, 30, 'the original questions must all still be there. Never edit the ruler to change the score');
  const oracle = readFileSync(path.join(oracleApp, 'data', 'golden.jsonl'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  for (const o of oracle) {
    const mine = original.find(g => g.id === o.id);
    assert.deepEqual({ q: mine.question, gold: mine.gold, facts: mine.facts, type: mine.type }, { q: o.question, gold: o.gold, facts: o.facts, type: o.type }, `${o.id} was changed`);
  }
  assert.equal(new Set(golden.map(g => g.id)).size, golden.length, 'ids must be unique');
  assert.equal(new Set(golden.map(g => g.question.toLowerCase())).size, golden.length, 'a new question must not repeat an old one');
});

test('9.2 the new questions are for the thin slice: compound questions with two or more answer sections', async () => {
  const { golden } = await load();
  const added = golden.filter(g => !ORIGINAL_IDS.has(g.id));
  const compound = added.filter(g => g.type === 'multi' && g.gold.length >= 2);
  assert.ok(compound.length >= 8, `${compound.length} new compound questions (type "multi", at least two answer sections). The slice is the thinnest in the set: that is where one question moves the score most`);
});

test('9.3 every new question is valid and answerable from the knowledge base', async () => {
  const { golden, sections } = await load();
  for (const g of golden.filter(x => !ORIGINAL_IDS.has(x.id))) {
    assert.ok(g.question.trim().split(/\s+/).length >= 6, `${g.id}: a question of a few words is not a compound question`);
    for (const s of g.gold) assert.ok(sections.has(s), `${g.id}: the answer section "${s}" does not exist`);
    const text = g.gold.map(s => sections.get(s).body).join('\n').toLowerCase();
    assert.ok(g.facts.length >= 1, `${g.id}: list at least one fact that a complete answer needs`);
    for (const f of g.facts) assert.ok(text.includes(f.toLowerCase()), `${g.id}: the fact "${f}" is not in its answer sections`);
  }
});

test('9.4 the harness runs on the grown set, and the gate still works on it', async () => {
  const { golden } = await load();
  const out = path.join(tmpDir(), 'hybrid38.json');
  const r = run(['eval/run.mjs', '--retriever', 'hybrid', '--k', '3', '--out', out]);
  assert.equal(r.status, 0, r.out.slice(-400));
  const j = readJson(out);
  assert.equal(j.queries, golden.length, 'the harness should score every question in the grown set');
  assert.ok(j.byType.multi.n >= 14, `the multi slice now has ${j.byType.multi.n} questions: a better ruler than six`);
  const g = run(['eval/gate.mjs', '--baseline', out, '--candidate', out]);
  assert.equal(g.status, 0, 'a run compared with itself passes the gate');
});
