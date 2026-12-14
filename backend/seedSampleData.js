// Load .env before importing the database connection.
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { pool } from "./config/db.js";

const seedFile = fileURLToPath(new URL("./models/sample-data.sql", import.meta.url));

try {
  const sql = await readFile(seedFile, "utf8");
  await pool.query(sql);
  console.log("Sample cafe, tables, and schedule added.");
} catch (error) {
  console.error("Could not add sample data:", error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
