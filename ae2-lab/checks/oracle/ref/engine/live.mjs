// Lab engine, LIVE mode: the same functions as the stand-in models (embed, embedMany, rerank, expand, hyde, answer, ragas), but answered by real models through
// OpenRouter (and, for the language-model jobs, optionally Groq) with YOUR OWN key. Your code does not change: they are still plain, synchronous calls. A worker thread
// (live-worker.mjs) does the network work while this thread waits for it. index.mjs decides when to use this file (the default: whenever your key is set and works).
//
// What is different from the stand-ins, and why it matters:
//   * The numbers are REAL and they are NOT the stand-in numbers: a real embedder, reranker and judge behave differently, they cost real money, and they take real time.
//   * The meter reports what the service said each call cost and how long it took (a re-run from the local cache reports the same cost, not zero).
//   * Real models are not perfectly repeatable. The local cache (.lab/live-cache.jsonl) keeps the first answer, so a re-run gives the same numbers.
//   * There is a spend cap (AE2_LIVE_MAX_USD, default 0.50 dollars for this process): past it, the next call stops with an error.
import { Worker, MessageChannel, receiveMessageOnPort } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { MODELS, PROVIDER, COHERE, OPENROUTER_URL, CAP_USD, NO_KEY, NO_GROQ_KEY, LiveError, keyFor } from './live-config.mjs';

if (!keyFor('openrouter')) { console.error(NO_KEY); process.exit(2); }                         // the embedder always needs it
if (PROVIDER === 'groq' && !keyFor('groq')) { console.error(NO_GROQ_KEY); process.exit(2); }
// A live-mode failure (a refused key, no credit, a timeout, the spend cap) ends the run with one clear sentence, not a stack trace.
const stopOnLiveError = e => { if (e instanceof LiveError) { console.error(`\nlive mode stopped: ${e.message}\nThe answers so far are cached, so a re-run carries on from here. For the stand-in models:  AE2_ENGINE=standin`); process.exit(1); } throw e; };
process.on('uncaughtException', stopOnLiveError);
process.on('unhandledRejection', stopOnLiveError);

export const DIM = 1536;                                           // the size of the default embedding model's vectors; nothing in the lab depends on it
export function cosine(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

// ---------------------------------------------------------------------------------------------------- the bridge: a synchronous call to the worker
let bridge = null;
function open() {
  if (bridge) return bridge;
  const flag = new Int32Array(new SharedArrayBuffer(4));
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(new URL('./live-worker.mjs', import.meta.url), { workerData: { port: port2, sab: flag.buffer }, transferList: [port2] });
  worker.unref(); port1.unref();
  bridge = { worker, port: port1, flag };
  return bridge;
}
const life = { calls: 0, cached: 0, spent: 0, replayed: 0, ms: 0, est: false, show: false };      // for the whole process
const used = { embed: 0, rerank: 0, llm: 0, ms: 0, usd: 0, calls: 0, cacheHits: 0 };             // since the last meter.reset()

function rawCall(op, payload) {
  const { worker, port, flag } = open();
  Atomics.store(flag, 0, 0);
  worker.postMessage({ op, payload });
  if (Atomics.wait(flag, 0, 0, 150000) === 'timed-out') throw new LiveError('timeout', 'the model service did not answer within 150 seconds');
  const m = receiveMessageOnPort(port);
  if (!m) throw new LiveError('lost', 'the live engine lost a reply: run the command again');
  const r = m.message;
  if (!r.ok) throw new LiveError(r.error.code, r.error.message);
  return r;
}
function call(op, payload) {
  const r = rawCall(op, payload);
  life.calls += r.calls; life.cached += r.hits; life.ms += r.wall ?? 0; life.est ||= !!r.est;
  used.calls += r.calls; used.cacheHits += r.hits; used.ms += r.ms; used.usd += r.usd;           // a cached call reports what it originally cost, so that a re-run measures the same
  life.replayed += Math.max(0, r.usd - r.spent); life.spent += r.spent;
  if (life.spent > CAP_USD) throw new LiveError('cap', `this run has spent $${life.spent.toFixed(4)}, over the cap of $${CAP_USD.toFixed(2)} (AE2_LIVE_MAX_USD). Nothing is lost: the answers so far are cached, so run it again with a higher cap to carry on.`);
  return r;
}

// ---------------------------------------------------------------------------------------------------- the probe: can the real models be used right now? (cached in .lab/live-probe.json)
let probed = null;
const LABEL = { embed: 'the embedding model', chat: 'the language model', rerank: 'the reranker' };
export function ensureProbe() {
  if (probed) return probed;
  const cacheOn = process.env.AE2_LIVE_CACHE !== 'off';
  const dir = path.join(process.cwd(), '.lab'), file = path.join(dir, 'live-probe.json');
  const id = createHash('sha256').update([keyFor('openrouter'), keyFor('groq') ?? '', PROVIDER, MODELS.chat, MODELS.embed, MODELS.rerank, OPENROUTER_URL].join('|')).digest('hex').slice(0, 16);   // changes when the key or a model does
  if (cacheOn && existsSync(file)) {
    try {
      const rec = JSON.parse(readFileSync(file, 'utf8'));
      if (rec.id === id && Date.now() - rec.at < (rec.ok ? 6 * 3600e3 : 300e3)) { if (rec.ok && rec.rerank) rawCall('config', { rerank: rec.rerank }); return (probed = { ...rec, fromCache: true }); }
    } catch { /* an unreadable record: probe again */ }
  }
  let rec;
  try {
    const v = rawCall('probe', {}).value;
    const bad = ['embed', 'chat', 'rerank'].find(k => !v[k].ok);
    rec = { id, at: Date.now(), ok: !bad, rerank: v.rerank.choice, note: v.rerank.note ?? '', reason: bad ? `${LABEL[bad]} did not answer: ${v[bad].message}` : '' };
  } catch (e) { rec = { id, at: Date.now(), ok: false, rerank: null, note: '', reason: e.message ?? String(e) }; }
  if (cacheOn) { try { mkdirSync(dir, { recursive: true }); writeFileSync(file, JSON.stringify(rec)); } catch { /* read-only folder: probe again next time */ } }
  return (probed = rec);
}
export const rerankModel = () => probed?.rerank ?? (MODELS.rerank === 'auto' ? COHERE : MODELS.rerank);
export const describe = () => `real models: language model ${MODELS.chat}${PROVIDER === 'groq' ? ' (Groq)' : ''}, embeddings ${MODELS.embed}, reranker ${rerankModel() === 'llm' ? 'the language model' : rerankModel()}`;
export function activate() { life.show = true; }                  // index.mjs calls this when live mode is the engine in use: only then is the summary printed at exit
process.on('exit', () => {
  if (!life.show || !life.calls) return;
  process.stderr.write(`[live engine] ${life.calls} model calls (${life.cached} from the local cache), $${life.spent.toFixed(4)} spent this run${life.replayed > 0.00005 ? ` (+$${life.replayed.toFixed(4)} of earlier cost replayed from the cache)` : ''}, ${(life.ms / 1000).toFixed(1)} s waiting for the models · chat ${MODELS.chat}${PROVIDER === 'groq' ? ' (Groq)' : ''} · embeddings ${MODELS.embed} · rerank ${rerankModel() === 'llm' ? 'by the language model' : rerankModel()}${life.est ? ' · some prices were estimated' : ''}\n`);
});

// ---------------------------------------------------------------------------------------------------- the meter
export const meter = {
  embed(n = 1) { used.embed += n; },
  rerank(pairs) { used.rerank += pairs; },
  llm(n = 1) { used.llm += n; },
  reset() { Object.assign(used, { embed: 0, rerank: 0, llm: 0, ms: 0, usd: 0, calls: 0, cacheHits: 0 }); },
  /** What has been used since the last reset: real cost and real time (calls answered from the cache report what they originally cost). */
  snapshot() {
    return { embedCalls: used.embed, rerankPairs: used.rerank, llmCalls: used.llm, ms: Math.round(used.ms), usd: Number(used.usd.toFixed(5)), serviceCalls: used.calls, cacheHits: used.cacheHits };
  },
};

// ---------------------------------------------------------------------------------------------------- the functions
export function embed(text) { meter.embed(); return Float32Array.from(call('embed', { text }).value); }
/** embedMany(texts) -> one vector for each text, in order. The same as calling embed() for each, but the real service gets them in batches: the index build takes seconds, not minutes. */
export function embedMany(texts) { if (!texts.length) return []; meter.embed(texts.length); return call('embedMany', { texts }).value.map(v => Float32Array.from(v)); }

/** rerank(query, passages) -> [{ id, score }] best first. passages: [{ id, text }]. One call to the reranker, which scores every passage against the query. */
export function rerank(query, passages) {
  meter.rerank(passages.length);
  if (!passages.length) return [];
  const scores = call('rerank', { query, docs: passages.map(p => p.text) }).value;
  return passages.map((p, i) => ({ id: p.id, score: Number((scores[i] ?? 0).toFixed(4)) })).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}

export function expand(query, n = 3) { meter.llm(); return call('expand', { query, n }).value; }
export function hyde(query) { meter.llm(); return call('hyde', { query }).value; }
/** answer(question, contexts) -> { text, grounded }. contexts: [{ id, text }]. `grounded` is a guess from the wording: false when the model says it could not find the answer. */
export function answer(question, contexts) { meter.llm(); return call('answer', { question, contexts: contexts.map(c => c.text) }).value; }
/** ragas({ question, answer, contexts, facts, gold }) -> the four scores. Four judge calls, each by the language model. `gold` is not used: a real judge reads the passages. */
export function ragas({ question, answer: a, contexts, facts = [] }) { meter.llm(4); return call('ragas', { question, answer: a, contexts: contexts.map(c => c.text), facts }).value; }
