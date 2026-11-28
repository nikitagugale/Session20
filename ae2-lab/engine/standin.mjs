// Lab engine: the stand-in "vendor" models, in one place. index.mjs picks these when live mode is off or not available.
import { embed } from './embed.mjs';
export { embed, cosine, DIM } from './embed.mjs';
export { rerank } from './rerank.mjs';
export { expand, hyde, answer } from './llm.mjs';
export { ragas } from './judge.mjs';
export { meter } from './meter.mjs';
/** embedMany(texts) -> one vector for each text: the same as calling embed() for each (and the meter counts the same). */
export const embedMany = texts => texts.map(t => embed(t));
