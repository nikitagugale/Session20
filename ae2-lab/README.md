# AE2 Lab Kit: Advanced RAG, measured
**PwC Full-Stack AI track · Sat 28 Nov 2026 · 09:00–12:00 IST**

A phone company's support bot answers from a knowledge base, and it finds the right section for only 38% of questions. Over eight milestones you measure it,
then make its retrieval better one change at a time (contextual chunking, BM25, hybrid fusion, reranking, multi-query and HyDE), score whole answers with
Ragas, put a regression gate in front of it, and write the decision down in an ADR with your own numbers.

**This is a milestone lab, not a follow-along.** There are no prompts to paste. Each milestone is a card with a goal, an interface and success criteria, in
`rag-lab/LAB-GUIDE.md`. You decide how to get there, and you work at your own pace. The facilitator checks in twice, after milestone 4 and after milestone 8.

## Setup (about 1 minute)

Needs **Node 20 or newer** and **git**. There is **no npm install, no API key and no download**: the kit has no dependencies, and the "models" are small
stand-ins inside it. Save `ae2-lab-kit.zip` in your home folder, then in a terminal on the lab VM:

```bash
cd ~
unzip -q ae2-lab-kit.zip     # no unzip?  python3 -m zipfile -e ae2-lab-kit.zip .
cd ae2-lab/rag-lab
node --version               # needs v20 or newer
git --version                # needs to print a version
npm test                     # should end:  ℹ pass 10
npm run setup                # makes the starting commit. Do it BEFORE you change anything
npm run doctor               # should end:  Ready.
```

When it is green, open **only the `rag-lab` folder** in VS Code (File, Open Folder), then open `LAB-GUIDE.md`. Do not open `ae2-lab` itself. The folders next to
`rag-lab` (`engine/`, `hints/`, `checks/`, `checkpoints/`) hold the stand-in models, the hints, the hidden checks and the reference solutions, and Claude Code
reads everything in the folder you open.

## What is in the box

| Folder | What it is |
|---|---|
| `rag-lab/` | **The project you open and change.** `LAB-GUIDE.md` is your guide, `LAB-LOG.md` is your evidence log. |
| `engine/` | The stand-in "vendor" models: an embedder, a reranker, a language model and a Ragas judge. Deterministic, free, with a meter that adds up what each call would cost. Use them like an API. (`live*.mjs` are the real-model versions, used when your key is set.) |
| `checks/` | The hidden milestone checks. `npm run step -- N` runs one. |
| `hints/` | The hint ladder (three hints and a reveal for each milestone). |
| `checkpoints/` | The reference solution for each milestone, which `npm run checkpoint -- N` replays as git commits. |

**Everything is made up.** Marlow Mobile is not a real company, and none of the plans, prices or error codes are real. The models are stand-ins, so your numbers
will not match a real system's, but the method is the real one.

**Real models by default, stand-ins as the fallback.** If you set your own OpenRouter key in your terminal (`export OPENROUTER_API_KEY=...`, never in a file), your own runs use **real models** (a real embedder, reranker and language model) by themselves. With no key, or if the services do not answer, they use the **stand-in models** and nothing breaks. The checks (`npm test`, `npm run step`) always use the stand-ins, and so do the numbers on the cards. Real models are slower and their numbers differ: `AE2_ENGINE=standin` puts any command back on the stand-ins, and `npm run compare` shows which engine made each result. See the last section of `rag-lab/LAB-GUIDE.md`.

**On Windows PowerShell**, `npm run x -- --flag` can lose its flags (npm's PowerShell shim eats the `--`). The lab VM is Linux, so use that, or Git Bash, or run `node scripts/<name>.mjs ...` directly.

If `npm test` does not show `pass 10`, paste the last line of the error into the chat and carry on listening. It gets fixed at the first break.
