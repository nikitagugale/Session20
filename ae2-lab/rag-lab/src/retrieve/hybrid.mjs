// Hybrid search: dense + BM25, merged with Reciprocal Rank Fusion (only ranks are used, never the original scores).
import { search as dense } from './dense.mjs';
import { search as bm25 } from './bm25.mjs';

// Chosen by measuring recall@3 on the golden set (c = 1, 2: 96.7%; 3, 5, 10: 93.3%; 20, 60: 91.7%). Small c lets a top rank in one list count for more.
export const RRF_C = 2;

/** lists: ranked arrays of chunks (best first). A chunk at rank r (from 1) scores 1/(c+r) in each list; scores add up. */
export function fuse(lists, { k = 5, c = RRF_C } = {}) {
  const acc = new Map();
  for (const list of lists) {
    list.forEach((chunk, i) => {
      const e = acc.get(chunk.id) ?? { chunk, score: 0 };
      e.score += 1 / (c + i + 1);
      acc.set(chunk.id, e);
    });
  }
  return [...acc.values()]
    .sort((a, b) => b.score - a.score || (a.chunk.id < b.chunk.id ? -1 : 1))
    .slice(0, k)
    .map(({ chunk, score }) => ({ ...chunk, score }));
}

export function search(query, { k = 5, pool = 10 } = {}) {
  return fuse([dense(query, { k: pool }), bm25(query, { k: pool })], { k });
}
