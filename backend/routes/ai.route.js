import { Router, json } from 'express';
import multer from 'multer';
import { basename, extname } from 'node:path';
import { PDFParse } from 'pdf-parse';
import { loggedIn } from '../middlewares/auth.js';
import { ApiError } from '../utils/ApiError.js';
import { ingestText, retrieveSources, requestAnswer, jsonLines } from '../services/ragService.js';
import { listDocuments, deleteDocument } from '../services/ragStore.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

router.use(loggedIn);
router.use(json({ limit: '1mb' }));
router.use((req, res, next) => {
  const id = Number(req.user.id);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) {
    return next(new ApiError(400, 'Invalid user ID.'));
  }
  req.ragUserId = id;
  next();
});

function questionFrom(body) {
  if (typeof body?.question !== 'string' || !body.question.trim() || body.question.length > 4000) {
    throw new ApiError(400, 'A question of up to 4000 characters is required.');
  }
  return body.question.trim();
}

router.post('/ingest', async (req, res) => {
  const result = await ingestText(req.ragUserId, req.body?.text, req.body?.sourceName ?? 'Manual text');
  res.status(201).json(result);
});

router.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) throw new ApiError(400, 'Upload a file using the file field.');
  const sourceName = basename(req.file.originalname).slice(0, 200);
  const extension = extname(sourceName).toLowerCase();
  let text;
  if (extension === '.pdf') {
    const parser = new PDFParse({ data: req.file.buffer });
    try {
      text = (await parser.getText()).text;
    } catch {
      throw new ApiError(400, 'The PDF could not be read.');
    } finally {
      await parser.destroy();
    }
  } else if (extension === '.txt' || extension === '.md') {
    text = req.file.buffer.toString('utf8');
  } else {
    throw new ApiError(400, 'Supported file types are PDF, TXT and Markdown.');
  }
  res.status(201).json(await ingestText(req.ragUserId, text, sourceName));
});

router.get('/documents', async (req, res) => {
  res.json({ documents: await listDocuments(req.ragUserId) });
});

router.delete('/documents/:id', async (req, res) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
    throw new ApiError(400, 'Invalid document ID.');
  }
  if (!await deleteDocument(req.ragUserId, req.params.id)) throw new ApiError(404, 'Document not found.');
  res.json({ success: true });
});

router.post('/ask', async (req, res) => {
  const question = questionFrom(req.body);
  const sources = await retrieveSources(req.ragUserId, question);
  if (!sources.length) return res.json({ answer: 'I do not have any matching context yet.', sources });
  const response = await requestAnswer(question, sources);
  const answer = (await response.json()).message?.content;
  if (typeof answer !== 'string') throw new ApiError(502, 'Ollama returned an unexpected answer.');
  res.json({ answer, sources });
});

router.post('/ask/stream', async (req, res) => {
  const question = questionFrom(req.body);
  const sources = await retrieveSources(req.ragUserId, question);
  const controller = new AbortController();
  res.on('close', () => { if (!res.writableEnded) controller.abort(); });
  const response = sources.length ? await requestAnswer(question, sources, { stream: true, signal: controller.signal }) : null;
  if (response && !response.body) throw new ApiError(502, 'Ollama returned an empty stream.');
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
  res.flushHeaders();
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  try {
    send('sources', sources);
    if (!response) {
      send('token', { text: 'I do not have any matching context yet.' });
    } else {
      let completed = false;
      for await (const part of jsonLines(response.body)) {
        if (part.error) throw new Error(part.error);
        if (part.message?.content) send('token', { text: part.message.content });
        if (part.done) completed = true;
      }
      if (!completed) throw new Error('Incomplete stream.');
    }
    send('done', {});
  } catch {
    if (!controller.signal.aborted) send('error', { message: 'The answer stream ended unexpectedly.' });
  } finally {
    if (!res.destroyed) res.end();
  }
});

router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) return next(new ApiError(400, 'Upload one file up to 10 MB.'));
  if (error.type === 'entity.too.large') return next(new ApiError(413, 'Request body is too large.'));
  next(error);
});

export default router;
