// `npm run compare`: a table of every results file in results/ (the ones from eval/run.mjs and eval/ragas.mjs). Lab fixture: please leave it alone.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { root } from '../src/load.mjs';

const dir = path.join(root, 'results');
const files = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.json')).sort() : [];
if (!files.length) { console.log('No results yet. Run: node eval/run.mjs --retriever dense --k 3 --out results/dense.json'); process.exit(0); }
const pad = (s, n) => String(s).padEnd(n);
const ret = [], rag = [];
for (const f of files) {
  let j; try { j = JSON.parse(readFileSync(path.join(dir, f), 'utf8')); } catch { console.log(`  (skipped ${f}: not valid JSON)`); continue; }
  if (j?.overall && 'faithfulness' in j.overall) rag.push([f, j]); else if (j?.overall) ret.push([f, j]);
}
// which engine made a results file: the harness records meter.snapshot() in `cost`, which says so; a file named live-* is taken as live
const engineOf = (f, j) => (j.cost?.engine === 'live' || (!j.cost?.engine && /^live-/.test(f)) ? 'live' : j.cost?.engine === 'standin' ? 'stand-in' : '-');
if (ret.length) {
  console.log('RETRIEVAL                  recall    mrr    code  semantic  needs-ctx  multi    ms   $/question   engine');
  for (const [f, j] of ret) { const k = `recall@${j.k}`; const t = n => String(j.byType?.[n]?.[k] ?? '-').padEnd(9);
    console.log(`${pad(f.replace('.json', ''), 22)} ${pad(`${j.overall[k]}@${j.k}`, 9)} ${pad(j.overall.mrr, 6)} ${pad(j.byType?.code?.[k] ?? '-', 5)} ${t('semantic')} ${t('needs-context')} ${pad(j.byType?.multi?.[k] ?? '-', 6)} ${pad(j.cost?.perQueryMs ?? '-', 5)} ${pad('$' + (j.cost?.perQueryUsd ?? '-'), 11)}  ${engineOf(f, j)}`); }
}
if (rag.length) {
  console.log('\nRAGAS                      ctx_recall  ctx_precision  faithfulness  relevancy  engine');
  for (const [f, j] of rag) console.log(`${pad(f.replace('.json', ''), 26)} ${pad(j.overall.context_recall, 11)} ${pad(j.overall.context_precision, 14)} ${pad(j.overall.faithfulness, 13)} ${pad(j.overall.answer_relevancy, 10)} ${engineOf(f, j)}`);
}
