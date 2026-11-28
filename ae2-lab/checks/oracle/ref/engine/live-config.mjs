// Lab engine, live mode: which real models it uses, and the safety cap. Read by index.mjs, live.mjs and live-worker.mjs.
//   AE2_ENGINE=auto (the DEFAULT)  real models when a key is set and the services answer, the stand-in models when not: nothing breaks without a key
//   AE2_ENGINE=live                real models only: no fallback, a clear stop if they are not available
//   AE2_ENGINE=standin             the stand-in models only: instant, free, and the numbers on the cards
//   export OPENROUTER_API_KEY=...                     YOUR key, in your terminal, for this session only. NEVER put it in a file, a prompt, the chat or Claude.
//   export LLM_MODEL=anthropic/claude-haiku-5.5       optional: the language model (rewrites, answers, the Ragas judge)
//   export EMBED_MODEL=openai/text-embedding-3-small  optional: the embedding model
//   export RERANK_MODEL=cohere/rerank-v3.5            optional: the cross-encoder reranker. The default is `auto`: Cohere's cross-encoder, or the language model
//                                                     (RERANK_MODEL=llm: one call per question) when the cross-encoder is not available to your account
//   export AE2_LIVE_MAX_USD=0.50                      optional: the most this process may spend before it stops
//   export AE2_LIVE_CACHE=off                         optional: do not keep answers on disk (the default keeps them in .lab/live-cache.jsonl)
// Prefer Groq for the language-model jobs? Set  LLM_PROVIDER=groq  and  GROQ_API_KEY=...  (the model defaults to openai/gpt-oss-20b).
// Groq has no embedding or reranking service, so the embedder still needs OPENROUTER_API_KEY, and the reranker is RERANK_MODEL=llm.
const w = String(process.env.AE2_ENGINE ?? 'auto').toLowerCase().replace('-', '');
export const WANT = w === 'live' ? 'live' : w === 'standin' ? 'standin' : 'auto';
export const COHERE = 'cohere/rerank-v3.5';
export const OPENROUTER_URL = process.env.LLM_BASE_URL ?? 'https://openrouter.ai/api/v1';
export const GROQ_URL = 'https://api.groq.com/openai/v1';
export const PROVIDER = process.env.LLM_PROVIDER === 'groq' ? 'groq' : 'openrouter';       // who answers the language-model jobs
export const MODELS = {
  chat: process.env.LLM_MODEL ?? (PROVIDER === 'groq' ? 'openai/gpt-oss-20b' : 'anthropic/claude-haiku-5.5'),
  embed: process.env.EMBED_MODEL ?? 'openai/text-embedding-3-small',
  rerank: process.env.RERANK_MODEL ?? (PROVIDER === 'groq' ? 'llm' : 'auto'),
};
export const CAP_USD = Number(process.env.AE2_LIVE_MAX_USD ?? 0.5);
export const keyFor = provider => process.env[provider === 'groq' ? 'GROQ_API_KEY' : 'OPENROUTER_API_KEY'];
// Only a FALLBACK, used when the service does not say what a call cost (USD per million tokens; the reranker is priced per search). The meter says when it had to guess.
export const FALLBACK_PRICE = { chat: { in: 0.1, out: 0.5 }, embed: { in: 0.02 }, rerankPerSearch: 0.002 };
export const NO_KEY = 'Live mode needs your own OpenRouter key. In your terminal run:  export OPENROUTER_API_KEY=<your key>  (never put it in a file, a prompt, the chat or Claude), then try again.\nWithout a key the lab still runs, on the stand-in models: just leave live mode off.';
export const NO_GROQ_KEY = 'LLM_PROVIDER=groq needs your own Groq key as well. In your terminal run:  export GROQ_API_KEY=<your key>  (never put it in a file, a prompt, the chat or Claude), then try again.';
export class LiveError extends Error { constructor(code, message) { super(message); this.code = code; } }
