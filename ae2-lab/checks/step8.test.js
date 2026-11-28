// MILESTONE 8: the regression gate, and the ADR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { app, oracleApp, run, tmpDir, readJson, writeJson } from '../../../checks/lib/helpers.mjs';

// Real results from the reference solution, made once for this check.
const dir = tmpDir();
const make = (name, k = 3) => { const out = path.join(dir, `${name}.json`); const r = run(['eval/run.mjs', '--retriever', name, '--k', String(k), '--out', out], { cwd: oracleApp }); assert.equal(r.status, 0, `the reference could not run ${name}: ${r.out.slice(-300)}`); return out; };
const files = {};
const R = name => (files[name] ??= make(name));

const clone = (f, edit) => { const j = readJson(f); edit(j); const out = path.join(tmpDir(), 'c.json'); writeJson(out, j); return out; };
const gate = (b, c, extra = []) => run(['eval/gate.mjs', '--baseline', b, '--candidate', c, ...extra]);

test('8.1 it passes a candidate that is the same, or better and within budget', () => {
  assert.equal(gate(R('hybrid'), R('hybrid')).status, 0, 'the same results against themselves must pass');
  const r = gate(R('hybrid'), R('hybrid-rerank'));
  assert.equal(r.status, 0, `reranking is better and inside the budget, so the gate should pass:\n${r.out.slice(-500)}`);
});

test('8.2 a drop equal to the limit passes, and one a little bigger fails and says it is the overall score', () => {
  const base = R('hybrid');
  const at = clone(base, j => { j.overall['recall@3'] = Number((j.overall['recall@3'] - 2.0).toFixed(1)); });
  assert.equal(gate(base, at).status, 0, 'a drop of exactly 2.0 points is at the limit and must pass');
  const over = clone(base, j => { j.overall['recall@3'] = Number((j.overall['recall@3'] - 2.5).toFixed(1)); });
  const r = gate(base, over);
  assert.equal(r.status, 1, 'a drop of 2.5 points must fail with exit code 1');
  assert.match(r.out, /overall/i, 'it should say that the OVERALL score fell');
});

test('8.3 it looks at every question type: a slice can collapse while the average barely moves', () => {
  const base = R('hybrid');
  const bad = clone(base, j => { j.byType.code['recall@3'] = Number((j.byType.code['recall@3'] - 12).toFixed(1)); j.overall['recall@3'] = Number((j.overall['recall@3'] - 1.0).toFixed(1)); });
  const r = gate(base, bad);
  assert.equal(r.status, 1, 'the code slice fell 12 points, so the gate must fail even though the overall drop is inside its limit');
  assert.match(r.out, /code/, 'it must name the slice that fell');
});

test('8.4 it fails a candidate that is too slow or too expensive, and says which', () => {
  const base = R('hybrid');
  const slow = clone(base, j => { j.cost.perQueryMs = 900; });
  const a = gate(base, slow);
  assert.equal(a.status, 1); assert.match(a.out, /ms|latency/i);
  const dear = clone(base, j => { j.cost.perQueryUsd = 0.02; });
  const b = gate(base, dear);
  assert.equal(b.status, 1); assert.match(b.out, /\$|cost/i);
  const real = gate(base, R('hyde'));
  assert.equal(real.status, 1, `HyDE has the same recall as hybrid but costs about 450 ms a question, which is over the budget, so the gate must fail it:\n${real.out.slice(-400)}`);
});

test('8.5 the limits are options, not constants', () => {
  const base = R('hybrid');
  const over = clone(base, j => { j.overall['recall@3'] = Number((j.overall['recall@3'] - 3.0).toFixed(1)); });
  assert.equal(gate(base, over).status, 1, 'a 3.0 drop fails under the default limit of 2.0');
  assert.equal(gate(base, over, ['--max-drop', '4']).status, 0, 'with --max-drop 4 the same drop must pass');
  const slow = clone(base, j => { j.cost.perQueryMs = 500; });
  assert.equal(gate(base, slow).status, 1);
  assert.equal(gate(base, slow, ['--max-ms', '600']).status, 0, 'with --max-ms 600 a 500 ms question is fine');
});

test('8.6 it exits 2, not 0 or 1, when it cannot compare', () => {
  const base = R('hybrid');
  assert.equal(gate(base, path.join(dir, 'does-not-exist.json')).status, 2, 'a missing file');
  const junk = path.join(tmpDir(), 'junk.json'); writeJson(junk, { hello: 'world' });
  assert.equal(gate(base, junk).status, 2, 'a file with no results in it');
  const k5 = path.join(tmpDir(), 'k5.json'); run(['eval/run.mjs', '--retriever', 'dense', '--k', '5', '--out', k5], { cwd: oracleApp });
  assert.equal(gate(base, k5).status, 2, 'two runs with different k cannot be compared');
});

test('8.7 the ADR records the decision: the four parts, the choice, the alternatives, and numbers from your own results', () => {
  const adr = path.join(app, 'docs', 'ADR-retrieval.md');
  assert.ok(existsSync(adr), 'write docs/ADR-retrieval.md');
  const text = readFileSync(adr, 'utf8');
  for (const part of ['context', 'decision', 'alternatives', 'consequences']) assert.match(text, new RegExp(`^#+ .*${part}`, 'im'), `the ADR needs a heading for ${part}`);
  const names = ['dense', 'bm25', 'hybrid', 'rerank', 'multi-query', 'multiquery', 'hyde'];
  assert.ok(names.filter(n => new RegExp(n, 'i').test(text)).length >= 4, 'name the retrievers you chose between: at least four of dense, BM25, hybrid, rerank, multi-query and HyDE should appear');
  assert.match(text, /\b(rejected|not chosen|ruled out|declined)\b/i, 'say which alternative you rejected');
  assert.match(text, /\bms\b|\$/, 'cost belongs in the decision: give a latency or a dollar figure');
  // numbers: at least four numbers in the ADR must come from a results file (yours in results/, or the reference)
  const known = new Set();
  const harvest = o => { if (typeof o === 'number') known.add(o); else if (o && typeof o === 'object') for (const v of Object.values(o)) harvest(v); };
  for (const f of existsSync(path.join(app, 'results')) ? readdirSync(path.join(app, 'results')).filter(x => x.endsWith('.json')) : []) { try { const j = readJson(path.join(app, 'results', f)); harvest(j.overall); harvest(j.byType); harvest(j.cost); } catch { /* not a results file */ } }
  for (const n of ['hybrid', 'hybrid-rerank', 'dense', 'bm25', 'hyde', 'multiquery']) { try { const j = readJson(R(n)); harvest(j.overall); harvest(j.byType); harvest(j.cost); } catch { /* skip */ } }
  const cited = new Set([...text.matchAll(/\d+\.\d+/g)].map(m => Number(m[0])));
  const matches = [...cited].filter(n => [...known].some(v => Math.abs(v - n) < 0.051));
  assert.ok(matches.length >= 4, `the ADR should quote at least four figures with a decimal point that come from the eval results (recall, MRR, dollars). It quotes ${matches.length} that match`);
});
