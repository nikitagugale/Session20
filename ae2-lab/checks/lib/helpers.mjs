// Shared by the hidden milestone checks. `npm run step -- N` copies one check into the learner's tests/steps/, runs it from the learner's folder, and removes it.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const app = process.cwd();                                  // lab.mjs runs every check with the learner's folder as the working directory
export const kit = path.resolve(app, '..');
export const oracleApp = path.join(kit, 'checks', 'oracle', 'ref', 'rag-lab');
export const tmpDir = () => mkdtempSync(path.join(os.tmpdir(), 'ae2-check-'));
export const imp = rel => import(pathToFileURL(path.join(app, rel)).href);               // the learner's code
export const impOracle = rel => import(pathToFileURL(path.join(oracleApp, rel)).href);   // the reference solution
export const engine = () => import(pathToFileURL(path.join(kit, 'engine', 'index.mjs')).href);
export const readJson = f => JSON.parse(readFileSync(f, 'utf8'));
export const writeJson = (f, o) => writeFileSync(f, JSON.stringify(o));

export function run(args, { cwd = app, env = {}, timeout = 180000 } = {}) {
  const e = { ...process.env, ...env }; delete e.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout, env: e });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

/** The golden questions of the ORIGINAL set (the first 30 ids), so a learner who has grown their own set in milestone 9 does not move the thresholds. */
export const ORIGINAL_IDS = new Set(['c-01', 'c-02', 'c-03', 'c-04', 'c-05', 'c-06', 'c-07', 'c-08', 's-01', 's-02', 's-03', 's-04', 's-05', 's-06', 's-07', 's-08', 's-09', 's-10', 'n-01', 'n-02', 'n-03', 'n-04', 'n-05', 'n-06', 'm-01', 'm-02', 'm-03', 'm-04', 'm-05', 'm-06']);
export async function originalGolden() {
  const { loadGolden } = await imp('src/load.mjs');
  return loadGolden().filter(g => ORIGINAL_IDS.has(g.id));
}

/** recall@k and MRR, by the definition on the card, computed here independently of the learner's code. */
export function score(golden, rankings, k) {
  const rows = golden.map(g => { const secs = (rankings.get(g.id) ?? []).slice(0, k); const rank = secs.findIndex(s => g.gold.includes(s)) + 1; return { type: g.type, recall: g.gold.filter(s => secs.includes(s)).length / g.gold.length, rr: rank ? 1 / rank : 0 }; });
  const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const sum = rs => ({ recall: mean(rs.map(r => r.recall)), mrr: mean(rs.map(r => r.rr)) });
  const types = [...new Set(rows.map(r => r.type))];
  return { overall: sum(rows), byType: Object.fromEntries(types.map(t => [t, sum(rows.filter(r => r.type === t))])) };
}

/** Run a retriever function over the original golden questions and score it. */
export async function evaluate(search, k = 3) {
  const golden = await originalGolden();
  const rankings = new Map();
  for (const g of golden) rankings.set(g.id, (await search(g.question, { k })).map(h => h.section));
  return score(golden, rankings, k);
}
