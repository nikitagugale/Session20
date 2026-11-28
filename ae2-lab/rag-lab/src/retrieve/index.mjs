// Lab fixture: please leave it alone. The registry of retrievers. The eval scripts ask for one by name: `--retriever hybrid`.
// A retriever is a function  search(query, { k }) -> [{ id, doc, section, text, score }]  (it may be async). Yours plug in as you write them.
import { readFileSync } from 'node:fs';

const LOADERS = {
  dense: () => import('./dense.mjs').then(m => m.search),
  bm25: () => import('./bm25.mjs').then(m => m.search),
  hybrid: () => import('./hybrid.mjs').then(m => m.search),
  'hybrid-rerank': () => import('./rerank.mjs').then(m => m.search),
  multiquery: () => import('./multi.mjs').then(m => m.searchMulti),
  hyde: () => import('./multi.mjs').then(m => m.searchHyde),
};
export const NAMES = Object.keys(LOADERS);

export async function getRetriever(name) {
  // "fixture" replays rankings from a file (the path is in AE2_FIXTURE). The lab's own checks use it to test your scoring without any search. It is not in NAMES.
  if (name === 'fixture' && process.env.AE2_FIXTURE) {
    const rankings = JSON.parse(readFileSync(process.env.AE2_FIXTURE, 'utf8'));
    return (question, { k = 5 } = {}) => (rankings[question] ?? []).slice(0, k).map((section, i) => ({ id: `${section}~f${i}`, doc: section.split('#')[0], section, text: '', score: 1 - i / 100 }));
  }
  if (!LOADERS[name]) throw new Error(`unknown retriever "${name}". Use one of: ${NAMES.join(', ')}`);
  return LOADERS[name]();
}
