// The milestones, in one place: the lab runner, `npm run hint`, `npm run progress` and `npm run help` all read this.
// `hintMinutes` are the times (minutes after you start the milestone) when each hint opens. They are a nudge, not a lock.
// `targetMinutes` is the pace to aim for. Milestones 1 to 4 are one block of work, and 5 to 8 are another.
export const MILESTONES = [
  { n: 1, title: 'Build the retrieval eval harness', check: 'a harness that scores a retriever on the golden set (recall@k and MRR, overall and by question type) and reports what each question costs', hintMinutes: [6, 9, 11], targetMinutes: 13, block: 'A' },
  { n: 2, title: 'Chunk with context', check: 'a chunker whose every chunk names its document and section, loses no text, and lifts the dense baseline', hintMinutes: [5, 7, 9], targetMinutes: 10, block: 'A' },
  { n: 3, title: 'Add BM25 keyword search', check: 'a BM25 retriever that finds an exact code that the dense retriever misses, and ranks by rare words', hintMinutes: [6, 9, 11], targetMinutes: 12, block: 'A' },
  { n: 4, title: 'Fuse the two with RRF', check: 'a hybrid retriever (dense plus BM25, fused by Reciprocal Rank Fusion) that beats either one alone', hintMinutes: [5, 8, 10], targetMinutes: 11, block: 'A' },
  { n: 5, title: 'Rerank the candidates', check: 'a reranking retriever: hybrid candidates re-scored by the cross-encoder, with a pool size that you control and that is not wasteful', hintMinutes: [4, 6, 8], targetMinutes: 9, block: 'B' },
  { n: 6, title: 'Try multi-query and HyDE', check: 'a multi-query retriever and a HyDE retriever, each a function you can run through the harness, each costing exactly one model call to rewrite', hintMinutes: [5, 7, 9], targetMinutes: 10, block: 'B' },
  { n: 7, title: 'Score the answers with Ragas', check: 'a Ragas-style scorer for the whole pipeline: context recall, context precision, faithfulness and answer relevancy, overall and by type', hintMinutes: [5, 8, 10], targetMinutes: 11, block: 'B' },
  { n: 8, title: 'Gate it and write the ADR', check: 'a regression gate that fails a worse or too-expensive retriever and names why, and an ADR that records the decision with numbers', hintMinutes: [6, 9, 11], targetMinutes: 12, block: 'B' },
  { n: 9, title: 'Homework: grow the golden set', check: 'a golden set with eight more compound questions, valid and answerable, run through the harness again', hintMinutes: [10, 20, 30], targetMinutes: 60, block: 'homework' },
];

export const titleOf = n => MILESTONES.find(m => m.n === Number(n))?.title ?? `Milestone ${n}`;
