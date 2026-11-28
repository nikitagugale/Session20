// MILESTONE 2: chunk with context.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imp, evaluate } from '../../../checks/lib/helpers.mjs';

const load = async () => {
  const { loadDocs } = await imp('src/load.mjs');
  const { chunkDocs } = await imp('src/chunk.mjs');
  const docs = loadDocs();
  return { docs, chunks: chunkDocs(docs), sections: new Map(docs.flatMap(d => d.sections.map(s => [s.id, { ...s, title: d.title }]))) };
};

test('2.1 every chunk says which section it came from, and every section is covered', async () => {
  const { chunks, sections } = await load();
  assert.ok(chunks.length >= sections.size, `${chunks.length} chunks for ${sections.size} sections: there should be at least one chunk for each section`);
  for (const c of chunks) { assert.ok(c.id && c.doc && c.text, `a chunk is missing id, doc or text: ${JSON.stringify(c).slice(0, 80)}`); assert.ok(sections.has(c.section), `chunk ${c.id} has section "${c.section}", which does not exist`); }
  const covered = new Set(chunks.map(c => c.section));
  const missing = [...sections.keys()].filter(s => !covered.has(s));
  assert.equal(missing.length, 0, `sections with no chunk at all: ${missing.slice(0, 5).join(', ')}`);
  assert.equal(new Set(chunks.map(c => c.id)).size, chunks.length, 'chunk ids must be unique');
});

test('2.2 every chunk carries its own context: the section heading is in its text', async () => {
  const { chunks, sections } = await load();
  const bad = chunks.filter(c => !c.text.includes(sections.get(c.section).heading));
  assert.equal(bad.length, 0, `${bad.length} of ${chunks.length} chunks do not contain their section heading (for example ${bad[0]?.id}). A chunk that says "Data: unlimited" must also say which plan it is about`);
});

test('2.3 no text is lost: every line of every section is in a chunk of that section', async () => {
  const { chunks, sections } = await load();
  const lost = [];
  for (const s of sections.values()) {
    const text = chunks.filter(c => c.section === s.id).map(c => c.text).join('\n');
    for (const line of s.body.split('\n').map(l => l.trim()).filter(Boolean)) if (!text.includes(line)) lost.push(`${s.id}: ${line.slice(0, 50)}`);
  }
  assert.equal(lost.length, 0, `${lost.length} lines are missing from the chunks, for example ${lost[0]}`);
});

test('2.4 a chunk holds one section only, and none is huge', async () => {
  const { chunks, sections } = await load();
  for (const c of chunks) {
    for (const s of sections.values()) if (s.id !== c.section) assert.ok(!c.text.includes(s.heading), `chunk ${c.id} (${c.section}) also contains the heading of ${s.id}: chunks must not straddle sections`);
    assert.ok(c.text.length <= 700, `chunk ${c.id} is ${c.text.length} characters: too big to be one focused chunk`);
  }
});

test('2.5 it pays off: the dense retriever on your chunks finds the right section far more often than on fixed windows', async () => {
  const { search } = await imp('src/retrieve/dense.mjs');
  const r = await evaluate(search, 3);
  assert.ok(r.overall.recall >= 0.7, `dense recall@3 is ${(r.overall.recall * 100).toFixed(1)}%. The fixed-window baseline is about 38%; good chunks should reach at least 70%`);
  assert.ok(r.byType['needs-context'].recall >= 0.5, `on the questions that name a plan without its code, recall@3 is ${(r.byType['needs-context'].recall * 100).toFixed(1)}%: the chunks still do not say which plan they are about`);
});
