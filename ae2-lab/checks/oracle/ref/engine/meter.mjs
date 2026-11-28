// Lab engine. The meter adds up what each model call would cost and how long it would take in a real system.
// The prices and times are made up, but their SHAPE is real: an embedding is cheap, a rerank pair costs more, and a language-model call costs most.
const PRICE = { embed: { ms: 2, usd: 0.00002 }, rerankPair: { ms: 15, usd: 0.0001 }, llm: { ms: 450, usd: 0.002 } };
const state = { embed: 0, rerankPairs: 0, llm: 0 };

export const meter = {
  embed(n = 1) { state.embed += n; },
  rerank(pairs) { state.rerankPairs += pairs; },
  llm(n = 1) { state.llm += n; },
  reset() { state.embed = 0; state.rerankPairs = 0; state.llm = 0; },
  /** What has been used since the last reset. `ms` assumes the calls run one after another. */
  snapshot() {
    const ms = state.embed * PRICE.embed.ms + state.rerankPairs * PRICE.rerankPair.ms + state.llm * PRICE.llm.ms;
    const usd = state.embed * PRICE.embed.usd + state.rerankPairs * PRICE.rerankPair.usd + state.llm * PRICE.llm.usd;
    return { embedCalls: state.embed, rerankPairs: state.rerankPairs, llmCalls: state.llm, ms: Math.round(ms), usd: Number(usd.toFixed(5)) };
  },
};
