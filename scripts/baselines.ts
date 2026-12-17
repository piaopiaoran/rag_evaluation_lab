import { db, init, cases, runs } from "../src/db.ts";
import { redis, warmup } from "../src/retrieval.ts";
import { startExperiment } from "../src/runner.ts";
import { safeError, vectorModel } from "../src/config.ts";
import type { Mode } from "../src/types.ts";
const plan: [string, Mode, number][] = [
  ["词法检索基线", "keyword", 1],
  ["扩大关键词召回", "keyword", 5],
  ["向量检索基线", "vector", 1],
  ["混合检索对照", "hybrid", 2],
  ["向量召回扩展", "vector", 5],
  ["关键词对照组", "keyword", 3],
  ["语义检索对照", "vector", 3],
  ["混合检索优化", "hybrid", 3],
];
try {
  await init();
  const items = (await cases()).filter((s) => /^Q\d{2}$/.test(s.id));
  await warmup(items.map((s) => s.question));
  for (const [name, mode, k] of plan) {
    if (
      (await runs()).some(
        (r) =>
          r.name === name &&
          r.status === "done" &&
          r.config.embedding === (mode === "keyword" ? "—" : vectorModel),
      )
    )
      continue;
    const job = await startExperiment(name, items, { mode, k, stage: "retrieve" });
    await job.finished;
    const result = (await runs(job.id))[0];
    if (result.error) throw new Error(result.error);
    console.log(name, result.summary);
  }
} catch (e) {
  console.error(safeError(e));
  process.exitCode = 1;
} finally {
  redis.disconnect();
  await db.end();
}
