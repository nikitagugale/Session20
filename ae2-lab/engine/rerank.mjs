// Lab engine. A stand-in for a cross-encoder reranker. It reads the query and ONE passage TOGETHER, so it can see things a single
// embedding cannot: an exact code, a number that must match, a phrase that appears in both. It is slower than an embedding, because it
// has to run once for every (query, passage) pair, and the meter charges for that.
import { features } from './embed.mjs';
import { LEXICON, STOP } from './lexicon.mjs';
import { meter } from './meter.mjs';

const WORD = /[a-z0-9₹]+(?:-[a-z0-9]+)*/g;
const CODE = /\b[a-z]+-\d+\b/g;
const content = t => (t.toLowerCase().match(WORD) ?? []).filter(w => !STOP.has(w) || LEXICON.has(w));
const bigrams = ws => new Set(ws.slice(1).map((w, i) => `${ws[i]} ${w}`));

/** rerank(query, passages) -> [{ id, score }] best first. passages: [{ id, text }]. Costs one cross-encoder pass for each passage. */
export function rerank(query, passages) {
  meter.rerank(passages.length);
  const q = query.toLowerCase();
  const qFeatures = features(query).filter(([k]) => !k.startsWith('p:'));
  const qWeight = qFeatures.reduce((a, [, w]) => a + w, 0) || 1;
  const qCodes = [...q.matchAll(CODE)].map(m => m[0]);
  const qNums = new Set(q.match(/\d+/g) ?? []);
  const qBi = bigrams(content(query));
  const scored = passages.map(p => {
    const text = p.text.toLowerCase();
    const pSet = new Set(features(p.text).map(([k]) => k));
    let overlap = 0;
    for (const [k, w] of qFeatures) if (pSet.has(k)) overlap += w;
    let s = 0.55 * (overlap / qWeight);
    for (const c of qCodes) if (text.includes(c)) s += 0.6;
    const headCodes = [...(text.split('\n')[0]).matchAll(CODE)].map(m => m[0]);
    if (qCodes.length && headCodes.length && !headCodes.some(h => qCodes.includes(h))) s -= 0.25;     // it is about a different plan or error
    const pNums = new Set(text.match(/\d+/g) ?? []);
    for (const n of qNums) if (pNums.has(n)) s += 0.08;
    let b = 0; for (const g of bigrams(content(p.text))) if (qBi.has(g)) b += 1;
    s += Math.min(0.36, 0.12 * b);
    return { id: p.id, score: Number(Math.max(0, Math.min(1.5, s)).toFixed(4)) };
  });
  return scored.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}
