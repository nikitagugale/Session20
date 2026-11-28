// Lab fixture: please leave it alone. Reads the knowledge base and the golden set.
// A knowledge-base file is Markdown. Every "## [id] Heading" starts a SECTION whose id is "<file>#<id>", for example plans#up-24.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');

/** loadDocs() -> [{ id, title, text, sections: [{ id, heading, body, start, end }] }]. `text` is the whole file, headings included. */
export function loadDocs(dir = path.join(root, 'data', 'kb')) {
  return readdirSync(dir).filter(f => f.endsWith('.md')).sort().map(f => {
    const id = f.replace(/\.md$/, '');
    const text = readFileSync(path.join(dir, f), 'utf8').replace(/\r/g, '');
    let title = ''; const sections = []; let offset = 0;
    for (const line of text.split('\n')) {
      const h1 = /^# (.+)$/.exec(line);
      const h2 = /^## \[([a-z0-9-]+)\] (.+)$/.exec(line);
      if (h1 && !title) title = h1[1];
      if (h2) { if (sections.length) sections.at(-1).end = offset; sections.push({ id: `${id}#${h2[1]}`, heading: h2[2], start: offset, end: text.length, body: '' }); }
      offset += line.length + 1;
    }
    for (const s of sections) s.body = text.slice(s.start, s.end).split('\n').slice(1).join('\n').trim();
    return { id, title, text, sections };
  });
}

/** loadGolden() -> [{ id, type, question, gold: [section ids], facts: [strings the answer needs] }] */
export function loadGolden(file = path.join(root, 'data', 'golden.jsonl')) {
  return readFileSync(file, 'utf8').split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
}
