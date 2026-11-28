# My evidence log

Two or three lines per milestone is plenty. Write what you **saw**, with the number, not what you did. Commit this file as you go.

| Milestone | What I measured (a number) | What surprised me | Hints I took |
|---|---|---|---|
| 1. The eval harness | Baseline dense, k=3: recall@3 38.3%, MRR 0.322; worst type needs-context (16.7% recall, 0.167 MRR) | Fixed 350-char windows split sections, so a plan name and its answer land in different chunks | none |
| 2. Chunk with context | Dense recall@3 38.3% -> 78.3% (MRR 0.322 -> 0.672); needs-context 16.7% -> 66.7% | Code questions are now the weakest type (62.5%), semantic is 100% | none |
| 3. BM25 | BM25 recall@3: code 100.0% (dense 62.5%), semantic 60.0% (dense 100.0%); overall 83.3%, MRR 0.783 | BM25 beats dense overall, but loses on semantic questions that do not use the document words | none |
| 4. Hybrid (RRF) | Hybrid recall@3 96.7%, MRR 0.794 (BM25 83.3%, dense 78.3%); code 100%, semantic 100% | Textbook c=60 gave only 91.7%; c=2 gave 96.7% | none |
| 5. Rerank | MRR 0.794 -> 0.933 (recall@3 96.7% -> 98.3%); cost 2 ms, $0.00002 -> 152 ms, $0.00102 per question (pool 10). Pool sweep: 5 gives MRR 0.967 at 77 ms, $0.00052 | A bigger pool did not help: pool 20 doubled the cost and MRR fell to 0.928; the knee is near pool 5 | none |
| 6. Multi-query and HyDE | Multi-query recall@3 98.3%, MRR 0.817, 453 ms, $0.0020/q. HyDE recall@3 95.0%, MRR 0.817, 452 ms, $0.0020/q. Hybrid alone: 96.7%, 0.794, 2 ms, $0.00002 | Multi-query helped multi (83.3 to 91.7) as predicted; HyDE hurt multi (75.0) and did not help code. Both cost about 100x hybrid for +0.02 MRR. I would not ship either (rerank gets 0.933 for $0.001) | none |
| 7. Ragas | k=3, recall/precision/faithfulness/relevancy. Dense: 80.0/67.2/93.3/73.1. Hybrid-rerank: 98.3/92.8/100.0/78.3. Cost $0.0100 -> $0.0110 per question (judging dominates; 2.3 s) | Answer relevancy stays low (multi 70.8, code 77.3) even with context_recall 91.7-100: retrieval is no longer the bottleneck, the answer writing is | none |
| 8. The gate and the ADR | Decision: ship hybrid-rerank (rejected dense, bm25, multiquery, HyDE). Deciding number: MRR 0.794 -> 0.933 for 152 ms and $0.00102 per question, recall@3 98.3%. HyDE fails the gate: multi slice -8.3 points and 452 ms | Multi-query matched rerank on recall (98.3%) but its MRR is 0.817 at 3x the latency, and the gate stops it on latency | none |
| 9. Homework | | | |

**The one change that moved the numbers most:** Chunking by section with a "title > heading" header (milestone 2): dense recall@3 went from 38.3% to 78.3%, and needs-context from 16.7% to 66.7%, for no extra cost. Nothing later moved recall that much.

**A change I expected to help, and did not:** HyDE (milestone 6). I expected it to help semantic questions, but semantic recall was already 100%. It lowered recall@3 from 96.7% to 95.0% and the multi slice from 83.3% to 75.0%, at 452 ms and $0.00202 per question. Multi-query also cost 453 ms for only +0.023 MRR.

**What I would measure next:** Answer relevancy (78.3 on hybrid-rerank, 70.8 on multi), because retrieval is no longer the weak part. Also rerank pool 5 against 10 (MRR 0.967 at half the cost), and a bigger golden set, since c = 2 was tuned on 30 questions.
