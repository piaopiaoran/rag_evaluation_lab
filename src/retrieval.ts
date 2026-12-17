import { Redis } from "ioredis";
import { Embeddings } from "@langchain/core/embeddings";
import { config, vectorModel } from "./config.ts";
import { db } from "./db.ts";
import { bm25, fuse, hash, hashedVector } from "./ranking.ts";
import type { Doc, Hit, Params } from "./types.ts";

export const redis = new Redis(config.REDIS_URL, {
  maxRetriesPerRequest: 1,
  connectTimeout: 1200,
  enableOfflineQueue: false,
  retryStrategy: (times) => Math.min(5000, times * 500),
});
redis.on("error", () => {}); // Unavailable cache is reported by /api/state.

class LabEmbeddings extends Embeddings {
  constructor() {
    super({ maxRetries: 0 });
  }
  async embedDocuments(input: string[]): Promise<number[][]> {
    if (!config.remote) return input.map(hashedVector);
    let r: Response | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        r = await fetch(config.EMBEDDING_BASE_URL.replace(/\/$/, "") + "/embeddings", {
          method: "POST",
          signal: AbortSignal.timeout(20000),
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + config.EMBEDDING_API_KEY,
          },
          body: JSON.stringify({ model: config.EMBEDDING_MODEL, input, encoding_format: "float" }),
        });
        if (r.status < 500) break;
      } catch {
        if (attempt === 1) throw new Error("SiliconFlow 连接失败，请检查网络或重试");
      }
    }
    if (!r) throw new Error("无法连接向量服务");
    if (!r.ok) throw new Error("SiliconFlow 向量请求失败 HTTP " + r.status);
    const { data } = (await r.json()) as { data: { index: number; embedding: number[] }[] };
    const vs = data.sort((a, b) => a.index - b.index).map((item) => item.embedding);
    if (vs.length !== input.length || !vs.every(valid))
      throw new Error("向量数量或维度不正确，要求 1024 维");
    return vs;
  }
  async embedQuery(text: string) {
    return (await this.embedDocuments([text]))[0];
  }
}
function valid(v: unknown): v is number[] {
  return Array.isArray(v) && v.length === 1024 && v.every(Number.isFinite) && v.some((x) => x !== 0);
}
const model = new LabEmbeddings();
const cacheKey = (text: string) => "rag_evaluation_lab_embedding:" + vectorModel + ":" + hash(text);
export async function warmup(questions: string[]) {
  if (redis.status !== "ready") return;
  const missing: string[] = [];
  for (const q of questions) if (!(await redis.exists(cacheKey(q)))) missing.push(q);
  for (let i = 0; i < missing.length; i += 8) {
    const batch = missing.slice(i, i + 8);
    const vectors = await model.embedDocuments(batch);
    for (const [j, q] of batch.entries())
      await redis.set(cacheKey(q), JSON.stringify(vectors[j]), "EX", 86400);
  }
}
async function cachedEmbedding(text: string) {
  const key = cacheKey(text);
  try {
    const v = JSON.parse((await redis.get(key)) ?? "null");
    if (valid(v)) return { v, cached: true };
  } catch {
    /* cache miss */
  }
  const v = await model.embedQuery(text);
  await redis.set(key, JSON.stringify(v), "EX", 86400).catch(() => {});
  return { v, cached: false };
}
export async function indexDocs(docs: Doc[]) {
  const indexed = new Set(
    (
      await db.query("SELECT doc_id FROM rag_evaluation_lab_vectors WHERE model=$1", [vectorModel])
    ).rows.map((r) => r.doc_id),
  );
  const missing = docs.filter((d) => !indexed.has(d.id));
  for (let i = 0; i < missing.length; i += 8) {
    const batch = missing.slice(i, i + 8);
    const vs = await model.embedDocuments(batch.map((d) => d.title + "\n" + d.body));
    for (const [j, d] of batch.entries())
      await db.query(
        "INSERT INTO rag_evaluation_lab_vectors(model,doc_id,embedding) VALUES($1,$2,$3::vector) ON CONFLICT DO NOTHING",
        [vectorModel, d.id, JSON.stringify(vs[j])],
      );
  }
}
export async function retrieve(docs: Doc[], q: string, { mode, k }: Params) {
  const word = mode === "vector" ? [] : bm25(docs, q);
  if (mode === "keyword") return { hits: word.slice(0, k), cached: false };
  const { v, cached } = await cachedEmbedding(q);
  const limit = mode === "hybrid" ? Math.max(k, 12) : k;
  // Exact cosine search for a small lab corpus. Both candidate channels see the same document snapshot.
  const { rows } = await db.query(
    `SELECT d.id,d.title,d.body,1-(v.embedding <=> $1::vector) AS score
    FROM rag_evaluation_lab_vectors v JOIN rag_evaluation_lab_documents d ON v.doc_id=d.id
    WHERE v.model=$2 AND d.id=ANY($3::text[]) ORDER BY v.embedding <=> $1::vector,d.id LIMIT $4`,
    [JSON.stringify(v), vectorModel, docs.map((d) => d.id), limit],
  );
  const vec: Hit[] = rows.map((r, i) => ({ ...r, vectorRank: i + 1 }));
  return { hits: (mode === "hybrid" ? fuse(vec, word.slice(0, limit)) : vec).slice(0, k), cached };
}
