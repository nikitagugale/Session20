// `npm run ask -- "your question" [--retriever hybrid] [--k 3]`: the whole bot. Lab fixture: please leave it alone.
import { getIndex } from '../src/index.mjs';
import { answerQuestion } from '../src/rag.mjs';
import { NAMES } from '../src/retrieve/index.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i > -1 ? args[i + 1] : fallback; };
const flagValues = new Set(['--retriever', '--k']);
const question = args.filter((a, i) => !a.startsWith('--') && !flagValues.has(args[i - 1])).join(' ').trim();
if (!question) { console.error(`usage: npm run ask -- "your question" [--retriever ${NAMES.join('|')}] [--k 3]`); process.exit(2); }
const name = opt('retriever', 'dense');
getIndex();
try {
  const r = await answerQuestion(question, name, { k: Number(opt('k', 3)) });
  console.log(`Question: ${question}\nRetriever: ${name}\n`);
  r.contexts.forEach((c, i) => console.log(`  [${i + 1}] ${c.section}\n      ${c.text.replace(/\n/g, ' ⏎ ').slice(0, 140)}…`));
  console.log(`\nAnswer: ${r.answer}`);
} catch (e) { console.error(`${name} failed: ${e.message}`); process.exit(1); }
