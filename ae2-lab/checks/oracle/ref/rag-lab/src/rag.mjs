// Lab fixture: please leave it alone. The whole RAG pipeline for one question: retrieve with the retriever you pick, then answer from what came back.
// answerQuestion(question, retrieverName, { k }) -> { question, contexts: [{ id, section, text }], answer }
import { answer } from '../../engine/index.mjs';
import { getRetriever } from './retrieve/index.mjs';

export async function answerQuestion(question, retrieverName = 'dense', { k = 5 } = {}) {
  const search = await getRetriever(retrieverName);
  const hits = await search(question, { k });
  const contexts = hits.map(h => ({ id: h.id, section: h.section, text: h.text }));
  return { question, contexts, answer: answer(question, contexts).text };
}
