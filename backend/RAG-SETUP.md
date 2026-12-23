# Lumière document assistant

The assistant uses the existing PostgreSQL database with pgvector and a local Ollama instance. Each signed-in user has their own document collection.

## Setup

Install pgvector for the PostgreSQL version running your database. On Homebrew, use `brew install pgvector`. Start PostgreSQL and Ollama, then pull the models.

```sh
ollama pull nomic-embed-text
ollama pull phi4-mini
```

Use Node.js 22 or newer. From the backend directory, install dependencies and apply the additive migration.

```sh
npm install
npm run migrate:rag
```

The migration uses the existing `DATABASE_URL` from `.env`. The database role must be able to create the vector extension and tables. Optional settings in `.env` are

```dotenv
OLLAMA_BASE_URL=http://127.0.0.1:11434
RAG_EMBED_MODEL=nomic-embed-text
RAG_CHAT_MODEL=phi4-mini
```

Start the backend and frontend with their usual `npm run dev` commands. Sign in and open **Assistant**. Upload PDF, TXT or Markdown, or paste text. Ask a question to see the streamed answer and its source chunks. Documents can be listed and removed from the page.

## API

All routes use the existing signed-in session.

| Method | Path | Input |
| --- | --- | --- |
| POST | `/api/ai/ingest` | JSON with `text` and optional `sourceName` |
| POST | `/api/ai/upload` | Multipart field `file` |
| GET | `/api/ai/documents` | None |
| DELETE | `/api/ai/documents/:id` | Document UUID |
| POST | `/api/ai/ask` | JSON with `question` |
| POST | `/api/ai/ask/stream` | JSON with `question` |

The stream emits `sources`, `token`, `done` and, on a generation error, `error` events. Uploads are limited to 10 MB and extracted text to 500,000 characters. Scanned PDFs need text recognition first.

## Storage

`rag_documents` stores metadata and ownership. `rag_chunks` stores text and vectors. Text is split into 120-word chunks with 25-word overlap. Retrieval uses exact cosine distance for the matching embedding model and dimensions. Re-ingest documents after changing the embedding model.

## Verification

Run `npm run verify:rag` from the backend after migration. It creates a temporary PostgreSQL schema, exercises the actual RAG routes with a test identity and Ollama, then removes the schema. The database role needs permission to create and drop that temporary schema. The existing sign-in flow can be checked in the browser.

The development-only `db:reset` command also recreates the RAG tables and deletes existing application and RAG data. Use `migrate:rag` to add RAG tables to an existing database.
