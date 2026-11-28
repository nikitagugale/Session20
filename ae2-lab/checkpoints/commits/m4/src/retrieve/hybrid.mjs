// Hybrid search: run the dense retriever and BM25, then FUSE the two ranked lists with Reciprocal Rank Fusion (RRF).
// A chunk fused score is the sum over the lists of  1 / (C + rank).  Only RANKS are used, so the two scores never have to be on the same scale.
import { search as dense } from './dense.mjs';
import { search as bm25 } from './bm25.mjs';

export const RRF_C = 5;

/** fuse(lists, { k, c }) -> the best k chunks across several ranked lists (each list: best first, with an `id`). */
export function fuse(lists, { k = 5, c = RRF_C } = {}) {
  const score = new Map();
  const keep = new Map();
  for (const list of lists) {
    list.forEach((hit, i) => {
      score.set(hit.id, (score.get(hit.id) ?? 0) + 1 / (c + i + 1));
      if (!keep.has(hit.id)) keep.set(hit.id, hit);
    });
  }
  return [...score].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, k).map(([id, s]) => ({ ...keep.get(id), score: s }));
}

export function search(query, { k = 5, pool = 10 } = {}) {
  return fuse([dense(query, { k: pool }), bm25(query, { k: pool })], { k });
}
