# LAB GUIDE: make a support bot's retrieval better, with numbers

**Everything here is made up.** Marlow Mobile is not a real company, and its plans, prices and error codes are invented. Please never paste anything real (a key, a password, a customer's details) into the chat or into Claude.

A phone company's support bot answers from a knowledge base. The first version finds the right section for only **38% of questions** (on the stand-in models: see the last section). Over eight milestones you will measure it, then improve it one change at a time: chunking, keyword search, fusing two searches, reranking, query rewriting, scoring whole answers with Ragas, and a gate that stops a worse version from shipping. You finish with a decision written down (an ADR) that quotes your own numbers.

**This is a milestone lab, not a follow-along.** There are no prompts to paste. Each card gives a goal, an interface and success criteria. **Claude Code is your pair**: how you get there is up to you. You work at your own pace, and the facilitator checks in twice: after milestone 4 and after milestone 8.

---

## How the lab works

| | |
|---|---|
| **Start** | `npm test` should say `pass 10`. Then `npm run setup` (it makes the starting commit, so git shows only what you change). Open **only this folder** (`rag-lab`) in VS Code, and read this guide. |
| **Check yourself** | `npm run step -- N` runs a hidden check for milestone N. It tells you which success criterion is not met yet, in words. `npm run progress` checks milestones 1 to 8 and prints one line to paste in the chat. |
| **Stuck?** | `npm run hint -- N` gives you the next of three hints, when it opens (a nudge, not a lock: `--now` always works, and it is noted). The fourth step, `--reveal`, is the reference. |
| **Fallen behind?** | `npm run checkpoint -- N` replaces your work with the reference solution for milestone N, **as real git commits**. Your own work is kept on a branch called `my-work-<time>`. It is free. Use it, so one slow milestone does not cost you the rest. |
| **Evidence** | `LAB-LOG.md`: a line or two for each milestone, with a **number** you saw. |
| **Commands** | `npm run help` lists them all. |
| **Which models?** | **Real models if your own OpenRouter key is set and works, the stand-ins if not.** The cards and `npm run step` speak for the **stand-ins** (the last section explains). `npm run compare` shows which one made each result. |

**Two terminals are not needed in this lab.** Nothing runs in the background. Everything is a command that prints and ends.

## The project in two minutes

```
data/kb/*.md        the knowledge base: 5 documents, 49 sections. A section is "## [id] Heading", and its id is  file#id  (plans#up-24)
data/golden.jsonl   30 questions. Each has the section(s) that hold the answer (gold) and the facts a complete answer needs
src/chunk.mjs       cuts documents into chunks { id, doc, section, text }.  STARTER CODE: fixed windows
src/index.mjs       builds the search index once (your chunker, then one embedding for each chunk)
src/retrieve/       dense.mjs (given) · bm25.mjs · hybrid.mjs · rerank.mjs · multi.mjs  (you write the rest)
src/rag.mjs         retrieve, then write an answer from the retrieved chunks
eval/               run.mjs · ragas.mjs · gate.mjs  (you write them)
../engine/          stand-ins for model vendors: an embedder, a reranker, a language model, a Ragas judge. Use them like an API. They have a METER
```

**The four question types** (30 questions): **code** (8: the question has an exact code, such as E-5012 or UP-24), **semantic** (10: the question does not use the document's words), **needs-context** (6: the question names a plan, but the chunk that answers it may not), **multi** (6: the answer is in two sections).

**The two numbers you will use all day**, at the top k chunks (k = 3 in this lab):
- **recall@k**: of the sections that hold the answer, the share that appear in the top k chunks, averaged over the questions. A question with two answer sections where you found one scores 0.5.
- **MRR**: 1 divided by the rank of the first chunk from a right section (0 if none), averaged. It says how high up the right answer sits.

**The meter.** Every call to the engine adds to a meter: embeddings are cheap, reranker pairs cost more, language-model calls cost most. Your harness will report **what a question costs next to how well it did**, because every improvement in this lab has a price.

**The rules.** Measure before and after every change. Never edit `data/golden.jsonl` to make a score go up (milestone 9 only adds questions). Keep each change small, and commit after each milestone.

---

## Milestone 1 · Build the retrieval eval harness
*Target: 13 min · Block A*

**Goal.** A script that runs every golden question through a retriever, scores what comes back, and reports what it cost. Without it you cannot say whether anything in this lab helped.

**Interface.** `node eval/run.mjs --retriever dense --k 3 --out results/dense.json`
- `--retriever` is a name from the registry (`dense`, `bm25`, `hybrid`, `hybrid-rerank`, `multiquery`, `hyde`). An unknown name prints the valid ones and exits non-zero. Default `dense`.
- `--k` default 5. `--out` default `results/<retriever>.json`.
- The file holds: `retriever`, `k`, `queries`, `overall`, `byType`, `cost`, `rows`.
- `overall` and each entry of `byType` hold `"recall@<k>"` (a **percentage with one decimal**, so the field for k = 3 is `"recall@3"`) and `mrr` (three decimals), plus `n`, how many questions it covers.
- `cost` holds `perQueryMs` and `perQueryUsd`, plus the raw numbers from `meter.snapshot()`. **Building the index is a one-time cost: do not count it against the questions** (`getIndex()` builds it, and `meter.reset()` zeroes the cost counters).
- It also prints a short table.

**Success criteria.**
- [ ] It runs, writes the `--out` file, and exits 0.
- [ ] Recall@k and MRR follow the definitions above, overall and **for each question type**, with fractions for questions with two answer sections.
- [ ] `--k` changes the numbers, and the field is named for it.
- [ ] The cost is reported per question, and does not include the index build.
- [ ] An unknown retriever stops with a useful message.

**Where to start.** What does "found" mean for a question with two answer sections? What field of a hit do you score: its text, its id, or its section? Why break the numbers down by type? When you run it on `dense` with the starting chunker, what do you expect to see?

**Log it.** The baseline recall@3 and MRR, and the type that is worst.

## Milestone 2 · Chunk with context
*Target: 10 min · Block A*

**Goal.** Change how documents are cut, so that every chunk knows what it is about. Right now a chunk that says "Data: unlimited data" may not say **which plan**.

**Interface.** `src/chunk.mjs` exports `chunkDocs(docs)` and returns chunks `{ id, doc, section, text }`. `docs` comes from `loadDocs()`: each doc has `title` and `sections` (each with `id`, `heading` and `body`). Keep `section` set to the section id: it is the ruler that scores you.

**Success criteria.**
- [ ] Every section is covered, every chunk has a unique id, and `section` is a real section id.
- [ ] **Every chunk carries its own context**: its section heading is in its text.
- [ ] No text is lost: every line of every section is in a chunk of that section.
- [ ] No chunk mixes two sections, and none is huge (under about 700 characters).
- [ ] It pays off: the dense retriever on your chunks gets recall@3 of at least 70% overall and 50% on needs-context questions.

**Where to start.** Print three chunks of a plan with the starting chunker. Can you tell which plan each one is about? Where do the documents already say how they are structured? If you add a header to every chunk, what should it say?

**Stretch.** Chunks of two to four lines instead of one. Does it change the numbers? What happens to the multi slice?

**Log it.** Dense recall@3 before and after, and the needs-context number.

## Milestone 3 · Add BM25 keyword search
*Target: 12 min · Block A*

**Goal.** Add a second kind of search that cares about the **exact word**, and see where it wins. Run `npm run retrieve -- "What does error E-5012 mean?" --retriever dense` first: is E-5012 on top?

**Interface.** `src/retrieve/bm25.mjs` exports `search(query, { k = 5 })` and returns the k best chunks `{ id, doc, section, text, score }`, best first. Build your statistics from `getIndex().chunks` once, and reuse them. **Milestone 3 needs milestone 2**: it searches your chunks.

**Success criteria.**
- [ ] On the **code** questions it finds the right section in the top 3 at least 95% of the time (dense gets about 62%).
- [ ] It ranks by rare words: a code that is in one section scores far above a word that is in half of them.
- [ ] Results are sorted, at most k, and have a score. A query with no matching word returns `[]`.
- [ ] It is deterministic, and does not change the index.

**Where to start.** BM25 has three ideas: how rare a word is (idf), how often it is in the chunk (tf), and a penalty for long chunks. What should happen to the word "the"? What should happen to "E-5012"? How should you cut a query into words so that E-5012 stays one word?

**Stretch.** Try K1 = 1.2 and B = 0.5. Which questions change?

**Log it.** BM25 recall@3 on code and on semantic questions. Where does it lose?

## Milestone 4 · Fuse the two with Reciprocal Rank Fusion
*Target: 11 min · Block A*

**Goal.** Dense search finds meaning and blurs exact codes. BM25 is the opposite. Combine them so the result beats either alone.

**Interface.** `src/retrieve/hybrid.mjs` exports
- `fuse(lists, { k = 5, c = RRF_C })`: merge ranked lists with **RRF**. A chunk at rank r (counted from 1) in a list scores `1 / (c + r)`. Add the scores across lists, sort best first, return the top k, each chunk once. Only ranks are used: the original scores are ignored. A tie must always break the same way (by id is fine). `RRF_C` is the default constant: the textbook value is 60, and **you choose yours by measuring**. (Later milestones use `fuse`.)
- `search(query, { k = 5, pool = 10 })`: fuse the top `pool` chunks of the dense retriever and the top `pool` of BM25.

**Success criteria.**
- [ ] `fuse` follows the rule above (the check gives it two small lists and knows the answer), and honours `k` and `c`.
- [ ] `search` really uses both searches.
- [ ] On the whole golden set, hybrid beats **both** dense and BM25 on recall@3, and reaches at least 93%. It keeps code at 95% or more and semantic at 90% or more.
- [ ] `pool` is a real option: a smaller pool gives fewer candidates.

**Where to start.** Why do ranks fuse better than scores? If your hybrid is worse than BM25 alone, which number would you change? Run `npm run compare` after each of your experiments.

**Log it.** Hybrid recall@3. What did you have to change to get past BM25?

> **Facilitator check-in after this milestone.** Then take a break and carry on with milestone 5.

## Milestone 5 · Rerank the candidates
*Target: 9 min · Block B*

**Goal.** Cast a wide net with the cheap search, then let a slow, careful **cross-encoder** read each candidate together with the question and put the best at the top.

**Interface.** `src/retrieve/rerank.mjs` exports `search(query, { k = 5, pool = 10 })`. Get `pool` candidates from the hybrid retriever, then use `rerank(query, passages)` from the engine (passages are `{ id, text }`, and it returns `{ id, score }`, best first). Return the best k, each with the reranker's score.

**Success criteria.**
- [ ] The top k, best first, in the usual shape.
- [ ] **The pool is the cost dial**: it runs the reranker about once for each candidate (never for the whole index), and the default pool is small.
- [ ] The order and the scores come from the reranker.
- [ ] MRR beats hybrid alone by a clear margin and reaches 0.9, with recall kept.

**Where to start.** A reranker cannot find a chunk that is not in its pool. What does that mean for the pool size? What does one question cost now (the harness shows it)? Which question types gain most?

**Stretch.** Try pools of 5, 10 and 20. Where is the knee?

**Log it.** MRR with and without the reranker, and the cost per question.

## Milestone 6 · Try multi-query and HyDE
*Target: 10 min · Block B*

**Goal.** Two popular tricks search with more than the question as typed. **Multi-query** asks a language model to rewrite it as a few sharper queries. **HyDE** asks it to write a *hypothetical answer* and searches with that. Build both, then find out whether they are worth their cost **on your questions**.

**Interface.** `src/retrieve/multi.mjs` exports `searchMulti(query, { k = 5, pool = 10, n = 3 })` and `searchHyde(query, { k = 5, pool = 10 })`. Use the engine's `expand(query, n)` and `hyde(query)` (each is **one** language-model call), the hybrid search, and your `fuse`.

**Success criteria.**
- [ ] Both return the usual shape, with no duplicates.
- [ ] Each costs exactly one model call to rewrite.
- [ ] Multi-query searches once for each rewritten query.
- [ ] Neither is a disaster: recall@3 of at least 90% for each.
- [ ] Both run through your harness (`--retriever multiquery`, `--retriever hyde`), which reports their cost.

**Where to start.** Before you run them, write down which question types each should help. Then run them and look at **every** slice, and at the cost column. Were you right?

**Log it.** For each: recall@3, MRR, cost per question. Would you ship it?

## Milestone 7 · Score the answers with Ragas
*Target: 11 min · Block B*

**Goal.** A bot can fail in two places: it retrieves the wrong passages, or it writes a bad answer from good ones. **Ragas** gives four scores, two for each half.

| Score | Half | Asks |
|---|---|---|
| `context_recall` | retrieval | Are the facts the answer needs in the retrieved passages at all? |
| `context_precision` | retrieval | Are the useful passages ranked near the top? |
| `faithfulness` | generation | Is every claim in the answer supported by the passages? |
| `answer_relevancy` | generation | Does the answer speak to the question? |

**Interface.** `node eval/ragas.mjs --retriever hybrid --k 3 --out results/ragas-hybrid.json`. For each question, `answerQuestion(question, retriever, { k })` (in `src/rag.mjs`) gives `contexts` and an `answer`. Score them with the engine's `ragas({ question, answer, contexts, facts, gold })`. Report the four scores as **percentages with one decimal**, overall and by type, and the cost per question (judging is expensive). Same file layout as the harness: `retriever, k, queries, overall, byType, cost, rows`.

**Success criteria.**
- [ ] The four scores match the reference, overall and by type.
- [ ] `--k` is honoured, and the cost reflects the several model calls it takes to score one question.
- [ ] Better retrieval shows up in `context_recall` and `context_precision`.
- [ ] An unknown retriever stops with a message.

**Where to start.** Run it for `dense`, `hybrid` and `hybrid-rerank`. Which scores move? On which slice is `answer_relevancy` low even though `context_recall` is high? What does that tell you about where to work next?

**Log it.** Ragas scores for dense and for hybrid-rerank, and the slice that surprised you.

## Milestone 8 · Gate it, and write the ADR
*Target: 12 min · Block B*

**Goal.** Write the rule that decides whether a change ships, **before** anyone argues about it, and record the decision.

**Interface.** `node eval/gate.mjs --baseline results/hybrid.json --candidate results/hyde.json`. Options: `--max-drop` (default 2.0 points of overall recall), `--max-drop-type` (5.0 points for any one type), `--max-ms` (400, per question), `--max-usd` (0.005, per question).
- **Exit 0** when the candidate is acceptable. **Exit 1** when it is not, naming what failed (the overall score, a slice, latency or cost). **Exit 2** when it cannot compare: a missing or unreadable file, a file with no results, or runs with different k.
- **A drop equal to the limit passes.**

Then write `docs/ADR-retrieval.md` (an **Architecture Decision Record**): *Context*, *Decision*, *Alternatives considered* (say which you **rejected**), *Consequences*. Quote **numbers from your results** (recall, MRR, ms, dollars).

**Success criteria.**
- [ ] The gate passes a better candidate that is inside budget, and fails one that is too slow or too dear, naming why.
- [ ] A drop of exactly the limit passes; a little more fails and says "overall".
- [ ] A slice can fall while the average barely moves: the gate catches it and names the slice.
- [ ] The limits are options, not constants. Exit 2 means "cannot compare".
- [ ] The ADR has the four parts, names the retrievers you compared, says what you rejected, gives cost, and quotes at least four numbers that match your results.

**Where to start.** What is one question worth on a 30-question set? What should block a merge: any drop, or a drop that is not noise? What would the gate say about HyDE?

**Log it.** The decision, in one line, and the number that decided it.

> **Facilitator check-in after this milestone.**

## Milestone 9 · Homework: grow the golden set
*About an hour · after the session*

**Goal.** The multi slice has six questions, so one question moves it 16.7 points. A ruler that coarse cannot settle an argument. Add **eight or more compound questions** to the weakest slice.

**Interface.** Append to `data/golden.jsonl`. Each new question is `{ "id", "type": "multi", "question", "gold": [two or more section ids], "facts": [strings copied word for word from those sections] }`. Write real customer wording, at least six words. **Never change an existing question.** `npm run golden` checks every answer section and fact.

**Success criteria.**
- [ ] The original 30 are untouched, and 8 or more new questions are added, with unique ids and unique questions.
- [ ] The new questions are compound: type `multi`, with two or more answer sections.
- [ ] Every new question is valid and answerable: the sections exist and the facts are really in them.
- [ ] The harness runs on the grown set, and a run compared with itself passes the gate.

**Log it.** Which of your new questions does the retriever miss? Those are the useful ones.

## Which models is your lab using? Real ones, or the stand-ins

**The default is automatic.** If your own OpenRouter key is set in your terminal and the services answer, your runs use **real models** (a real embedder, a real cross-encoder reranker, a real language model that also plays the Ragas judge). If there is no key, or the services do not answer (no credit, no network), your runs use the **stand-in models**: small scripts that always give the same answer, instantly and for free. **Nothing breaks without a key**, and a failed test of the real models prints one line that says why. **Your code does not change either way.**

**The cards, the numbers and the checks are written for the stand-ins.** `npm test` and `npm run step` always use them, whatever your shell says, so a check means the same for everyone. The numbers quoted in the cards (the 38% start, "dense gets about 62% on codes", "hybrid beats both dense and BM25") are the stand-ins' numbers. **On real models they come out differently:** a real embedder does not blur exact codes, so dense is already strong there, and hybrid may only tie it. That is not a bug in your code. **If the check is green, your code is right.**

**So which should you use during the milestones?** The stand-ins are instant, so you can run a retriever ten times in a minute, and your numbers match the cards. Real models are slower (the first run most of all) and cost a few cents. If you want the cards' numbers while you build, put `export AE2_ENGINE=standin` in your terminal. When milestone 8 is done, take off the `standin` line and run your pipeline on real models: **it is the best experiment in the lab.**

| To do this | Type |
|---|---|
| Use the real models only, or stop and say why | `AE2_ENGINE=live node eval/run.mjs ...`, or `npm run live -- <command>` |
| Use the stand-ins even with a key | `export AE2_ENGINE=standin`, or `AE2_ENGINE=standin node eval/run.mjs ...` |
| Is my key good? What does a call cost? | `npm run live -- check` |
| See which engine made each result | `npm run compare` (the last column) |

**Never compare numbers from two engines as one set.** If you switch part-way, run your baseline again. Name real-model results `results/live-<something>.json` if you like, but `npm run compare` shows the engine anyway.

**The key rule.** Put the key in **your own terminal, for this session only:** `export OPENROUTER_API_KEY=<your key>`. **Never put it in a file, a prompt, the chat or Claude.**

**What to look for on real models.** Do the same changes still help? Does the order of your retrievers change? What does one question cost now, in dollars and in milliseconds? Log one number in `LAB-LOG.md`.

**Good to know.** The first run is slower, because the embeddings are real calls (the index is built in one batch). Answers are kept in `.lab/live-cache.jsonl`, so a re-run is quick and reports the same cost. A spend cap stops a run at $0.50 (change it with `AE2_LIVE_MAX_USD`). If your account cannot use the cross-encoder reranker, the language model does the reranking instead, and the engine line says so. **Prefer Groq for the language-model jobs?** Set `export LLM_PROVIDER=groq` and `export GROQ_API_KEY=<your key>` (same rule). The embeddings still come from OpenRouter, because Groq has no embedding service.
