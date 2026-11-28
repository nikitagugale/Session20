// Lab engine: the models. Import from here. (It lives next to rag-lab/, outside the folder you open, as a vendor's service would.)
//
// WHICH MODELS? Real ones whenever they are available, the stand-ins when they are not. Decided once, when a command starts:
//   AE2_ENGINE=auto (the default)  your OPENROUTER_API_KEY is set and the services answer a tiny test  ->  REAL models (live.mjs)
//                                  no key, or the test fails (no credit, no network...)                 ->  the STAND-IN models, and a failed test says why
//   AE2_ENGINE=live                real models only: if they are not available the command stops, with the reason (no fallback)
//   AE2_ENGINE=standin             the stand-in models only: instant, free, the same every time, and the numbers on the cards
// A run never mixes the two: every number in one results file comes from one engine, and meter.snapshot().engine says which.
// The checks (`npm test`, `npm run step`) always use the stand-ins, whatever your shell says.
import { WANT, PROVIDER, keyFor } from './live-config.mjs';

const standin = () => import('./standin.mjs');
let impl, name = 'standin';
const haveKeys = !!keyFor('openrouter') && (PROVIDER !== 'groq' || !!keyFor('groq'));
if (WANT === 'standin' || (WANT === 'auto' && !haveKeys)) {
  if (WANT === 'auto' && PROVIDER === 'groq' && keyFor('openrouter') && !keyFor('groq')) console.error('[engine] LLM_PROVIDER=groq needs GROQ_API_KEY as well, so this run uses the stand-in models.');
  impl = await standin();                                                 // no key is the normal case for a lab: stay quiet and just work
} else {
  const live = await import('./live.mjs');                                // in strict mode, with no key, this prints how to set one and stops
  const p = live.ensureProbe();
  if (p.ok) {
    impl = live; name = 'live'; live.activate();
    if (!process.env.AE2_QUIET) console.error(`[engine] live: ${live.describe()}${p.note ? ` (${p.note})` : ''}. For the stand-in models instead:  AE2_ENGINE=standin`);
  } else if (WANT === 'live') {
    console.error(`live mode is not available: ${p.reason}\nFor the stand-in models:  AE2_ENGINE=standin`); process.exit(1);
  } else {
    console.error(`[engine] live mode is OFF (${String(p.reason).slice(0, 170)}). Using the stand-in models, so these are not real-model numbers. Silence this:  AE2_ENGINE=standin`);
    impl = await standin();
  }
}
export const { embed, embedMany, cosine, DIM, rerank, expand, hyde, answer, ragas } = impl;
const m = impl.meter;
export const meter = { embed: n => m.embed(n), rerank: p => m.rerank(p), llm: n => m.llm(n), reset: () => m.reset(), snapshot: () => ({ ...m.snapshot(), engine: name }) };
export const ENGINE = name;
