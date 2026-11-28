// `npm run retrieve -- "your question" [--retriever bm25] [--k 5]`: just the retrieval, no answer. Lab fixture: please leave it alone.
import { meter } from '../../engine/index.mjs';
import { getIndex } from '../src/index.mjs';
import { getRetriever, NAMES } from '../src/retrieve/index.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i > -1 ? args[i + 1] : fallback; };
const flagValues = new Set(['--retriever', '--k']);
const question = args.filter((a, i) => !a.startsWith('--') && !flagValues.has(args[i - 1])).join(' ').trim();
if (!question) { console.error(`usage: npm run retrieve -- "your question" [--retriever ${NAMES.join('|')}] [--k 5]`); process.exit(2); }
const name = opt('retriever', 'dense');
const k = Number(opt('k', 5));
let search;
try { search = await getRetriever(name); } catch (e) { console.error(e.message); process.exit(2); }
getIndex(); meter.reset();
let hits;
try { hits = await search(question, { k }); } catch (e) { console.error(`${name} failed: ${e.message}`); process.exit(1); }
console.log(`${name}, top ${k} for: ${question}\n`);
hits.forEach((h, i) => console.log(`${i + 1}. ${h.section}   (score ${Number(h.score).toFixed(4)})\n     ${h.text.replace(/\n/g, ' ⏎ ').slice(0, 150)}${h.text.length > 150 ? '…' : ''}`));
const u = meter.snapshot();
console.log(`\ncost: ${u.ms} ms and $${u.usd}  (${u.embedCalls} embeddings, ${u.rerankPairs} rerank pairs, ${u.llmCalls} model calls)   engine: ${u.engine === 'live' ? 'real models' : 'stand-ins'}`);
