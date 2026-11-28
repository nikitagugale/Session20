// Multi-query and HyDE: search with more than the question as typed. Each makes exactly ONE language-model call to rewrite.
import { expand, hyde } from '../../../engine/index.mjs';
import { search as hybrid } from './hybrid.mjs';
import { fuse } from './hybrid.mjs';

/** One language-model call writes up to n sharper queries; hybrid searches once for each, and the lists are fused. */
export async function searchMulti(query, { k = 5, pool = 10, n = 3 } = {}) {
  const rewrites = [...new Set(await expand(query, n))].slice(0, n);
  const queries = rewrites.length ? rewrites : [query];
  return fuse(queries.map(q => hybrid(q, { k: pool, pool })), { k });
}

/** One language-model call writes a hypothetical answer; hybrid searches with that text instead of the question. */
export async function searchHyde(query, { k = 5, pool = 10 } = {}) {
  const hypothetical = await hyde(query);
  return hybrid(hypothetical || query, { k, pool });
}
