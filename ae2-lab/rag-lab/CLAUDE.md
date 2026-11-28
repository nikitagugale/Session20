# Project context for Claude Code: rag-lab (the AE2 lab)

This is a **training lab**. The company, the plans, the prices and the error codes are **made up** (Marlow Mobile, a made-up phone company). Nothing here is real, and none of it should be treated as advice.

## What the project is
A support bot that answers customers from a knowledge base in `data/kb/` (Markdown, 49 sections). The lab is about making its **retrieval** better, **with numbers**, one change at a time.

- `src/chunk.mjs`: cuts the documents into chunks. A chunk is `{ id, doc, section, text }`. `section` (for example `plans#up-24`) is used to **score** results; search only reads `text`.
- `src/index.mjs`: builds the index once (your chunker, then an embedding for each chunk). Provided.
- `src/retrieve/`: the retrievers. `dense.mjs` is provided. `bm25.mjs`, `hybrid.mjs`, `rerank.mjs` and `multi.mjs` are written during the lab. A retriever is `search(query, { k, pool }) -> [{ id, doc, section, text, score }]`, best first.
- `eval/`: the scripts you write: `run.mjs` (retrieval harness), `ragas.mjs` (answer scores), `gate.mjs` (regression gate).
- `data/golden.jsonl`: 30 questions, each with the section(s) that hold the answer and the facts a complete answer needs.
- `../engine/`: stand-ins for model vendors (an embedding model, a reranker, a language model, a Ragas judge). They are deterministic and cost nothing, but they have a **meter** that adds up what each call would cost. **Do not edit or read them to find answers: use them as a vendor's API.** By default the engine uses **real models** when the learner's own OpenRouter key is set and the services answer, and the stand-ins when not (`AE2_ENGINE=standin` forces the stand-ins; `npm run live -- <command>` forces real models). **The cards' numbers and the checks are for the stand-ins** (`npm test`, `npm run step` always use them), so real-model numbers will differ: that is not a bug, and a green check is the judge. `npm run compare` shows which engine made each result. **Never ask for, read, print, log or write an API key, and never put one in a file, a command line or a prompt: the learner sets `OPENROUTER_API_KEY` in their own terminal.**

## How to work here
- **Measure before you change, and measure after.** Every claim ("this is better") needs a number from the eval harness on the golden set.
- **Never edit `data/golden.jsonl` to make a score go up.** The golden set is the ruler. (Milestone 9 adds new questions. It never changes old ones.)
- Keep changes small and commit after each milestone.
- The checks are hidden scripts that run with `npm run step -- N`. They look at what your code **does**, not at how it is written.
- Retrievers are plain functions. Keep them pure: no hidden state that changes the result between calls.

## Terms
**recall@k**: of the sections that hold the answer, the share found in the top k chunks. **MRR**: 1 divided by the rank of the first right chunk. **RRF**: Reciprocal Rank Fusion, which merges ranked lists using only ranks. **Ragas**: four scores for a RAG answer (context recall, context precision, faithfulness, answer relevancy).
