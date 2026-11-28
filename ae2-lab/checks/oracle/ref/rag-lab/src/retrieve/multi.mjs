// Two ways to search with more than the question as typed. Both cost language-model calls, which is why they are options and not the default.
//   multi-query: ask a model to rewrite the question as a few sharper queries (one for each part), search with each, and fuse the lists.
//   HyDE:        ask a model to write a HYPOTHETICAL answer, and search with that as well. The made-up answer uses the words the real one will use.
import { expand, hyde } from '../../../engine/index.mjs';
import { search as hybrid, fuse } from './hybrid.mjs';

export function searchMulti(query, { k = 5, pool = 10, n = 3 } = {}) {
  return fuse(expand(query, n).map(q => hybrid(q, { k: pool, pool })), { k });
}

export function searchHyde(query, { k = 5, pool = 10 } = {}) {
  return fuse([hybrid(hyde(query), { k: pool, pool }), hybrid(query, { k: pool, pool })], { k });
}
