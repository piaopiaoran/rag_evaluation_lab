import { randomUUID } from "node:crypto";
import { corpus, db } from "./db.ts";
import { config, vectorModel, safeError } from "./config.ts";
import { hash } from "./ranking.ts";
import { pipeline } from "./graph.ts";
import { indexDocs } from "./retrieval.ts";
import { flushTraces, traceStatus } from "./tracing.ts";
import { summarize } from "./scoring.ts";
import type { Params, Sample, Detail } from "./types.ts";

export async function startExperiment(name: string, items: Sample[], params: Params) {
  if (!items.length) throw new Error("请先选择样本");
  const docs = await corpus();
  const id = randomUUID();
  const options = {
    ...params,
    embedding: params.mode === "keyword" ? "—" : vectorModel,
    llm: params.stage === "retrieve" ? "—" : config.llm,
    trace: config.trace && traceStatus.status !== "error",
    caseIds: items.map((s) => s.id),
    corpusHash: hash(JSON.stringify(docs)),
    corpusSize: docs.length,
  };
  await db.query(
    `INSERT INTO rag_evaluation_lab_runs(id,name,dataset,config,status,total)
    VALUES($1,$2,$3,$4,'running',$5)`,
    [id, name, items[0].dataset, options, items.length],
  );
  async function execute() {
    try {
      if (params.mode !== "keyword") await indexDocs(docs);
      const evaluate = pipeline(docs);
      const results: Detail[] = [];
      const pending = [...items];
      let failure: unknown;
      async function worker() {
        while (pending.length && !failure) {
          const sample = pending.shift()!;
          try {
            const d = await evaluate(sample, params, id);
            await db.query(
              "INSERT INTO rag_evaluation_lab_results(run_id,case_id,detail) VALUES($1,$2,$3)",
              [id, sample.id, d],
            );
            results.push(d);
          } catch (e) {
            failure = e;
          }
        }
      }
      await Promise.all([worker(), worker()]);
      if (failure) throw failure;
      await db.query(
        "UPDATE rag_evaluation_lab_runs SET status='done',summary=$2,finished_at=now() WHERE id=$1",
        [id, summarize(results)],
      );
    } catch (e) {
      await db.query(
        "UPDATE rag_evaluation_lab_runs SET status='failed',error=$2,finished_at=now() WHERE id=$1",
        [id, safeError(e)],
      );
    } finally {
      await flushTraces();
    }
  }
  return { id, finished: execute() };
}
