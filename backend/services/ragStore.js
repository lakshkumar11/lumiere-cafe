import { pool } from '../config/db.js';

export async function saveDocument({ id, userId, sourceName, model, chunks }) {
  const dimensions = chunks[0]?.embedding.length;
  if (!dimensions || chunks.some((chunk) => chunk.embedding.length !== dimensions)) {
    throw new Error('Embedding dimensions are inconsistent.');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO rag_documents (id, user_id, source_name, embedding_model, embedding_dimensions)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, userId, sourceName, model, dimensions],
    );
    for (let start = 0; start < chunks.length; start += 100) {
      const values = [];
      const placeholders = chunks.slice(start, start + 100).map((chunk) => {
        const offset = values.length;
        values.push(id, chunk.index, chunk.text, JSON.stringify(chunk.embedding));
        return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}::vector)`;
      });
      await client.query(
        `INSERT INTO rag_chunks (document_id, chunk_index, text, embedding)
         VALUES ${placeholders.join(', ')}`, values,
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function findSources(userId, vector, model, limit = 3) {
  const { rows } = await pool.query(
    `SELECT d.id AS "documentId", d.source_name AS "sourceName",
            c.chunk_index AS "chunkIndex", c.text,
            1 - (c.embedding <=> $1::vector) AS score
     FROM rag_chunks AS c
     JOIN rag_documents AS d ON d.id = c.document_id
     WHERE d.user_id = $2 AND d.embedding_model = $3 AND d.embedding_dimensions = $4
     ORDER BY c.embedding <=> $1::vector
     LIMIT $5`,
    [JSON.stringify(vector), userId, model, vector.length, limit],
  );
  return rows;
}

export async function listDocuments(userId) {
  const { rows } = await pool.query(
    `SELECT d.id AS "documentId", d.source_name AS "sourceName", d.created_at AS "createdAt",
            count(c.chunk_index)::integer AS "chunkCount"
     FROM rag_documents AS d LEFT JOIN rag_chunks AS c ON c.document_id = d.id
     WHERE d.user_id = $1 GROUP BY d.id ORDER BY d.created_at DESC`, [userId],
  );
  return rows;
}

export async function deleteDocument(userId, id) {
  const result = await pool.query('DELETE FROM rag_documents WHERE id = $1 AND user_id = $2', [id, userId]);
  return result.rowCount > 0;
}
