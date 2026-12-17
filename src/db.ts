import pg from "pg";
import { readFile } from "node:fs/promises";
import { config } from "./config.ts";
import { documents, samples, quickSet } from "../data/interview.ts";
import type { Doc, Sample, Experiment } from "./types.ts";

export const db = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 8,
  connectionTimeoutMillis: 4000,
  application_name: "rag_evaluation_lab",
  options: "-c search_path=public -c statement_timeout=15000",
});
db.on("error", () => console.error("数据库连接中断"));

export async function init() {
  const schema = await readFile(new URL("../sql/schema.sql", import.meta.url), "utf8");
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('rag_evaluation_lab_schema'))");
    const ext = await client.query("SELECT extversion FROM pg_extension WHERE extname='vector'");
    if (!ext.rowCount) throw new Error("postgres 数据库需预先安装 vector 扩展");
    await client.query(schema);
    for (const d of documents)
      await client.query(
        "INSERT INTO rag_evaluation_lab_documents(id,title,body) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING",
        [d.id, d.title, d.body],
      );
    for (const s of [...samples, ...quickSet]) await insertCase(s, client, true);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
export async function insertCase(s: Sample, conn: pg.Pool | pg.PoolClient = db, seed = false) {
  await conn.query(
    "INSERT INTO rag_evaluation_lab_cases(id,dataset,question,reference,relevant) VALUES($1,$2,$3,$4,$5)" +
      (seed ? " ON CONFLICT(id) DO NOTHING" : ""),
    [s.id, s.dataset, s.question, s.reference, s.relevant],
  );
}
export async function corpus(): Promise<Doc[]> {
  return (
    await db.query("SELECT id,title,body FROM rag_evaluation_lab_documents ORDER BY created_at,id")
  ).rows;
}
export async function cases(): Promise<Sample[]> {
  return (
    await db.query(
      "SELECT id,dataset,question,reference,relevant FROM rag_evaluation_lab_cases ORDER BY created_at,id",
    )
  ).rows;
}
export async function runs(id?: string): Promise<Experiment[]> {
  return (
    await db.query(
      `SELECT r.*, (SELECT count(*)::int FROM rag_evaluation_lab_results d WHERE d.run_id=r.id) completed
    FROM rag_evaluation_lab_runs r ${id ? "WHERE r.id=$1" : ""} ORDER BY created_at DESC`,
      id ? [id] : [],
    )
  ).rows;
}
