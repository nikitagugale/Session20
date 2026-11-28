// `npm run help`: every command in this kit, in one screen.
const sections = [
  ['Look at the pipeline', [
    ['npm run ask -- "your question" [--retriever hybrid] [--k 3]', 'Asks the bot. Shows the chunks it retrieved, then the answer it wrote from them.'],
    ['npm run retrieve -- "your question" [--retriever bm25] [--k 5]', 'Shows only the retrieval: which chunks come back, best first, and from which section.'],
    ['npm run compare', 'A table of every results file in results/: retriever, recall, MRR, and what a question costs.'],
    ['npm run golden', 'Checks the golden set: counts by question type, and that every answer section and fact really exists.'],
  ]],
  ['What you build', [
    ['node eval/run.mjs --retriever dense --k 3 --out results/dense.json', 'Milestone 1: the retrieval eval harness.'],
    ['node eval/ragas.mjs --retriever hybrid --k 3', 'Milestone 7: Ragas-style scores for the whole pipeline.'],
    ['node eval/gate.mjs --baseline a.json --candidate b.json', 'Milestone 8: the regression gate.'],
    ['npm test', 'The lab\'s own tests, and any tests you add under tests/learner.'],
  ]],
  ['The lab', [
    ['npm run setup', 'Makes the starting commit, "Shipped code as delivered". Do it once, before you change anything.'],
    ['npm run start -- N', 'Starts the clock for milestone N and shows when its hints open. (The first step or hint command starts it for you.)'],
    ['npm run step -- N', 'Checks milestone N (1 to 9). It tells you which success criteria are not met yet.'],
    ['npm run progress', 'Checks every milestone and prints one line to paste in the chat. Takes a few seconds to a minute.'],
    ['npm run hint -- N', 'The next hint for milestone N. Three hints, then --reveal for the reference solution. --now takes one early.'],
    ['npm run checkpoint -- N', 'Replaces your work with the reference solution for milestone N, as real commits. Your own work is kept on a branch called my-work-<time>.'],
    ['npm run doctor', 'Checks Node, git, the kit layout, and that the stand-in models load.'],
    ['npm run help', 'This screen.'],
  ]],
  ['Real models, or the stand-ins (your own OpenRouter key)', [
    ['export OPENROUTER_API_KEY=<your key>', 'Once, in your terminal. Never put the key in a file, a prompt, the chat or Claude. With a key, your own runs use REAL models by themselves. Without one, they use the stand-ins and nothing breaks.'],
    ['npm run live -- check', 'Is the key good, are the three real models reachable, and what does one call of each cost?'],
    ['AE2_ENGINE=standin node eval/run.mjs ...', 'Any script on the stand-ins, even with a key: instant, free, and the numbers on the cards. AE2_ENGINE=live is the strict opposite: real models or a clear stop.'],
    ['npm run live -- ask "your question" --retriever hybrid-rerank', 'The whole bot on real models only (no fallback).'],
    ['npm run compare', 'Every results file, with an engine column: live or stand-in. Never compare numbers from different engines as if they were one set.'],
  ]],
  ['Git, which the lab uses all the time', [
    ['git status --short', 'What you have changed and not committed yet.'],
    ['git add -A && git commit -m "..."', 'Save one small step. Commit after each milestone that is ready.'],
    ['git log --oneline', 'The steps so far, newest first. The bottom one is the starting commit.'],
    ['git diff', 'What changed since the last commit. Read it before you commit.'],
  ]],
];

console.log('AE2 lab commands\n');
for (const [title, rows] of sections) {
  console.log(title.toUpperCase());
  for (const [cmd, what] of rows) console.log(`  ${cmd}\n      ${what}`);
  console.log('');
}
console.log('Your guide is LAB-GUIDE.md. Your evidence log is LAB-LOG.md.');
