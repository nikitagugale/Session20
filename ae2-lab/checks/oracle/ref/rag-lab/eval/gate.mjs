// The retrieval regression gate: compare a candidate's results with a baseline's, and fail the build if the candidate is worse or too expensive.
//   node eval/gate.mjs --baseline results/hybrid.json --candidate results/hyde.json
//   --max-drop 2.0        overall recall may fall by this many points (a drop EQUAL to the limit passes)
//   --max-drop-type 5.0   no single question type may fall by more than this
//   --max-ms 400          per-question latency budget      --max-usd 0.005   per-question cost budget
// Exit codes: 0 pass, 1 regression or over budget (it names what), 2 cannot compare (a missing or unreadable file, or different k).
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i > -1 ? args[i + 1] : fallback; };
const num = (name, fallback) => { const v = Number(opt(name, fallback)); return Number.isFinite(v) ? v : fallback; };
const maxDrop = num('max-drop', 2.0);
const maxDropType = num('max-drop-type', 5.0);
const maxMs = num('max-ms', 400);
const maxUsd = num('max-usd', 0.005);
const cannot = msg => { console.error(`GATE CANNOT RUN: ${msg}`); process.exit(2); };

const read = which => {
  const file = opt(which);
  if (!file) cannot(`--${which} <results.json> is missing`);
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return cannot(`cannot read ${file} (${e.code ?? 'not valid JSON'})`); }
};
const base = read('baseline');
const cand = read('candidate');
if (base.k !== cand.k) cannot(`the runs used different k (${base.k} and ${cand.k})`);
const key = `recall@${base.k}`;
if (typeof base.overall?.[key] !== 'number' || typeof cand.overall?.[key] !== 'number') cannot(`a results file has no overall ${key}`);

const problems = [];
const round = x => Math.round(x * 10) / 10;
const dropOverall = round(base.overall[key] - cand.overall[key]);
if (dropOverall > maxDrop) problems.push(`overall ${key} fell ${dropOverall} points (${base.overall[key]} to ${cand.overall[key]}), limit ${maxDrop}`);
for (const [type, b] of Object.entries(base.byType ?? {})) {
  const c = cand.byType?.[type];
  if (!c) { problems.push(`question type "${type}" is missing from the candidate`); continue; }
  const d = round(b[key] - c[key]);
  if (d > maxDropType) problems.push(`slice "${type}" ${key} fell ${d} points (${b[key]} to ${c[key]}), limit ${maxDropType}`);
}
if (cand.cost?.perQueryMs > maxMs) problems.push(`latency ${cand.cost.perQueryMs} ms per question is over the budget of ${maxMs} ms`);
if (cand.cost?.perQueryUsd > maxUsd) problems.push(`cost $${cand.cost.perQueryUsd} per question is over the budget of $${maxUsd}`);

console.log(`baseline ${base.retriever} (${base.overall[key]})  vs  candidate ${cand.retriever} (${cand.overall[key]})   [${key}, limits: ${maxDrop} overall, ${maxDropType} per type, ${maxMs} ms, $${maxUsd}]`);
if (problems.length) { for (const p of problems) console.log(`  FAIL  ${p}`); console.log(`\nGATE FAILED (${problems.length})`); process.exitCode = 1; }
else console.log('\nGATE PASSED');
