import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../config/api.js';
import './AssistantPage.css';

function errorMessage(error) {
  return error.response?.data?.message || error.message || 'Something went wrong.';
}

async function streamAnswer(question, signal, onEvent) {
  const send = () => fetch(`${api.defaults.baseURL}/ai/ask/stream`, {
    method: 'POST', credentials: 'include', signal,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question }),
  });
  let response = await send();
  if (response.status === 401) {
    await api.post('/users/refresh');
    response = await send();
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || `Request failed (${response.status}).`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      pending += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let boundary;
      while ((boundary = pending.indexOf('\n\n')) !== -1) {
        const frame = pending.slice(0, boundary);
        pending = pending.slice(boundary + 2);
        const event = frame.split('\n').find((line) => line.startsWith('event: '))?.slice(7);
        const data = frame.split('\n').find((line) => line.startsWith('data: '))?.slice(6);
        if (event && data) onEvent(event, JSON.parse(data));
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
}

export default function AssistantPage() {
  const [documents, setDocuments] = useState([]);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [text, setText] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const controller = useRef(null);
  const fileInput = useRef(null);

  const loadDocuments = useCallback(async () => {
    const { data } = await api.get('/ai/documents');
    setDocuments(data.documents);
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/ai/documents').then(({ data }) => {
      if (active) setDocuments(data.documents);
    }).catch((err) => { if (active) setError(errorMessage(err)); });
    return () => { active = false; controller.current?.abort(); };
  }, []);

  async function addDocument(event) {
    event.preventDefault();
    setError(''); setNotice('');
    if (!file && !text.trim()) { setError('Choose a file or enter some text.'); return; }
    setSaving(true);
    try {
      let result;
      if (file) {
        const form = new FormData();
        form.append('file', file);
        result = await api.post('/ai/upload', form);
      } else {
        result = await api.post('/ai/ingest', { text, sourceName: sourceName.trim() || 'Manual text' });
      }
      setNotice(`Added ${result.data.sourceName} (${result.data.chunksAdded} chunks).`);
      setText(''); setSourceName(''); setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      await loadDocuments();
    } catch (err) { setError(errorMessage(err)); }
    finally { setSaving(false); }
  }

  async function removeDocument(id) {
    setError(''); setNotice('');
    try {
      await api.delete(`/ai/documents/${id}`);
      await loadDocuments();
      setNotice('Document removed.');
    } catch (err) { setError(errorMessage(err)); }
  }

  async function ask(event) {
    event.preventDefault();
    const q = question.trim();
    if (!q || controller.current) return;
    setError(''); setNotice(''); setQuestion(''); setBusy(true);
    const id = crypto.randomUUID();
    const abort = new AbortController();
    controller.current = abort;
    setMessages((old) => [...old, { id, question: q, answer: '', sources: [] }]);
    const update = (change) => setMessages((old) => old.map((item) =>
      item.id === id ? change(item) : item));
    try {
      let completed = false;
      await streamAnswer(q, abort.signal, (eventName, data) => {
        if (eventName === 'sources') update((item) => ({ ...item, sources: data }));
        if (eventName === 'token') update((item) => ({ ...item, answer: item.answer + data.text }));
        if (eventName === 'done') completed = true;
        if (eventName === 'error') throw new Error(data.message);
      });
      if (!completed) throw new Error('The response ended early.');
    } catch (err) {
      if (abort.signal.aborted) setNotice('Response stopped.');
      else setError(errorMessage(err));
    } finally {
      controller.current = null;
      setBusy(false);
    }
  }

  return (
    <main className="assistant-page">
      <header>
        <p className="assistant-eyebrow">Lumière workspace</p>
        <h1>Document assistant</h1>
        <p>Add your own documents and ask questions about them.</p>
      </header>
      {error && <p role="alert" className="assistant-error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="assistant-grid">
        <section className="assistant-panel">
          <h2>Documents</h2>
          <form onSubmit={addDocument}>
            <label>Upload PDF, TXT or Markdown
              <input ref={fileInput} type="file" accept=".pdf,.txt,.md" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
            <p className="assistant-muted">Or add plain text</p>
            <label>Document name
              <input value={sourceName} maxLength={200} onChange={(e) => setSourceName(e.target.value)} />
            </label>
            <label>Text
              <textarea value={text} maxLength={500000} rows={4} onChange={(e) => setText(e.target.value)} />
            </label>
            <button disabled={saving}>{saving ? 'Adding…' : 'Add document'}</button>
          </form>
          <h3>Your documents</h3>
          {documents.length === 0 ? <p className="assistant-muted">No documents yet.</p> :
            <ul className="assistant-docs">{documents.map((doc) => (
              <li key={doc.documentId}>
                <span>{doc.sourceName} <small>({doc.chunkCount} chunks)</small></span>
                <button type="button" onClick={() => removeDocument(doc.documentId)}>Remove</button>
              </li>
            ))}</ul>}
        </section>
        <section className="assistant-panel">
          <h2>Ask a question</h2>
          <div className="assistant-messages" aria-live="polite">
            {messages.length === 0 && <p className="assistant-muted">Add a document, then ask a question about it.</p>}
            {messages.map((message) => (
              <article key={message.id}>
                <h3>{message.question}</h3>
                <p className="assistant-answer">{message.answer || '…'}</p>
                {message.sources.length > 0 && <details>
                  <summary>Sources</summary>
                  {message.sources.map((source) => (
                    <p key={`${source.documentId}-${source.chunkIndex}`}>
                      <strong>{source.sourceName}</strong> · chunk {source.chunkIndex + 1}<br />{source.text}
                    </p>
                  ))}
                </details>}
              </article>
            ))}
          </div>
          <form onSubmit={ask}>
            <label>Question
              <textarea value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={4000} rows={3} />
            </label>
            <button disabled={busy || !question.trim()}>Ask</button>
            {busy && <button type="button" onClick={() => controller.current?.abort()}>Stop</button>}
          </form>
        </section>
      </div>
    </main>
  );
}
