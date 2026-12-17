import type { Doc, Hit } from "./types.ts";
import { createHash } from "node:crypto";

export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function tokens(text: string) {
  const terms: string[] = [];
  for (const word of text.toLowerCase().match(/[\p{Script=Han}]+|[a-z0-9_]+/gu) ?? []) {
    if (!/\p{Script=Han}/u.test(word) || word.length === 1) terms.push(word);
    else for (let i = 1; i < word.length; i++) terms.push(word.slice(i - 1, i + 1));
  }
  return terms;
}
export function hashedVector(text: string) {
  const v = new Array<number>(1024).fill(0);
  for (const t of tokens(text)) {
    const x = parseInt(hash(t).slice(0, 8), 16);
    v[x % 1024] += x & 1024 ? 1 : -1;
  }
  if (!v.some(Boolean)) v[0] = 1;
  return v;
}
const byScore = (a: Hit, b: Hit) => b.score - a.score || a.id.localeCompare(b.id);
export function bm25(docs: Doc[], question: string): Hit[] {
  const words = [...new Set(tokens(question))];
  const texts = docs.map((d) => tokens(d.title + " " + d.body));
  const avg = texts.reduce((s, t) => s + t.length, 0) / texts.length || 1;
  const dfs = words.map((w) => texts.filter((t) => t.includes(w)).length);
  return docs
    .map((doc, i) => {
      const t = texts[i];
      const score = words.reduce((s, w, j) => {
        const tf = t.filter((x) => x === w).length;
        const idf = Math.log(1 + (docs.length - dfs[j] + 0.5) / (dfs[j] + 0.5));
        return s + (idf * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * t.length) / avg));
      }, 0);
      return { ...doc, score };
    })
    .filter((x) => x.score > 0)
    .sort(byScore)
    .map((x, i) => ({ ...x, keywordRank: i + 1 }));
}
export function fuse(vector: Hit[], keyword: Hit[]): Hit[] {
  const result = new Map<string, Hit>();
  for (const ranking of [vector, keyword])
    ranking.forEach((d, i) => {
      const prev = result.get(d.id);
      result.set(d.id, { ...prev, ...d, score: (prev?.score ?? 0) + 1 / (60 + i + 1) });
    });
  return [...result.values()].sort(byScore);
}
