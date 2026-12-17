import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { documents, samples } from "../data/interview.ts";

test("LangGraph 生成分支及本机 LangSmith 接收端", async () => {
  const paths: string[] = [];
  const server = createServer((req, res) => {
    if (req.method === "POST") paths.push(req.url!);
    req.resume();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(req.url?.includes("sessions") ? "[]" : '{"version":"0.18.0"}');
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr === "object");
  Object.assign(process.env, {
    LANGSMITH_ENDPOINT: "http://127.0.0.1:" + addr.port,
    LANGSMITH_API_KEY: "test-key",
    LANGSMITH_TRACING: "true",
    LLM_PROVIDER: "fake",
    EMBEDDING_PROVIDER: "fake",
    DATABASE_URL: "postgresql://127.0.0.1/postgres",
    REDIS_URL: "redis://127.0.0.1:1",
  });
  const { pipeline } = await import("../src/graph.ts");
  const { redis } = await import("../src/retrieval.ts");
  const { verifyTrace, flushTraces, traceStatus } = await import("../src/tracing.ts");
  redis.disconnect();
  try {
    await verifyTrace();
    assert.equal(traceStatus.status, "ready");
    await verifyTrace(true);
    assert.equal(traceStatus.status, "ok");
    paths.length = 0;
    const evaluate = pipeline(documents);
    const d = await evaluate(
      { ...samples[6], question: "HyDE" },
      { k: 3, mode: "keyword", stage: "generate" },
      "test",
    );
    assert(d.traceId);
    assert(d.answer?.includes("[D08]"));
    assert.equal(d.scores.mrr, 1);
    await flushTraces();
    assert(
      paths.some((path) => path.includes("runs")),
      JSON.stringify(paths),
    );
    assert.equal(traceStatus.status, "ok");
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
