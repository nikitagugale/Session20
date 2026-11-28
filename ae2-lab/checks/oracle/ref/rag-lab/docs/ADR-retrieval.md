# ADR 1: How Marlow's support bot retrieves

**Status:** accepted · **Evidence:** `results/*.json` and `results/ragas-*.json`, from the golden set (30 questions), k = 3

## Context

The first version of the bot cut the documents into fixed 350-character windows and searched by embedding only. On the golden set it found the right
section in the top 3 for **38.3%** of questions (MRR 0.322). The weak spots were exact codes (error and plan codes) and questions about a plan whose chunk
no longer said which plan it was.

## Decision

Use **contextual chunks** (every chunk carries its document title and its section heading), **hybrid search** (dense and BM25, fused with Reciprocal Rank
Fusion, constant 5, a pool of 10 from each), then a **cross-encoder rerank** of the 10 fused candidates. The answer is written from the top 3.

| Step | recall@3 | MRR | cost per question |
|---|---|---|---|
| Fixed windows, dense only (the baseline) | 38.3 | 0.322 | 2 ms, $0.00002 |
| Contextual chunks, dense only | 78.3 | 0.689 | 2 ms, $0.00002 |
| BM25 only | 86.7 | 0.789 | 0 ms, $0 |
| Hybrid (RRF) | 96.7 | 0.844 | 2 ms, $0.00002 |
| **Hybrid + rerank (chosen)** | **98.3** | **0.950** | **152 ms, $0.00102** |

Ragas, on the same questions (context recall, context precision, faithfulness, answer relevancy): dense 76.7 / 68.9 / 86.7 / 69.7,
hybrid 93.3 / 83.9 / 93.3 / 77.4, **hybrid + rerank 98.3 / 93.9 / 93.3 / 75.7**.

## Alternatives considered

- **Dense only, with better chunks.** Cheap, but exact codes stay weak: 62.5% on the code questions, against 100% for BM25.
- **BM25 only.** Perfect on codes, but it falls to 70% on questions that do not use the document's own words.
- **Multi-query.** Rejected. It costs a model call and about 450 ms for each question, and it did no better than hybrid (96.7 recall, MRR 0.822, which is lower).
- **HyDE.** Rejected for now. The same recall as hybrid, a slightly better MRR (0.883), but it adds about 450 ms and $0.002 for each question, which is over our latency budget of 400 ms.

## Consequences

- Each answer costs about 150 ms and $0.001 more than hybrid alone, which is inside the budget the gate enforces (400 ms and $0.005 a question).
- The gate in CI blocks a change that loses more than 2 points overall or 5 points on any question type, or that goes over budget. It blocks both multi-query and HyDE today.
- Ragas says retrieval is no longer the main problem. On the questions that name a plan without its code, recall is 100% but answer relevancy is about 56%, so the
  next fix is in how the answer is written, not in search.
- The golden set has 30 questions, so one question is worth 3.3 points. Grow it, starting with the compound questions, which are the thinnest.
