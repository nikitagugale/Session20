// Lab fixture: please leave it alone. Builds the search index ONCE: load the documents, chunk them with YOUR chunker, embed every chunk.
// Building the index calls the embedding model for every chunk (in one batch on real models), so reset the meter after it if you want to measure only what a question costs.
import { embedMany } from '../../engine/index.mjs';
import { loadDocs } from './load.mjs';
import { chunkDocs } from './chunk.mjs';

let cached = null;
export function getIndex() {
  if (!cached) {
    const docs = loadDocs();
    const chunks = chunkDocs(docs);
    cached = { docs, chunks, vectors: embedMany(chunks.map(c => c.text)) };
  }
  return cached;
}
export function resetIndex() { cached = null; }
