// BM25: keyword search that rewards RARE words. A word that is in few chunks (E-5012, UP-24) counts for a lot; a word that is everywhere (plan, the) counts for little.
//   score(chunk) = sum over query words w of  idf(w) * tf * (K1 + 1) / (tf + K1 * (1 - B + B * length / averageLength))
import { getIndex } from '../index.mjs';

const K1 = 1.5;
const B = 0.75;
const tokenize = text => text.toLowerCase().match(/[a-z0-9₹]+(?:-[a-z0-9]+)*/g) ?? [];

let cache = null;
function stats() {
  const { chunks } = getIndex();
  if (cache?.chunks === chunks) return cache;
  const tfs = chunks.map(c => { const m = new Map(); for (const t of tokenize(c.text)) m.set(t, (m.get(t) ?? 0) + 1); return m; });
  const lengths = chunks.map(c => tokenize(c.text).length);
  const df = new Map();
  for (const m of tfs) for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  cache = { chunks, tfs, lengths, df, avg: lengths.reduce((a, b) => a + b, 0) / lengths.length };
  return cache;
}

export function search(query, { k = 5 } = {}) {
  const { chunks, tfs, lengths, df, avg } = stats();
  const N = chunks.length;
  const words = [...new Set(tokenize(query))];
  const scored = chunks.map((c, i) => {
    let score = 0;
    for (const w of words) {
      const tf = tfs[i].get(w);
      if (!tf) continue;
      const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
      score += idf * (tf * (K1 + 1)) / (tf + K1 * (1 - B + B * lengths[i] / avg));
    }
    return { ...c, score };
  });
  return scored.filter(c => c.score > 0).sort((a, b) => b.score - a.score).slice(0, k);
}
