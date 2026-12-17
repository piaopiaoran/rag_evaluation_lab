import { test } from "node:test";
import assert from "node:assert/strict";
import { score, summarize } from "../src/scoring.ts";
import { bm25, fuse, hashedVector } from "../src/ranking.ts";
import { documents, samples } from "../data/interview.ts";
import type { Detail } from "../src/types.ts";
test("多证据题与排序折损", () => {
  const r = score(["X", "B", "A"], ["A", "B"], 3);
  assert.equal(r.recall, 1);
  assert.equal(r.precision, 2 / 3);
  assert.equal(r.mrr, 0.5);
  assert.equal(r.ndcg.toFixed(3), "0.693");
});
test("去重、截断与零命中", () => {
  const r = score(["A", "A", "B"], ["A", "B", "B"], 2);
  assert.equal(r.recall, 0.5);
  assert.equal(r.precision, 0.5);
  assert.deepEqual(score([], ["A"], 3), { mrr: 0, ndcg: 0, recall: 0, precision: 0 });
  assert.throws(() => score([], [], 1));
  assert.throws(() => score([], ["A"], 0));
});
test("分母按 K 计算，支持不足 K 条", () => {
  assert.equal(score(["A"], ["A"], 3).precision, 1 / 3);
  assert.equal(score(["A", "B"], ["A"], 3).ndcg, 1);
});
test("等权宏平均、命中分布和 P95", () => {
  const rows = [["D01"], ["D02", "D01"], []].map((ids, i) => ({
    sample: samples[0],
    hits: [],
    cached: false,
    retrieveMs: 0,
    totalMs: i + 1,
    scores: score(ids, ["D01"], 2),
  })) satisfies Detail[];
  const s = summarize(rows);
  assert.equal(s.mrr, 0.5);
  assert.equal(s.recall, 2 / 3);
  assert.equal(s.p95Ms, 3);
  assert.deepEqual([s.first, s.later, s.miss], [1, 1, 1]);
  assert.equal(s.faithfulness, undefined);
});
test("BM25 不添加无匹配噪声，RRF 依据名次而非原始分数", () => {
  assert.equal(bm25(documents, "HNSW")[0].id, "D17");
  assert.equal(bm25(documents, "xyz999").length, 0);
  const [a, b] = documents.map((d) => ({ ...d, score: 100 }));
  const ranking = fuse([a, b], [{ ...b, score: 0.01 }]);
  assert.equal(ranking[0].id, b.id);
  assert.equal(ranking[0].score, 1 / 62 + 1 / 61);
});
test("模拟向量确定、非零、1024 维", () => {
  const v = hashedVector("查询改写");
  assert.equal(v.length, 1024);
  assert.deepEqual(v, hashedVector("查询改写"));
  assert(hashedVector("？").some(Boolean));
});
test("内置数据 ID 唯一并且所有证据可追溯", () => {
  const ids = new Set(documents.map((d) => d.id));
  assert.equal(ids.size, documents.length);
  assert.equal(new Set(samples.map((s) => s.id)).size, samples.length);
  assert(samples.every((s) => s.relevant.length && s.relevant.every((id) => ids.has(id))));
});
