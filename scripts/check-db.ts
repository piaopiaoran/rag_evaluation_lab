import assert from "node:assert/strict";
import { db } from "../src/db.ts";
import { vectorModel } from "../src/config.ts";
const prefix = "rag_evaluation_lab_";
try {
  const { rows } = await db.query(
    `WITH target AS (
    SELECT oid,relname FROM pg_class WHERE relnamespace='public'::regnamespace
      AND starts_with(relname,$1) AND relkind='r'
  )
  SELECT 'table' kind,relname AS name FROM target
  UNION ALL SELECT 'index',indexrelid::regclass::text FROM pg_index JOIN target ON indrelid=target.oid
  UNION ALL SELECT 'rule',rulename FROM pg_rewrite JOIN target ON ev_class=target.oid
  UNION ALL SELECT 'policy',polname FROM pg_policy JOIN target ON polrelid=target.oid
  UNION ALL SELECT 'sequence',s.relname FROM pg_depend d JOIN target ON d.refobjid=target.oid
    JOIN pg_class s ON s.oid=d.objid AND s.relkind='S' WHERE d.classid='pg_class'::regclass
  ORDER BY kind,name`,
    [prefix],
  );
  console.table(rows);
  assert.equal(rows.filter((x) => x.kind === "table").length, 5);
  assert(rows.every((x) => x.name.startsWith(prefix)));
  const result = await db.query(
    `SELECT model,vector_dims(embedding) AS dims,count(*) FROM rag_evaluation_lab_vectors GROUP BY 1,2`,
  );
  console.table(result.rows);
  assert(result.rows.every((x) => x.dims === 1024));
  const missing = await db.query(`SELECT id FROM rag_evaluation_lab_cases c
    WHERE EXISTS (SELECT FROM unnest(c.relevant) AS ref WHERE NOT EXISTS
    (SELECT FROM rag_evaluation_lab_documents WHERE id=ref))`);
  assert.equal(missing.rowCount, 0, "标注中存在无效文档");
  const { rows: stats } = await db.query(
    `SELECT count(*) AS documents, count(v.doc_id) AS indexed
    FROM rag_evaluation_lab_documents d LEFT JOIN rag_evaluation_lab_vectors v ON d.id=v.doc_id AND v.model=$1`,
    [vectorModel],
  );
  console.log(stats[0]);
} finally {
  await db.end();
}
