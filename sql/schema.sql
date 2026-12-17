-- Use the existing vector extension in the shared database. No global DDL.
CREATE TABLE IF NOT EXISTS public.rag_evaluation_lab_documents (
  id text PRIMARY KEY,
  title text NOT NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.rag_evaluation_lab_vectors (
  doc_id text NOT NULL REFERENCES public.rag_evaluation_lab_documents(id),
  model text NOT NULL,
  embedding vector(1024) NOT NULL,
  PRIMARY KEY (model, doc_id)
);
CREATE TABLE IF NOT EXISTS public.rag_evaluation_lab_cases (
  id text PRIMARY KEY,
  dataset text NOT NULL,
  question text NOT NULL,
  reference text NOT NULL,
  relevant text[] NOT NULL CHECK (cardinality(relevant)>0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(dataset, question)
);
CREATE TABLE IF NOT EXISTS public.rag_evaluation_lab_runs (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  dataset text NOT NULL,
  config jsonb NOT NULL,
  status text NOT NULL CHECK(status IN ('running','done','failed')),
  total int NOT NULL,
  summary jsonb,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS rag_evaluation_lab_runs_by_date
  ON public.rag_evaluation_lab_runs (created_at DESC);
CREATE TABLE IF NOT EXISTS public.rag_evaluation_lab_results (
  run_id uuid NOT NULL REFERENCES public.rag_evaluation_lab_runs(id),
  case_id text NOT NULL,
  detail jsonb NOT NULL,
  PRIMARY KEY(run_id, case_id)
);
