import { awaitAllCallbacks } from "@langchain/core/callbacks/promises";
import { Client } from "langsmith";
import { LangChainTracer } from "@langchain/core/tracers/tracer_langchain";
import { config } from "./config.ts";

const endpoint = config.LANGSMITH_ENDPOINT.replace(/\/$/, "");
export const traceStatus = {
  enabled: config.trace,
  project: config.LANGSMITH_PROJECT,
  status: config.trace ? "pending" : "off",
  message: config.trace ? "等待验证" : "未启用",
};
function setStatus(status: string, message: string) {
  traceStatus.status = status;
  traceStatus.message = message;
}
const client = config.trace
  ? new Client({
      apiUrl: endpoint,
      apiKey: config.LANGSMITH_API_KEY,
      workspaceId: config.LANGSMITH_WORKSPACE_ID,
      timeout_ms: 8000,
      callerOptions: { maxRetries: 0 },
      fetchImplementation: async (input, init) => {
        const isWrite = String(init?.method).toUpperCase() === "POST";
        try {
          const r = await fetch(input, init);
          if (isWrite) {
            if (r.ok) setStatus("ok", "Trace 已写入");
            else setStatus("error", "Trace 写入失败 HTTP " + r.status);
          }
          return r;
        } catch (e) {
          if (isWrite) setStatus("error", "Trace 上传网络异常");
          throw e;
        }
      },
    })
  : null;
// Read checks are cheap at startup. An explicit connectivity check also
// probes ingestion, which can be granted independently of project listing.
export async function verifyTrace(probeWrite = false) {
  if (!client) return;
  if (probeWrite) {
    const probe = new Client({
      apiUrl: endpoint,
      apiKey: config.LANGSMITH_API_KEY,
      workspaceId: config.LANGSMITH_WORKSPACE_ID,
      timeout_ms: 9000,
      autoBatchTracing: false,
      callerOptions: { maxRetries: 0 },
    });
    try {
      await probe.createRun({
        name: "rag_evaluation_lab.connectivity",
        project_name: config.LANGSMITH_PROJECT,
        run_type: "chain",
        inputs: { check: "trace" },
        outputs: { ok: true },
        start_time: Date.now(),
        end_time: Date.now(),
      });
      setStatus("ok", "Trace 已写入");
    } catch (e) {
      const status = e instanceof Error ? e.message.match(/status \[(\d+)\]/i)?.[1] : null;
      setStatus(
        "error",
        status ? "Trace 写入失败 HTTP " + status : "无法写入 LangSmith，请检查网络与鉴权",
      );
    }
    return;
  }
  try {
    const headers: Record<string, string> = { "x-api-key": config.LANGSMITH_API_KEY };
    if (config.LANGSMITH_WORKSPACE_ID) headers["x-tenant-id"] = config.LANGSMITH_WORKSPACE_ID;
    const r = await fetch(endpoint + "/sessions?limit=1", {
      headers,
      signal: AbortSignal.timeout(9000),
    });
    if (r.ok) {
      if (traceStatus.status !== "ok") setStatus("ready", "鉴权通过，等待写入");
    } else setStatus("error", "鉴权失败 HTTP " + r.status);
  } catch {
    setStatus("error", "LangSmith 连接超时或网络异常");
  }
}
export function traceOptions(id: string) {
  if (!client || traceStatus.status === "error") return {};
  return {
    runId: id,
    callbacks: [new LangChainTracer({ projectName: config.LANGSMITH_PROJECT, client })],
  };
}
export async function flushTraces() {
  try {
    await awaitAllCallbacks();
    await client?.awaitPendingTraceBatches();
  } catch {
    setStatus("error", "批量上传失败");
  }
}
export async function traceUrl(id: string) {
  if (!client) throw new Error("未启用 LangSmith");
  return client.getRunUrl({ runId: id });
}
