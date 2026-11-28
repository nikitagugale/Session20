// Contextual chunking: cut each SECTION into chunks on line boundaries (a line is one fact), and put the document title and the section
// heading at the top of EVERY chunk. A chunk that says "Data: unlimited" now also says which plan it is about.
export const MAX_CHARS = 450;

export function chunkDocs(docs) {
  const chunks = [];
  for (const doc of docs) {
    for (const s of doc.sections) {
      const header = `[${doc.title} > ${s.heading}]`;
      const lines = s.body.split('\n').map(l => l.trim()).filter(Boolean);
      let current = []; let length = 0; let n = 0;
      const flush = () => {
        if (!current.length) return;
        chunks.push({ id: `${s.id}~${n++}`, doc: doc.id, section: s.id, text: `${header}\n${current.join('\n')}` });
        current = []; length = 0;
      };
      for (const line of lines) {
        if (length + line.length > MAX_CHARS && current.length) flush();
        current.push(line); length += line.length + 1;
      }
      flush();
    }
  }
  return chunks;
}
