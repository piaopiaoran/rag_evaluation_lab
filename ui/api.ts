import type { Doc, Experiment, Sample, Detail, Mode, Stage } from "../src/types";
export type State = {
  docs: Doc[];
  items: Sample[];
  experiments: Experiment[];
  indexed: string[];
  services: {
    llm: string;
    embedding: string;
    canJudge: boolean;
    redis: boolean;
    smith: { project: string; enabled: boolean; status: string; message: string };
  };
};
export type Report = { run: Experiment; details: Detail[] };
export const modes: Record<Mode, string> = {
  hybrid: "混合检索",
  vector: "向量检索",
  keyword: "关键词检索",
};
export const stages: Record<Stage, string> = {
  retrieve: "仅检索",
  generate: "检索 + 生成",
  judge: "生成 + 裁判",
};
export async function api<T = unknown>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(
    "/api/" + url,
    body === undefined
      ? {}
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  if (!r.headers.get("content-type")?.includes("application/json"))
    throw new Error("服务响应异常，请确认后端正在运行");
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "请求失败");
  return data;
}
export const pct = (value: number) => (value * 100).toFixed(1) + "%";
export const time = (date: string) =>
  new Date(date).toLocaleString("sv-SE", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
export const error = (e: unknown) => (e instanceof Error ? e.message : "操作失败");
export const go = (route: string) => {
  location.hash = route;
  window.scrollTo(0, 0);
};
export function download(data: unknown, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  a.download = name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
