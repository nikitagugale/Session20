// Lab engine. A stand-in for Ragas: four scores for a RAG answer. Real Ragas asks a language model to do each judgement; this one
// reads the text with simple rules, so it is deterministic. It is charged to the meter like a real judge: several model calls for each question scored.
import { features } from './embed.mjs';
import { meter } from './meter.mjs';

const keys = t => [...new Set(features(t).map(([k]) => k).filter(k => !k.startsWith('p:')))];
const codesOf = t => (t.toLowerCase().match(/[a-z]+-\d+/g) ?? []).map(c => 'code:' + c);
const norm = s => s.toLowerCase().replace(/\s+/g, ' ');

/**
 * ragas({ question, answer, contexts, facts, gold }) -> { faithfulness, answer_relevancy, context_precision, context_recall }
 *   contexts: the passages the answer was written from, best first: [{ id, section, text }]
 *   facts:    strings that a complete answer needs (from the golden set)
 *   gold:     the section ids that hold the answer (from the golden set)
 */
export function ragas({ question, answer, contexts, facts = [], gold = [] }) {
  meter.llm(4);
  const ctx = norm(contexts.map(c => c.text).join(' '));
  const ctxKeys = new Set(keys(ctx));
  // faithfulness: the share of the answer's claims that the contexts support. A claim is a sentence; every number in it, and most of its meaning, must be in the contexts.
  const claims = answer.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(s => s.length > 8);
  let supported = 0;
  for (const c of claims) {
    const nums = c.match(/\d[\d,]*/g) ?? [];
    const numsOk = nums.every(n => ctx.includes(n));
    const ck = keys(c); const hit = ck.filter(k => ctxKeys.has(k)).length;
    if (numsOk && ck.length && hit / ck.length >= 0.75) supported += 1;
  }
  const faithfulness = claims.length ? supported / claims.length : 0;
  // answer relevancy: how much of the question the answer speaks to
  const qk = [...keys(question), ...codesOf(question)], ak = new Set([...keys(answer), ...codesOf(answer)]);
  const answer_relevancy = qk.length ? Math.min(1, qk.filter(k => ak.has(k)).length / qk.length * 1.25) : 0;
  // context precision: are the useful passages ranked at the top? (average precision over the ranks that hold a gold section)
  let seen = 0, sum = 0;
  contexts.forEach((c, i) => { if (gold.includes(c.section)) { seen += 1; sum += seen / (i + 1); } });
  const context_precision = seen ? sum / seen : 0;
  // context recall: how many of the needed facts are in the contexts at all
  const context_recall = facts.length ? facts.filter(f => ctx.includes(norm(f))).length / facts.length : 0;
  const r = x => Number(x.toFixed(4));
  return { faithfulness: r(faithfulness), answer_relevancy: r(answer_relevancy), context_precision: r(context_precision), context_recall: r(context_recall) };
}
