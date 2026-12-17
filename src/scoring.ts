import type { Detail, Scores, Summary } from "./types.ts";

// Binary relevance. Repeated documents never receive credit twice.
export function score(ids: string[], expected: string[], k: number): Scores {
  const gold = new Set(expected);
  if (!gold.size || !Number.isInteger(k) || k < 1) throw new Error("需要有效的标注和 K 值");
  const returned = ids.slice(0, k);
  const seen = new Set<string>();
  let found = 0,
    mrr = 0,
    dcg = 0,
    ideal = 0;
  for (let i = 0; i < k; i++) {
    const weight = 1 / Math.log2(i + 2);
    if (i < gold.size) ideal += weight;
    const id = returned[i];
    if (gold.has(id) && !seen.has(id)) {
      found++;
      seen.add(id);
      dcg += weight;
      if (!mrr) mrr = 1 / (i + 1);
    }
  }
  return { recall: found / gold.size, precision: found / k, mrr, ndcg: dcg / ideal };
}
export function summarize(rows: Detail[]): Summary {
  if (!rows.length) throw new Error("样本为空");
  const mean = (fn: (d: Detail) => number) => rows.reduce((n, d) => n + fn(d), 0) / rows.length;
  const times = rows.map((r) => r.totalMs).sort((a, b) => a - b);
  const first = rows.filter((r) => r.scores.mrr === 1).length;
  const miss = rows.filter((r) => !r.scores.mrr).length;
  return {
    recall: mean((r) => r.scores.recall),
    precision: mean((r) => r.scores.precision),
    mrr: mean((r) => r.scores.mrr),
    ndcg: mean((r) => r.scores.ndcg),
    first,
    later: rows.length - first - miss,
    miss,
    avgMs: mean((r) => r.totalMs),
    p95Ms: times[Math.ceil(times.length * 0.95) - 1],
    ...(rows.every((r) => r.verdict)
      ? {
          correctness: mean((r) => r.verdict!.correctness),
          faithfulness: mean((r) => r.verdict!.faithfulness),
        }
      : {}),
  };
}
