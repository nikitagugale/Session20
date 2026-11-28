// Lab engine, live mode: the NETWORK half. It runs in a worker thread so that live.mjs can keep the same plain, synchronous functions as the stand-in models
// (embed, rerank, expand, hyde, answer, ragas): the main thread waits here, the worker talks to the model service. Please leave it alone.
// It keeps answers in .lab/live-cache.jsonl (never a key), and remembers what each call originally cost and how long it took, so that a re-run reports the same cost.
import { parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { OPENROUTER_URL, GROQ_URL, PROVIDER, MODELS, COHERE, FALLBACK_PRICE, NO_KEY, NO_GROQ_KEY, keyFor } from './live-config.mjs';

const { port, sab } = workerData;
const flag = new Int32Array(sab);
const URLS = { openrouter: OPENROUTER_URL, groq: GROQ_URL };
const mask = s => [keyFor('openrouter'), keyFor('groq')].filter(Boolean).reduce((a, k) => a.split(k).join('<key>'), String(s));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = (code, message) => Object.assign(new Error(message), { code });
let PROBING = false;                                                               // while the probe runs: one try, a short time limit
let RERANK = MODELS.rerank === 'auto' ? COHERE : MODELS.rerank;                   // the reranker in use: the probe may switch `auto` to the language model
const unit = v => { const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1; return v.map(x => Number((x / n).toFixed(6))); };

// ---------------------------------------------------------------------------------------------------- the local cache
const CACHE_ON = process.env.AE2_LIVE_CACHE !== 'off';
const cacheDir = path.join(process.cwd(), '.lab');
const cacheFile = path.join(cacheDir, 'live-cache.jsonl');
const cache = new Map();
if (CACHE_ON && existsSync(cacheFile)) {
  for (const line of readFileSync(cacheFile, 'utf8').split('\n')) { if (!line) continue; try { const o = JSON.parse(line); cache.set(o.k, o); } catch { /* a half-written line: ignore it */ } }
}
const keyOf = (op, model, payload) => createHash('sha256').update(`v1|${op}|${model}|${JSON.stringify(payload)}`).digest('hex');
function remember(k, entry) {
  cache.set(k, { k, ...entry });
  if (!CACHE_ON) return;
  try { mkdirSync(cacheDir, { recursive: true }); appendFileSync(cacheFile, JSON.stringify({ k, ...entry }) + '\n'); } catch { /* a read-only folder: carry on without a cache */ }
}

// ---------------------------------------------------------------------------------------------------- one HTTP call, with a time limit and polite retries (it honours Retry-After)
async function post(route, body, what, provider = 'openrouter') {
  const key = keyFor(provider);
  if (!key) throw fail('no_key', provider === 'groq' ? NO_GROQ_KEY : NO_KEY);
  const who = provider === 'groq' ? 'Groq' : 'the model service';
  let last;
  for (let attempt = 0; attempt < (PROBING ? 1 : 6); attempt++) {
    let wait = Math.min(4000, 900 * (attempt + 1));
    try {
      const t0 = performance.now();
      const res = await fetch(`${URLS[provider]}${route}`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'AE2 RAG lab' }, body: JSON.stringify(body), signal: AbortSignal.timeout(PROBING ? 12000 : 45000) });
      if (res.status === 429 || res.status >= 500) {
        const ra = Number(res.headers.get('retry-after'));
        if (Number.isFinite(ra) && ra > 0) wait = Math.min(30000, ra * 1000 + 250);
        last = fail(`http_${res.status}`, `${who} answered ${res.status} to the ${what} call${res.status === 429 ? ' (too many requests: wait a minute, or use a model with a higher limit)' : ''}`);
        await sleep(wait); continue;
      }
      const json = await res.json().catch(() => ({}));
      const msg = String(json?.error?.message ?? '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim().slice(0, 170);
      if (res.status === 401 || res.status === 403) throw fail('auth', `${who} refused your key (${res.status}${msg ? ': ' + msg : ''}). Check ${provider === 'groq' ? 'GROQ_API_KEY' : 'OPENROUTER_API_KEY'}: it may be wrong, switched off or out of credit.`);
      if (res.status === 402) throw fail('credit', `${who} says your account is out of credit (402). ${msg}`);
      if (res.status === 404) throw fail('model', `${who} does not have, or will not let you use, the model for the ${what} call (404). ${msg} Set another with LLM_MODEL, EMBED_MODEL or RERANK_MODEL.`);
      if (!res.ok) throw fail(`http_${res.status}`, `${who} refused the ${what} call (${res.status}): ${msg}`);
      json.__ms = Math.round(performance.now() - t0);                         // the time of THIS request: waiting out a rate limit is not the model's latency
      return json;
    } catch (e) {
      if (e.code && !/^(http_(429|5)|network)/.test(e.code)) throw e;
      last = e.code ? e : fail('network', `could not reach the model service for the ${what} call (${e.name === 'TimeoutError' ? `timed out after ${PROBING ? 12 : 45} s` : e.message})`);
      await sleep(wait);
    }
  }
  throw last;
}

const costOf = (usage, fallbackUsd) => (typeof usage?.cost === 'number' ? { usd: usage.cost, est: false } : { usd: fallbackUsd, est: true });
async function chat(messages, maxTokens, what) {
  const body = { model: MODELS.chat, messages, temperature: 0, max_tokens: maxTokens };
  if (PROVIDER === 'openrouter') body.usage = { include: true };                         // ask the service to report what the call cost
  else if (/gpt-oss/i.test(MODELS.chat)) { body.reasoning_effort = 'low'; body.max_tokens = maxTokens + 400; }   // a reasoning model spends part of the limit thinking first
  const json = await post('/chat/completions', body, what, PROVIDER);
  const text = String(json.choices?.[0]?.message?.content ?? '').trim();
  const u = json.usage ?? {};
  const fb = ((u.prompt_tokens ?? 0) * FALLBACK_PRICE.chat.in + (u.completion_tokens ?? 0) * FALLBACK_PRICE.chat.out) / 1e6;
  return { text, ms: json.__ms, ...costOf(u, fb) };
}
function parseJson(text) {
  const t = String(text ?? '').replace(/```(?:json)?/gi, '').trim();
  const m = t.match(/[\[{][\s\S]*[\]}]/);
  try { return JSON.parse(m ? m[0] : t); } catch { return null; }
}
const numbered = list => list.map((t, i) => `[${i + 1}] ${t}`).join('\n\n');
const JSON_ONLY = 'Reply with JSON only: no markdown fences, no commentary.';

// ---------------------------------------------------------------------------------------------------- the operations. Each returns { value, usd, est }; the wall time of the whole operation is added by run().
const ops = {
  async embed({ text }) {
    const json = await post('/embeddings', { model: MODELS.embed, input: text }, 'embedding', 'openrouter');
    const v = json.data?.[0]?.embedding;
    if (!Array.isArray(v) || !v.length) throw fail('empty', 'the embedding service returned no vector');
    const n = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
    const fb = ((json.usage?.prompt_tokens ?? json.usage?.total_tokens ?? 0) * FALLBACK_PRICE.embed.in) / 1e6;
    return { value: v.map(x => Number((x / n).toFixed(6))), ms: json.__ms, ...costOf(json.usage, fb) };
  },

  async rerank({ query, docs }) {
    if (RERANK === 'llm') {                       // RERANK_MODEL=llm: the language model scores every passage against the query, in one call (a listwise reranker)
      const r = await chat([
        { role: 'system', content: `You rank help-centre passages for a search engine. ${JSON_ONLY}` },
        { role: 'user', content: `Query: ${query}\n\nPassages:\n${numbered(docs)}\n\nScore each passage from 0.0 to 1.0 for how well it answers the query. A passage about a different error code, plan or pack from the one in the query scores near 0. Reply as {"scores":[0.0]} with exactly ${docs.length} entries, in the same order.` },
      ], 40 + 12 * docs.length, 'rerank (language model)');
      const arr = parseJson(r.text)?.scores;
      return { value: docs.map((_, i) => (Number.isFinite(Number(arr?.[i])) ? Math.max(0, Math.min(1, Number(arr[i]))) : 0)), ms: r.ms, usd: r.usd, est: r.est };
    }
    let json;
    try { json = await post('/rerank', { model: RERANK, query, documents: docs, top_n: docs.length }, 'rerank', 'openrouter'); }
    catch (e) { if (e.code === 'credit' || e.code === 'model') e.message += ' To rerank with the language model instead, run:  export RERANK_MODEL=llm'; throw e; }
    const scores = new Array(docs.length).fill(0);
    for (const r of json.results ?? []) if (r.index >= 0 && r.index < docs.length) scores[r.index] = Number(r.relevance_score ?? 0);
    return { value: scores, ms: json.__ms, ...costOf(json.usage, FALLBACK_PRICE.rerankPerSearch * Math.ceil(docs.length / 100)) };
  },

  async expand({ query, n }) {
    const r = await chat([
      { role: 'system', content: `You rewrite a customer's question into short search queries for a phone company's help centre. ${JSON_ONLY}` },
      { role: 'user', content: `Question: ${query}\n\nWrite up to ${n} search queries, one for each distinct thing the question asks. Keep every code (such as E-5012 or UP-24), number and plan name exactly as written. If the question asks only one thing, write one query. Reply as a JSON array of strings.` },
    ], 220, 'query-rewrite');
    const arr = parseJson(r.text);
    const out = Array.isArray(arr) ? [...new Set(arr.map(x => String(x ?? '').trim()).filter(Boolean))].slice(0, n) : [];
    return { value: out.length ? out : [query], ms: r.ms, usd: r.usd, est: r.est };
  },

  async hyde({ query }) {
    const r = await chat([
      { role: 'system', content: 'You write short passages for the help centre of a made-up phone company called Marlow Mobile, in India. Write the passage only.' },
      { role: 'user', content: `Write a short passage (two or three sentences) that could appear in a help-centre article and would answer this customer question. Use plain facts, as an article would, and do not say that it is hypothetical.\n\nQuestion: ${query}` },
    ], 160, 'hypothetical-answer');
    return { value: r.text || query, ms: r.ms, usd: r.usd, est: r.est };
  },

  async answer({ question, contexts }) {
    const r = await chat([
      { role: 'system', content: 'You are the support assistant for Marlow Mobile, a made-up phone company in India. Answer ONLY from the numbered passages. Quote numbers, prices and codes exactly as they appear. If the passages do not contain the answer, say plainly that you could not find it. Keep the answer to one to three sentences.' },
      { role: 'user', content: `Passages:\n${contexts.length ? numbered(contexts) : '(none were found)'}\n\nQuestion: ${question}` },
    ], 220, 'answer');
    return { value: { text: r.text || 'I could not find that.', grounded: !/\b(could not find|couldn't find|cannot find|can't find|not (?:found|covered|mentioned)|no information|do(?:es)? not (?:say|contain|mention))\b/i.test(r.text) }, ms: r.ms, usd: r.usd, est: r.est };
  },

  /** Is each service reachable with this key? Tiny calls, never cached. With RERANK_MODEL=auto it also decides whether the cross-encoder or the language model reranks. */
  async probe() {
    PROBING = true;
    try {
      const st = async fn => { try { await fn(); return { ok: true }; } catch (e) { return { ok: false, code: e.code ?? 'error', message: mask(e.message ?? e) }; } };
      const embed = await st(() => ops.embed({ text: 'probe' }));
      if (!embed.ok) return { value: { embed, chat: { ok: true }, rerank: { ok: true, choice: RERANK } }, usd: 0, est: false };        // the first failure is enough: stop here
      const chatR = await st(() => chat([{ role: 'user', content: 'Reply with the single word OK.' }], 8, 'probe'));
      if (!chatR.ok) return { value: { embed, chat: chatR, rerank: { ok: true, choice: RERANK } }, usd: 0, est: false };
      let rerank = { ok: true, choice: RERANK };
      if (RERANK !== 'llm') {
        rerank = await st(() => ops.rerank({ query: 'probe', docs: ['a', 'b'] })); rerank.choice = RERANK;
        if (!rerank.ok && MODELS.rerank === 'auto') { RERANK = 'llm'; rerank = { ok: true, choice: 'llm', note: 'the cross-encoder is not available to this account, so the language model does the reranking' }; }
      }
      return { value: { embed, chat: chatR, rerank }, usd: 0, est: false };
    } finally { PROBING = false; }
  },
  async config({ rerank }) { if (rerank) RERANK = rerank; return { value: true, usd: 0, est: false }; },

  /** The four Ragas scores, each judged by a language model (the same four jobs real Ragas gives it), run side by side. */
  async ragas({ question, answer, contexts, facts }) {
    const passages = contexts.length ? numbered(contexts) : '(none)';
    const sys = `You are a strict evaluator of answers written by a retrieval-augmented support bot. ${JSON_ONLY}`;
    const [faith, relev, prec, recall] = await Promise.all([
      chat([{ role: 'system', content: sys }, { role: 'user', content: `Passages:\n${passages}\n\nAnswer:\n${answer}\n\nSplit the answer into its separate factual claims (ignore greetings and filler). For each claim say whether the passages, on their own, support it. Reply as {"claims":[{"claim":"...","supported":true}]}.` }], 500, 'judge: faithfulness'),
      chat([{ role: 'system', content: sys }, { role: 'user', content: `Question: ${question}\n\nAnswer:\n${answer}\n\nOn a scale from 0.0 to 1.0, how directly and completely does the answer address the question? 1.0 means it fully answers it, 0.0 means it is unrelated or refuses to answer. Reply as {"score":0.0}.` }], 60, 'judge: answer relevancy'),
      chat([{ role: 'system', content: sys }, { role: 'user', content: `Question: ${question}\n\nFacts a complete answer needs:\n${facts.length ? facts.map(f => `- ${f}`).join('\n') : '(none given)'}\n\nPassages, in the order they were retrieved:\n${passages}\n\nFor each passage, in order, say whether it is useful for answering the question: it states, or directly supports, one of the needed facts. Reply as {"useful":[true,false]} with exactly ${contexts.length} entries.` }], 120, 'judge: context precision'),
      chat([{ role: 'system', content: sys }, { role: 'user', content: `Passages:\n${passages}\n\nFor each of these needed facts, say whether the passages state it, or directly support it:\n${facts.map((f, i) => `${i + 1}. ${f}`).join('\n') || '(none)'}\n\nReply as {"found":[true,false]} with exactly ${facts.length} entries.` }], 120, 'judge: context recall'),
    ]);
    const claims = parseJson(faith.text)?.claims;
    const faithfulness = Array.isArray(claims) && claims.length ? claims.filter(c => c?.supported === true).length / claims.length : 0;
    const rs = Number(parseJson(relev.text)?.score);
    const answer_relevancy = Number.isFinite(rs) ? Math.max(0, Math.min(1, rs)) : 0;
    const useful = parseJson(prec.text)?.useful;
    let seen = 0, sum = 0;
    if (Array.isArray(useful)) useful.slice(0, contexts.length).forEach((u, i) => { if (u === true) { seen += 1; sum += seen / (i + 1); } });
    const context_precision = seen ? sum / seen : 0;
    const found = parseJson(recall.text)?.found;
    const context_recall = Array.isArray(found) && facts.length ? found.slice(0, facts.length).filter(x => x === true).length / facts.length : 0;
    const r4 = x => Number(x.toFixed(4));
    return { value: { faithfulness: r4(faithfulness), answer_relevancy: r4(answer_relevancy), context_precision: r4(context_precision), context_recall: r4(context_recall) }, ms: Math.max(faith.ms, relev.ms, prec.ms, recall.ms), usd: faith.usd + relev.usd + prec.usd + recall.usd, est: faith.est || relev.est || prec.est || recall.est };
  },
};
const CHAT_ID = PROVIDER === 'groq' ? `groq:${MODELS.chat}` : MODELS.chat;           // the cache key keeps the provider apart, so answers from two services are never mixed
const modelFor = op => (op === 'embed' ? MODELS.embed : op === 'rerank' ? (RERANK === 'llm' ? `llm:${CHAT_ID}` : RERANK) : CHAT_ID);

/** Many embeddings at once (the index build): cached texts are replayed, the rest go out in batches, a few batches side by side. */
async function runMany(texts) {
  const out = new Array(texts.length), misses = [];
  let ms = 0, usd = 0, spent = 0, hits = 0, est = false;
  texts.forEach((text, i) => {
    const k = keyOf('embed', MODELS.embed, { text }); const h = cache.get(k);
    if (h) { out[i] = h.value; ms += h.ms; usd += h.usd; hits += 1; est ||= !!h.est; } else misses.push({ i, text, k });
  });
  const t0 = performance.now(), BATCH = 48, PARALLEL = 4, batches = [];
  for (let j = 0; j < misses.length; j += BATCH) batches.push(misses.slice(j, j + BATCH));
  const one = async x => {                                  // a single text, when a batch request is refused for a reason that is not about the key or the money
    const r = await ops.embed({ text: x.text }); out[x.i] = r.value; const e = { value: r.value, ms: r.ms ?? 0, usd: r.usd, est: r.est };
    remember(x.k, e); ms += e.ms; usd += e.usd; spent += e.usd; est ||= !!e.est;
  };
  for (let j = 0; j < batches.length; j += PARALLEL) {
    await Promise.all(batches.slice(j, j + PARALLEL).map(async b => {
      const t1 = performance.now();
      let json;
      try { json = await post('/embeddings', { model: MODELS.embed, input: b.map(x => x.text) }, 'embedding', 'openrouter'); }
      catch (e) { if (/^http_4/.test(e.code ?? '')) { for (const x of b) await one(x); return; } throw e; }
      const data = [...(json.data ?? [])].sort((p, q) => (p.index ?? 0) - (q.index ?? 0));
      if (data.length !== b.length || data.some(d => !Array.isArray(d.embedding))) { for (const x of b) await one(x); return; }
      const dt = Math.round(performance.now() - t1);
      const c = costOf(json.usage, ((json.usage?.prompt_tokens ?? json.usage?.total_tokens ?? 0) * FALLBACK_PRICE.embed.in) / 1e6);
      b.forEach((x, n) => { const v = unit(data[n].embedding); out[x.i] = v; const e = { value: v, ms: Math.round(dt / b.length), usd: c.usd / b.length, est: c.est }; remember(x.k, e); ms += e.ms; usd += e.usd; spent += e.usd; est ||= c.est; });
    }));
  }
  return { value: out, ms: Math.round(ms), wall: Math.round(performance.now() - t0), usd, est, cached: hits === texts.length, calls: texts.length, hits, spent };
}

async function run({ op, payload }) {
  if (op === 'embedMany') return runMany(payload.texts);
  if (!ops[op]) throw fail('bad_op', `unknown live operation "${op}"`);
  if (op === 'probe' || op === 'config') { const r = await ops[op](payload); return { value: r.value, ms: 0, wall: 0, usd: 0, est: false, cached: false, calls: 0, hits: 0, spent: 0 }; }
  const k = keyOf(op, modelFor(op), payload);
  const hit = cache.get(k);
  if (hit) return { value: hit.value, ms: hit.ms, wall: 0, usd: hit.usd, est: hit.est, cached: true, calls: 1, hits: 1, spent: 0 };
  const t0 = performance.now();
  const r = await ops[op](payload);
  const wall = Math.round(performance.now() - t0);
  const ms = Number.isFinite(r.ms) ? Math.round(r.ms) : wall;
  remember(k, { value: r.value, ms, usd: r.usd, est: r.est });
  return { value: r.value, ms, wall, usd: r.usd, est: r.est, cached: false, calls: 1, hits: 0, spent: r.usd };
}

parentPort.on('message', async req => {
  try { port.postMessage({ ok: true, ...(await run(req)) }); }
  catch (e) { port.postMessage({ ok: false, error: { code: e.code ?? 'error', message: mask(e.message ?? e) } }); }
  Atomics.store(flag, 0, 1); Atomics.notify(flag, 0);
});
