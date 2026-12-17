import { db, init, corpus } from "../src/db.ts";
import { indexDocs, redis } from "../src/retrieval.ts";
import { verifyTrace, traceStatus, flushTraces } from "../src/tracing.ts";
import { pipeline } from "../src/graph.ts";
import { config, safeError } from "../src/config.ts";
import { samples } from "../data/interview.ts";
import assert from "node:assert/strict";
try {
  await init();
  await verifyTrace();
  const docs = await corpus();
  await indexDocs(docs);
  const stage = config.LLM_PROVIDER === "fake" ? "generate" : "judge";
  const result = await pipeline(docs)(samples[2], { mode: "hybrid", k: 3, stage }, "smoke");
  await flushTraces();
  assert(result.answer && result.hits.length === 3);
  if (stage === "judge") assert(result.verdict);
  console.log({
    ids: result.hits.map((d) => d.id),
    scores: result.scores,
    answer: result.answer,
    verdict: result.verdict,
    traceStatus,
  });
} catch (e) {
  console.error(safeError(e));
  process.exitCode = 1;
} finally {
  redis.disconnect();
  await db.end();
}
