// Lab engine. A stand-in for an embedding model: deterministic, always the same vector for the same text, and no network.
// It captures MEANING (words that mean the same thing land close together) but, like a real dense model, it does NOT see an exact
// token: a code such as E-5012 is cut into sub-word pieces, so E-5012 and E-4031 look alike. That weakness is the point of milestone 3.
import { LEXICON, STOP } from './lexicon.mjs';
import { meter } from './meter.mjs';

export const DIM = 96;
const CODE_WEIGHT = 0.4;
const cache = new Map();

function hash32(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
function rng(seed) { let t = seed >>> 0; return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; }
function unit(key) {
  let v = cache.get(key);
  if (v) return v;
  const r = rng(hash32(key)); v = new Float32Array(DIM); let n = 0;
  for (let i = 0; i < DIM; i++) { v[i] = r() - 0.5; n += v[i] * v[i]; }
  n = Math.sqrt(n); for (let i = 0; i < DIM; i++) v[i] /= n;
  cache.set(key, v);
  return v;
}
const stem = w => w.replace(/(ing|ed|es|s)$/, '');
const WORD = /[a-z0-9₹]+(?:-[a-z0-9]+)*/g;

/** The "concepts" in a text: [key, weight] pairs. Exposed so the reranker and the judge can share the same idea of "same meaning". */
export function features(text) {
  const out = [];
  for (const t of text.toLowerCase().match(WORD) ?? []) {
    if (STOP.has(t) && !LEXICON.has(t)) continue;
    const parts = t.split('-');
    const known = LEXICON.get(t);
    if (known) { out.push(['c:' + known, 1]); continue; }
    if (/\d/.test(t)) { for (const p of t.match(/[a-z]+|\d{1,2}|₹/g) ?? [t]) out.push(['p:' + p, CODE_WEIGHT]); continue; }
    if (parts.length > 1) { for (const p of parts) { const c = LEXICON.get(p); out.push(c ? ['c:' + c, 1] : ['w:' + stem(p), 0.8]); } continue; }
    out.push(['w:' + stem(t), 0.8]);
  }
  return out;
}

export function embed(text) {
  meter.embed();
  const v = new Float32Array(DIM);
  for (const [k, w] of features(text)) { const u = unit(k); for (let i = 0; i < DIM; i++) v[i] += w * u[i]; }
  let n = 0; for (let i = 0; i < DIM; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1; for (let i = 0; i < DIM; i++) v[i] /= n;
  return v;
}

export function cosine(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
