import express from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { config, vectorModel, safeError } from "./config.ts";
import { db, init, corpus, cases, runs, insertCase } from "./db.ts";
import { redis, indexDocs } from "./retrieval.ts";
import { pipeline } from "./graph.ts";
import { startExperiment } from "./runner.ts";
import { verifyTrace, traceStatus, traceUrl, flushTraces } from "./tracing.ts";

const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  const host = req.get("host") ?? "";
  if (!["localhost:" + config.PORT, "127.0.0.1:" + config.PORT].includes(host))
    return res.sendStatus(403);
  if (
    req.method === "POST" &&
    (!req.is("application/json") || (req.get("origin") && req.get("origin") !== "http://" + host))
  )
    return res.sendStatus(403);
  res.set("X-Content-Type-Options", "nosniff");
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'",
  );
  next();
});
app.use(express.json({ limit: "64kb" }));
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
const str = (max: number) => z.string().trim().min(1).max(max);
const params = z.object({
  mode: z.enum(["keyword", "vector", "hybrid"]),
  k: z.number().int().min(1).max(10),
  stage: z.enum(["retrieve", "generate", "judge"]),
});
const jobs = new Set<Promise<void>>();

app.get("/api/state", async (_req, res) => {
  const [docs, items, experiments, indexed] = await Promise.all([
    corpus(),
    cases(),
    runs(),
    db.query("SELECT doc_id FROM rag_evaluation_lab_vectors WHERE model=$1", [vectorModel]),
  ]);
  res.json({
    docs,
    items,
    experiments,
    indexed: indexed.rows.map((x) => x.doc_id),
    services: {
      postgres: true,
      redis: redis.status === "ready",
      smith: traceStatus,
      llm: config.llm,
      embedding: vectorModel,
      canJudge: config.LLM_PROVIDER === "openai" && !!config.LLM_API_KEY,
    },
  });
});
app.get("/api/runs/:id", async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const [run] = await runs(id);
  if (!run) return res.status(404).json({ error: "实验不存在" });
  const rows = await db.query(
    "SELECT detail FROM rag_evaluation_lab_results WHERE run_id=$1 ORDER BY case_id",
    [id],
  );
  res.json({ run, details: rows.rows.map((r) => r.detail) });
});
app.post("/api/runs", async (req, res) => {
  if (jobs.size >= 2) return res.status(429).json({ error: "已有两组实验在运行，请稍候" });
  const { name, dataset, ...p } = params.extend({ name: str(70), dataset: str(50) }).parse(req.body);
  if (p.stage === "judge" && config.LLM_PROVIDER === "fake") throw new Error("模型裁判需要真实模型");
  const items = (await cases()).filter((x) => x.dataset === dataset);
  const { id, finished } = await startExperiment(name, items, p);
  jobs.add(finished);
  void finished.catch((e) => console.error(safeError(e))).finally(() => jobs.delete(finished));
  res.status(202).json({ id });
});
app.post("/api/debug", async (req, res) => {
  const { question, ...p } = params
    .extend({ question: str(800), stage: z.enum(["generate", "retrieve"]) })
    .parse(req.body);
  const docs = await corpus();
  if (p.mode !== "keyword") await indexDocs(docs);
  const result = await pipeline(docs)(
    { id: "debug", question, dataset: "单题调试", reference: "", relevant: [] },
    p,
    "debug",
  );
  void flushTraces();
  res.json(result);
});
app.post("/api/docs", async (req, res) => {
  const { title, body } = z.object({ title: str(90), body: str(2000) }).parse(req.body);
  const id = "U" + randomUUID().slice(0, 12);
  await db.query("INSERT INTO rag_evaluation_lab_documents(id,title,body) VALUES($1,$2,$3)", [
    id,
    title,
    body,
  ]);
  res.status(201).json({ id });
});
app.post("/api/index", async (_req, res) => {
  await indexDocs(await corpus());
  res.json({ ok: true });
});
app.post("/api/cases", async (req, res) => {
  const s = z
    .object({
      dataset: str(50),
      question: str(800),
      reference: str(1600),
      relevant: z.array(str(32)).min(1).max(50),
    })
    .parse(req.body);
  const valid = new Set((await corpus()).map((d) => d.id));
  if (!s.relevant.every((id) => valid.has(id))) throw new Error("请选择有效的文档");
  const id = "C" + randomUUID().slice(0, 12);
  await insertCase({ ...s, id, relevant: [...new Set(s.relevant)] });
  res.status(201).json({ id });
});
app.post("/api/tracing/verify", async (_req, res) => {
  await verifyTrace(true);
  res.json(traceStatus);
});
app.get("/api/tracing/:id", async (req, res) => {
  const url = await traceUrl(z.uuid().parse(req.params.id));
  if (!url.startsWith("https://")) throw new Error("无法打开该链接");
  res.json({ url });
});
app.use(express.static("dist", { dotfiles: "deny" }));
app.use(((err, req, res, _next) => {
  const bad = err instanceof z.ZodError;
  const duplicate = err.code === "23505";
  res
    .status(bad ? 400 : duplicate ? 409 : 500)
    .json({ error: bad ? "请检查输入内容和长度" : duplicate ? "该题目已存在" : safeError(err) });
}) as express.ErrorRequestHandler);

await init();
// A single local server owns the jobs. Recover unfinished rows after an interrupted session.
const lock = await db.connect();
if (
  !(await lock.query("SELECT pg_try_advisory_lock(hashtext('rag_evaluation_lab_server')) AS acquired"))
    .rows[0].acquired
) {
  throw new Error("已有 rag_evaluation_lab 服务在运行");
}
lock.on("error", () => process.exit(1));
await db.query(
  "UPDATE rag_evaluation_lab_runs SET status='failed',error='上次服务中断，请重跑',finished_at=now() WHERE status='running'",
);
void verifyTrace();
const server = app.listen(config.PORT, "127.0.0.1", () =>
  console.log("RAG Eval Lab  http://127.0.0.1:" + config.PORT),
);
async function stop() {
  server.close();
  await Promise.allSettled(jobs);
  await flushTraces();
  redis.disconnect();
  lock.release(true);
  await db.end();
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
