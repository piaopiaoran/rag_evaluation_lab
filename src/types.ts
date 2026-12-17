export type Doc = { id: string; title: string; body: string };
export type Sample = {
  id: string;
  dataset: string;
  question: string;
  reference: string;
  relevant: string[];
};
export type Mode = "keyword" | "vector" | "hybrid";
export type Stage = "retrieve" | "generate" | "judge";
export type Params = { mode: Mode; k: number; stage: Stage };
export type Hit = Doc & { score: number; vectorRank?: number; keywordRank?: number };
export type Scores = { recall: number; precision: number; mrr: number; ndcg: number };
export type Verdict = { correctness: number; faithfulness: number; reason: string };
export type Detail = {
  sample: Sample;
  hits: Hit[];
  scores: Scores;
  answer?: string;
  verdict?: Verdict;
  traceId?: string;
  retrieveMs: number;
  totalMs: number;
  cached: boolean;
};
export type Summary = Scores & {
  first: number;
  later: number;
  miss: number;
  correctness?: number;
  faithfulness?: number;
  avgMs: number;
  p95Ms: number;
};
export type Experiment = {
  id: string;
  name: string;
  dataset: string;
  status: "running" | "done" | "failed";
  config: Params & {
    llm: string;
    embedding: string;
    corpusSize: number;
    caseIds: string[];
    corpusHash: string;
    trace: boolean;
  };
  total: number;
  completed: number;
  summary: Summary | null;
  error?: string;
  created_at: string;
  finished_at?: string;
};
