// One chunk per section (split on line boundaries if it is long), each starting with a header: "<doc title> > <section heading>".
// The header means a chunk such as "Data: unlimited data" still says which plan it is about.
export const MAX = 600;

export function chunkDocs(docs) {
  const chunks = [];
  for (const doc of docs) {
    for (const s of doc.sections) {
      const header = `${doc.title} > ${s.heading}`;
      const parts = [];
      let cur = '';
      for (const line of s.body.split('\n').filter(l => l.trim())) {
        if (cur && header.length + cur.length + line.length + 2 > MAX) { parts.push(cur); cur = ''; }
        cur += (cur ? '\n' : '') + line;
      }
      if (cur || !parts.length) parts.push(cur);
      parts.forEach((p, i) => chunks.push({ id: parts.length > 1 ? `${s.id}~${i}` : s.id, doc: doc.id, section: s.id, text: `${header}\n${p}` }));
    }
  }
  return chunks;
}
