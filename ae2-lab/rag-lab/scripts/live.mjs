// `npm run live -- <command>`: run one of the lab's commands on REAL models ONLY (no fallback: if they are not available it stops and says why). Lab fixture: please leave it alone.
// Your own runs already use real models by themselves when your key is set (AE2_ENGINE=auto, the default). This wrapper is for when you want to be sure.
//   npm run live -- check                                              is the key good, are the three models reachable, what does a call cost?
//   npm run live -- ask "your question" --retriever hybrid-rerank      the whole bot, on real models
//   npm run live -- eval/run.mjs --retriever hybrid --k 5 --out results/live-hybrid.json
//   npm run live -- eval/ragas.mjs --retriever hybrid-rerank --k 3 --out results/live-ragas-hybrid-rerank.json
// Name live results files results/live-*.json, so that they are never mixed up with your stand-in numbers.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// STRICT mode is set BEFORE the engine's config is read (it reads AE2_ENGINE when it is first loaded): `npm run live` never falls back to the stand-ins.
process.env.AE2_ENGINE = 'live';
process.env.AE2_QUIET = '1';                                    // the banner below says what the engine line would
const { MODELS, PROVIDER, CAP_USD, NO_KEY, NO_GROQ_KEY, LiveError, keyFor } = await import('../../engine/live-config.mjs');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [cmd, ...rest] = process.argv.slice(2);
const say = s => console.log(s);
const KNOWN = new Set(['ask', 'retrieve', 'compare', 'golden']);
const NEVER = new Set(['step', 'test', 'progress', 'setup', 'checkpoint', 'hint', 'doctor', 'start', 'help']);

function usage() {
  say(`npm run live -- <command>      run a lab command on REAL models, with your own OpenRouter key

  npm run live -- check
  npm run live -- ask "your question" --retriever hybrid-rerank
  npm run live -- eval/run.mjs --retriever hybrid --k 5 --out results/live-hybrid.json
  npm run live -- eval/ragas.mjs --retriever hybrid-rerank --k 3 --out results/live-ragas-hybrid-rerank.json

One-time, in your terminal:  export OPENROUTER_API_KEY=<your key>   (never put it in a file, a prompt, the chat or Claude)
The checks (npm test, npm run step) always use the stand-ins. Name live results files results/live-*.json.`);
}
function banner() {
  say(`LIVE MODE: real models, with your own key${PROVIDER === 'groq' ? 's' : ''}.
  language model   ${MODELS.chat}${PROVIDER === 'groq' ? '  (through Groq)' : ''}
  embeddings       ${MODELS.embed}
  reranker         ${MODELS.rerank === 'llm' ? 'the language model, scoring every passage in one call' : MODELS.rerank === 'auto' ? 'the cross-encoder (cohere/rerank-v3.5), or the language model if your account cannot use it' : MODELS.rerank}
  spend cap        $${CAP_USD.toFixed(2)} for this command. Answers are kept in .lab/live-cache.jsonl, so a re-run is quick and reports the same cost.
  These numbers are REAL. They will not match the stand-in numbers, and that is the point.
`);
}

if (!cmd || cmd === '--help' || cmd === '-h') { usage(); process.exit(cmd ? 0 : 2); }
if (NEVER.has(cmd)) { say(`"${cmd}" always runs on the stand-in models, so the checks stay the same for everyone. Run it as usual:  npm run ${cmd === 'test' ? 'test' : cmd}${cmd === 'step' ? ' -- N' : ''}`); process.exit(2); }
if (!keyFor('openrouter')) { console.error(NO_KEY); process.exit(2); }
if (PROVIDER === 'groq' && !keyFor('groq')) { console.error(NO_GROQ_KEY); process.exit(2); }

if (cmd === 'check') {
  banner();
  const { embed, cosine, rerank, expand, ragas, meter } = await import('../../engine/index.mjs');
  const steps = [
    ['embeddings', () => { const a = embed('I was charged twice for my bill'), b = embed('my payment was taken two times'); return `${a.length} numbers per text; two similar sentences score ${cosine(a, b).toFixed(2)}`; }],
    ['reranker', () => { const r = rerank('what does E-5012 mean', [{ id: 'roaming', text: 'Pack R-7 gives 7 days of roaming.' }, { id: 'e5012', text: 'Error E-5012 means the payment gateway did not answer in time.' }]); return `best first: ${r.map(x => `${x.id} ${x.score}`).join(', ')}`; }],
    ['language model', () => `rewrote one question as: ${JSON.stringify(expand('How do I keep my number, and is there an exit fee on the 24-month plan?', 2))}`],
    ['judge', () => { const s = ragas({ question: 'What does E-5012 mean?', answer: 'It means the payment gateway did not answer in time.', contexts: [{ id: 'e', section: 'errors#e-5012', text: 'Error E-5012 means the payment gateway did not answer in time.' }], facts: ['payment gateway did not answer in time'], gold: ['errors#e-5012'] }); return `four scores: ${JSON.stringify(s)}`; }],
  ];
  let bad = 0;
  for (const [name, fn] of steps) {
    meter.reset();
    try { const out = fn(); const u = meter.snapshot(); say(`  ok    ${name.padEnd(15)} ${String(u.ms).padStart(5)} ms  $${u.usd.toFixed(5)}   ${out}`); }
    catch (e) { bad += 1; say(`  FAIL  ${name.padEnd(15)} ${e instanceof LiveError || e?.code ? e.message : e.stack}`); if (e?.code === 'auth' || e?.code === 'credit') break; }
  }
  say(bad ? `\n${bad} problem(s). Fix the first one, then run  npm run live -- check  again.` : '\nLive mode is ready. Try:  npm run live -- ask "What does error E-5012 mean?" --retriever hybrid-rerank');
  process.exit(bad ? 1 : 0);
}

const script = KNOWN.has(cmd) ? path.join(root, 'scripts', `${cmd}.mjs`) : path.resolve(root, cmd);
if (!existsSync(script) || !script.endsWith('.mjs') || !script.startsWith(root)) { console.error(`"${cmd}" is not a lab script. Try: ask, retrieve, compare, golden, or a file such as eval/run.mjs`); usage(); process.exit(2); }
banner();
const r = spawnSync(process.execPath, [script, ...rest], { cwd: root, stdio: 'inherit', env: { ...process.env, AE2_ENGINE: 'live', AE2_QUIET: '1' } });
process.exit(r.status ?? 1);
