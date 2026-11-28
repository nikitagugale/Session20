// Lab fixture: the dense (embedding) retriever you start with. Please leave it alone.
// search(query, { k }) -> the k chunks whose embedding is closest to the query's, best first: [{ id, doc, section, text, score }]
import { embed, cosine } from '../../../engine/index.mjs';
import { getIndex } from '../index.mjs';

export function search(query, { k = 5 } = {}) {
  const { chunks, vectors } = getIndex();
  const q = embed(query);
  return chunks.map((c, i) => ({ ...c, score: cosine(q, vectors[i]) })).sort((a, b) => b.score - a.score).slice(0, k);
}
