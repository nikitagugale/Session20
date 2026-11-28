# ADR: Retrieval for the Marlow Mobile support bot

Status: accepted. All numbers come from the 30-question golden set at k = 3 on the stand-in models (`results/*.json`), so they are not real-model numbers.

## Context

The first version used fixed 350-character windows and dense (embedding) search. It found the right section for only 38.3% of questions (recall@3, MRR 0.322), and needs-context questions were worst at 16.7%. We changed one thing at a time and measured each change with `eval/run.mjs`, and the answers with `eval/ragas.mjs`. A change ships only if `eval/gate.mjs` passes: at most 2.0 points of overall recall lost, at most 5.0 points on any one question type, at most 400 ms and $0.005 per question.

## Decision

Ship **hybrid-rerank**: chunks cut by section with a "title > heading" header, then dense search and BM25 fused with RRF (c = 2), then a cross-encoder rerank of the top 10 candidates.

| Retriever | recall@3 | MRR | ms / question | $ / question |
|---|---|---|---|---|
| dense (section chunks) | 78.3% | 0.672 | 2 | 0.00002 |
| bm25 | 83.3% | 0.783 | 0 | 0 |
| hybrid | 96.7% | 0.794 | 2 | 0.00002 |
| **hybrid-rerank** | **98.3%** | **0.933** | **152** | **0.00102** |
| multiquery | 98.3% | 0.817 | 453 | 0.002025 |
| hyde | 95.0% | 0.817 | 452 | 0.00202 |

The numbers that decided it: MRR rose from 0.794 to 0.933 for 150 ms and $0.001 more per question, and recall@3 stayed at or above hybrid's 96.7%. The gate passes hybrid-rerank against hybrid. Ragas on hybrid-rerank gives context_recall 98.3, context_precision 92.8, faithfulness 100.0 and answer_relevancy 78.3.

## Alternatives considered

- **Dense only: rejected.** Recall@3 is 78.3%, and code questions are 62.5% because exact codes are blurred.
- **BM25 only: rejected.** Code questions reach 100%, but semantic questions fall to 60.0%, where dense gets 100%.
- **Hybrid without the reranker: kept as the fallback.** Recall is 96.7% at 2 ms and $0.00002, but MRR is only 0.794, so the right answer is often not first.
- **Multi-query: rejected.** Recall is 98.3%, the same as hybrid-rerank, but MRR is only 0.817. It costs 453 ms and $0.002 per question, and the gate fails it on latency (limit 400 ms).
- **HyDE: rejected.** Recall falls to 95.0% and the multi slice falls from 83.3% to 75.0%, an 8.3-point drop against a limit of 5. It also costs 452 ms, and the gate fails it on both counts.
- **RRF with the textbook c = 60: rejected.** It gave 91.7% recall@3. c = 2 gave 96.7%.

## Consequences

- Each question costs about 152 ms and $0.00102 on the reranker, about 50 times hybrid alone. This is inside the gate's budget (400 ms, $0.005), but it is the dominant per-question cost, and it grows with the pool because the reranker runs once per candidate.
- Pool size is the cost dial. A sweep showed pool 5 gives recall 98.3% and MRR 0.967 for 77 ms and $0.00052. Pool 10 is shipped for now, and pool 5 should be tested before we change the default.
- The RRF constant c = 2 was tuned on the same 30 questions, so it may be fitted to them. The golden set should grow before we trust fine differences.
- Retrieval is no longer the main weakness. Answer relevancy is the lowest Ragas score (78.3, and 70.8 on multi questions), so the next work is in how the answer is written.
- Any later change must pass `node eval/gate.mjs --baseline results/hybrid-rerank.json --candidate <new>.json` before it ships.
