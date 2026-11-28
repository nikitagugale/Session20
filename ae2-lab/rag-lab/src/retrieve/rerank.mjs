// Hybrid search for `pool` candidates, then a cross-encoder reads each (query, chunk) pair and reorders them.
// The pool is the cost dial: the reranker runs once per candidate, never over the whole index.
import { rerank } from '../../../engine/index.mjs';
import { search as hybrid } from './hybrid.mjs';

export async function search(query, { k = 5, pool = 10 } = {}) {
  const candidates = hybrid(query, { k: pool, pool });
  if (!candidates.length) return [];
  const ranked = await rerank(query, candidates.map(c => ({ id: c.id, text: c.text })));
  const byId = new Map(candidates.map(c => [c.id, c]));
  return ranked.slice(0, k).map(r => ({ ...byId.get(r.id), score: r.score }));
}
