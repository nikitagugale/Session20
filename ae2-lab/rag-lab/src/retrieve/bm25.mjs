// BM25 keyword search over the index's chunks. Statistics are built once and reused; nothing is mutated.
import { getIndex } from '../index.mjs';

export const K1 = 1.5;
export const B = 0.75;
const STOP = new Set('a an the is are was were be of to in on for and or it its this that what how do does did my i me you your with at by as from can about tell'.split(' '));

// Codes such as E-5012 or UP-24 stay one token (hyphen kept inside a word). Lowercased, stop words dropped.
export const tokenize = text => (text.toLowerCase().match(/[a-z0-9₹]+(?:-[a-z0-9]+)*/g) ?? []).filter(t => !STOP.has(t));

let stats = null;
let statsFor = null;
function build(chunks) {
  const docs = chunks.map(c => {
    const tf = new Map();
    const toks = tokenize(c.text);
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { tf, len: toks.length };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avgLen = docs.reduce((a, d) => a + d.len, 0) / (docs.length || 1);
  return { docs, df, avgLen, N: docs.length };
}

export function search(query, { k = 5 } = {}) {
  const { chunks } = getIndex();
  if (statsFor !== chunks) { stats = build(chunks); statsFor = chunks; }
  const { docs, df, avgLen, N } = stats;
  const q = [...new Set(tokenize(query))].filter(t => df.has(t));
  const scored = [];
  docs.forEach((d, i) => {
    let score = 0;
    for (const t of q) {
      const f = d.tf.get(t);
      if (!f) continue;
      const n = df.get(t);
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * (f * (K1 + 1)) / (f + K1 * (1 - B + B * d.len / avgLen));
    }
    if (score > 0) scored.push({ ...chunks[i], score });
  });
  return scored.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1)).slice(0, k);
}
