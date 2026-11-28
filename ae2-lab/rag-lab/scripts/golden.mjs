// `npm run golden`: is the golden set sound? Counts by question type, and checks that every answer section exists and that every fact the answer needs
// really is in one of its sections. Lab fixture: please leave it alone.
import { loadDocs, loadGolden } from '../src/load.mjs';

const docs = loadDocs();
const sections = new Map(docs.flatMap(d => d.sections.map(s => [s.id, s])));
const golden = loadGolden();
const problems = [];
const ids = new Set();
for (const g of golden) {
  if (ids.has(g.id)) problems.push(`${g.id}: the id is used twice`);
  ids.add(g.id);
  if (!g.question || !g.type || !Array.isArray(g.gold) || !g.gold.length || !Array.isArray(g.facts)) problems.push(`${g.id}: needs id, type, question, gold (a list) and facts (a list)`);
  for (const s of g.gold ?? []) if (!sections.has(s)) problems.push(`${g.id}: the answer section "${s}" does not exist`);
  const text = (g.gold ?? []).map(s => sections.get(s)?.body ?? '').join('\n').toLowerCase();
  for (const f of g.facts ?? []) if (!text.includes(f.toLowerCase())) problems.push(`${g.id}: the fact "${f}" is not in its answer sections`);
}
const byType = {};
for (const g of golden) byType[g.type] = (byType[g.type] ?? 0) + 1;
console.log(`${golden.length} questions, ${sections.size} sections in ${docs.length} documents`);
for (const [t, n] of Object.entries(byType)) console.log(`  ${t.padEnd(15)} ${n}`);
if (problems.length) { console.log(`\n${problems.length} problem(s):`); for (const p of problems) console.log(`  ${p}`); process.exit(1); }
console.log('\nThe golden set is sound: every answer section exists, and every fact is in its section.');
