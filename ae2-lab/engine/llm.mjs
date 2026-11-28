// Lab engine. A stand-in for a language model, used for three jobs: rewriting a question into several (multi-query), writing a
// hypothetical answer to search with (HyDE), and answering from the retrieved passages. It is a script: the same input gives the same output.
// Every call is charged to the meter, because a real call costs money and time.
import { features } from './embed.mjs';
import { meter } from './meter.mjs';

const PLAN_NAMES = [
  [/24[- ]month unlimited plus|unlimited plus[^.?]*24[- ]month/i, 'UP-24'],
  [/12[- ]month unlimited plus|unlimited plus[^.?]*12[- ]month/i, 'UP-12'],
  [/family plan/i, 'FAM-4'], [/business plan/i, 'BIZ-50'], [/\blite 10 plan\b/i, 'LITE-10'], [/prepaid/i, 'PREP-299'],
];
const FILLER = /^(i am|i'm|i want to|i would like to|i need to|can you tell me|please tell me|i|my)\s+/i;

// What a model would plausibly write around a topic. This is how a language model adds the words the documents are likely to use.
const RELATED = {
  late: 'late fee ₹100 days after the due date unpaid bill service limited',
  cancel: 'cancel contract early exit fee cooling-off 14 days no fee',
  roam: 'roaming pack days GB countries UAE UK USA Singapore pay-as-you-go',
  refund: 'refund within working days original payment method credit next bill',
  deducted: 'payment failed gateway timeout money may have been taken returned automatically',
  keepnumber: 'porting code PORT SMS 1900 unique porting code working days old operator',
  digital: 'eSIM QR code scan app digital SIM supported phones',
  locked: 'unlock after 90 days instalments free unlock code',
  dispute: 'dispute within 60 days reply working days upheld credit',
  discount: 'autopay ₹25 off card UPI mandate monthly bill',
  sim: 'SIM activated provisioned within 2 hours restart store ID',
  nosignal: 'no service signal network activated',
  payment: 'payment bill due date late fee autopay',
  penalty: 'early exit fee contract',
  upgrade: 'change plan new charge starts next billing date contract early exit fee',
};
const content = s => features(s).filter(([k]) => !k.startsWith('p:'));
// The FIRST topic in a piece of text: a model adds words for what the piece is about, not for every word in it.
const topic = text => { for (const [k] of features(text)) { const c = k.startsWith('c:') ? k.slice(2) : null; if (c && RELATED[c]) return RELATED[c]; } return ''; };
const topics = text => [topic(text)].filter(Boolean);
const withCodes = s => { let v = s; for (const [re, code] of PLAN_NAMES) if (re.test(v)) v = `${v} ${code}`; return v; };
const hasCode = s => /\b[a-z]+-\d+\b/i.test(s);

/** expand(query, n) -> up to n rewritten queries: one sharper query for each part of the question that says something. */
export function expand(query, n = 3) {
  meter.llm();
  const parts = query.split(/(?<=[.?!])\s+|,\s+and\s+|;\s*|\s+and\s+/).map(s => s.trim().replace(FILLER, '').replace(/[.?!]+$/, '')).filter(s => content(s).length >= 2);
  if (parts.length < 2) return [withCodes(query)];
  const out = [];
  for (const p of parts) { const v = `${withCodes(p)} ${hasCode(withCodes(p)) ? '' : topics(p).join(' ')}`.trim(); if (!out.includes(v)) out.push(v); }
  return out.slice(0, n);
}

/** hyde(query) -> a hypothetical answer: the question, plus the words a model would plausibly write around it. */
export function hyde(query) {
  meter.llm();
  return `${withCodes(query)} ${topics(query).join(' ')}`.trim();
}

const SENT = /(?<=[.!?])\s+|\n+/;
// What a text is about, for matching: its concepts, plus any exact code in it (E-5012, UP-24), which counts double.
const terms = t => { const s = new Map(features(t).filter(([k]) => !k.startsWith('p:')).map(([k]) => [k, 1])); for (const c of t.toLowerCase().match(/[a-z]+-\d+/g) ?? []) s.set('code:' + c, 2); return s; };
const FALLBACK = [
  'The standard charge is ₹150 and it normally applies after 10 days.',
  'This is usually sorted out within 5 working days, and there is no fee for it.',
  'Customers on most plans get this included for up to 30 days.',
];

/** answer(question, contexts) -> { text }. contexts: [{ id, text }]. It picks the sentences that best match the question. With nothing relevant, it makes something up. */
export function answer(question, contexts) {
  meter.llm();
  const q = terms(question);
  const qNums = new Set(question.match(/\d+/g) ?? []);
  const sents = [];
  contexts.forEach((c, ci) => { for (const s of c.text.split(SENT).map(x => x.trim()).filter(x => x.length > 12 && !x.startsWith('['))) {
    let score = 0; for (const [k, w] of terms(s)) if (q.has(k)) score += w;
    for (const nn of s.match(/\d+/g) ?? []) if (qNums.has(nn)) score += 0.5;
    sents.push({ s, score, ci });
  } });
  sents.sort((a, b) => b.score - a.score || a.ci - b.ci);
  const seen = new Set();
  const best = sents.filter(x => x.score >= 2 && !seen.has(x.s) && seen.add(x.s)).slice(0, 2);
  if (!best.length) {
    const h = [...question].reduce((a, ch) => a + ch.charCodeAt(0), 0);
    return { text: FALLBACK[h % FALLBACK.length], grounded: false };
  }
  return { text: best.map(b => b.s).join(' '), grounded: true };
}
