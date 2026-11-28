// Hybrid search, then a cross-encoder RERANK. Cast a wide net with the cheap searches (the POOL), then let the slow, careful model read
// each candidate TOGETHER with the question and put the best at the top. The reranker is charged once per candidate, so the pool size is a cost dial.
import { rerank } from '../../../engine/index.mjs';
import { search as hybrid } from './hybrid.mjs';

export function search(query, { k = 5, pool = 10 } = {}) {
  const candidates = hybrid(query, { k: pool, pool });
  const scores = new Map(rerank(query, candidates.map(c => ({ id: c.id, text: c.text }))).map(r => [r.id, r.score]));
  return candidates.map(c => ({ ...c, score: scores.get(c.id) })).sort((a, b) => b.score - a.score).slice(0, k);
}
