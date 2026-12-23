import { randomUUID } from 'node:crypto';
import { ApiError } from '../utils/ApiError.js';
import { saveDocument, findSources } from './ragStore.js';

const baseUrl = () => (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const model = () => process.env.RAG_EMBED_MODEL || 'nomic-embed-text';
const chatModel = () => process.env.RAG_CHAT_MODEL || 'phi4-mini';

async function ollama(path, body, signal) {
  let response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal || AbortSignal.timeout(180000),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(502, 'Could not reach Ollama. Check that it is running.');
  }
  if (!response.ok) throw new ApiError(502, `Ollama returned HTTP ${response.status}. Check the configured model.`);
  return response;
}

export function chunkText(text, size = 120, overlap = 25) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const chunks = [];
  for (let start = 0; start < words.length; start += size - overlap) {
    chunks.push(words.slice(start, start + size).join(' '));
    if (start + size >= words.length) break;
  }
  return chunks;
}

async function embed(texts) {
  const response = await ollama('/api/embed', { model: model(), input: texts });
  const data = await response.json();
  if (!Array.isArray(data.embeddings) || data.embeddings.length !== texts.length ||
      data.embeddings.some((v) => !Array.isArray(v) || !v.length || v.some((n) => !Number.isFinite(n)))) {
    throw new ApiError(502, 'Ollama returned an unexpected embedding response.');
  }
  return data.embeddings;
}

export async function ingestText(userId, text, sourceName) {
  if (typeof text !== 'string' || !text.trim()) throw new ApiError(400, 'Text is required.');
  if (text.length > 500000) throw new ApiError(400, 'Text exceeds 500,000 characters.');
  if (typeof sourceName !== 'string' || !sourceName.trim() || sourceName.length > 200) {
    throw new ApiError(400, 'Source name must contain 1 to 200 characters.');
  }
  const texts = chunkText(text);
  const chunks = [];
  for (let start = 0; start < texts.length; start += 8) {
    const batch = texts.slice(start, start + 8);
    const vectors = await embed(batch);
    batch.forEach((text, index) => chunks.push({ index: start + index, text, embedding: vectors[index] }));
  }
  const id = randomUUID();
  await saveDocument({ id, userId, sourceName: sourceName.trim(), model: model(), chunks });
  return { documentId: id, sourceName: sourceName.trim(), chunksAdded: chunks.length };
}

export async function retrieveSources(userId, question) {
  const [vector] = await embed([question]);
  return findSources(userId, vector, model());
}

export function requestAnswer(question, sources, { stream = false, signal } = {}) {
  const context = sources.map((source, index) => `[${index + 1}] ${source.text}`).join('\n\n');
  return ollama('/api/chat', {
    model: chatModel(), stream,
    messages: [
      { role: 'system', content: 'Answer using the supplied context. If it does not contain the answer, say you do not know.' },
      { role: 'user', content: `Context:\n${context}\n\nQuestion: ${question}` },
    ],
  }, signal);
}

export async function* jsonLines(body) {
  const decoder = new TextDecoder();
  let pending = '';
  for await (const chunk of body) {
    pending += decoder.decode(chunk, { stream: true });
    let newline;
    while ((newline = pending.indexOf('\n')) !== -1) {
      const line = pending.slice(0, newline).trim();
      pending = pending.slice(newline + 1);
      if (line) yield JSON.parse(line);
    }
  }
  pending += decoder.decode();
  if (pending.trim()) yield JSON.parse(pending);
}
