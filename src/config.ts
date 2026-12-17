import { existsSync } from "node:fs";
import { z } from "zod";
if (existsSync(".env")) process.loadEnvFile(".env");

const env = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4317),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().default("redis://127.0.0.1:6379"),
    LLM_PROVIDER: z.enum(["openai", "fake"]).default("fake"),
    LLM_API_KEY: z.string().default(""),
    LLM_BASE_URL: z.url().default("https://api.deepseek.com/v1"),
    LLM_MODEL: z.string().default("deepseek-flash"),
    LLM_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.2),
    LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(20000),
    EMBEDDING_PROVIDER: z.enum(["fake", "siliconflow"]).default("siliconflow"),
    EMBEDDING_BASE_URL: z.url().default("https://api.siliconflow.cn/v1"),
    EMBEDDING_API_KEY: z.string().default(""),
    EMBEDDING_MODEL: z.string().default("BAAI/bge-m3"),
    EMBEDDING_DIMS: z.coerce.number().pipe(z.literal(1024)).default(1024),
    LANGSMITH_API_KEY: z.string().default(""),
    LANGSMITH_TRACING: z.string().default("false"),
    LANGSMITH_PROJECT: z.string().default("rag_evaluation_lab"),
    LANGSMITH_ENDPOINT: z.url().default("https://api.smith.langchain.com"),
    LANGSMITH_WORKSPACE_ID: z.string().optional(),
  })
  .parse(process.env);

export const config = {
  ...env,
  remote: env.EMBEDDING_PROVIDER === "siliconflow" && !!env.EMBEDDING_API_KEY.trim(),
  trace: env.LANGSMITH_TRACING === "true" && !!env.LANGSMITH_API_KEY,
  llm: env.LLM_PROVIDER === "openai" ? env.LLM_MODEL : "fake",
};
export const vectorModel = config.remote ? "siliconflow/" + env.EMBEDDING_MODEL : "fake/hash-v1";
// Only attach explicit tracers to graph invocations. Never trace credentials or the DB layer.
process.env.LANGSMITH_TRACING = "false";
process.env.LANGCHAIN_TRACING_V2 = "false";

export function safeError(e: unknown) {
  let msg = e instanceof Error ? e.message : "请求失败";
  for (const s of [
    env.LLM_API_KEY,
    env.EMBEDDING_API_KEY,
    env.LANGSMITH_API_KEY,
    env.DATABASE_URL,
    env.REDIS_URL,
  ]) {
    if (s) msg = msg.replaceAll(s, "***");
  }
  return msg.replace(/(?:sk-|lsv2_)[\w-]+/g, "***").slice(0, 280);
}
