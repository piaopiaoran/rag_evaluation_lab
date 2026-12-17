import { init, db, corpus } from "../src/db.ts";
import { indexDocs, redis } from "../src/retrieval.ts";
import { safeError, vectorModel } from "../src/config.ts";
try {
  await init();
  const docs = await corpus();
  await indexDocs(docs);
  console.log(vectorModel, docs.length, "documents indexed");
} catch (e) {
  console.error(safeError(e));
  process.exitCode = 1;
} finally {
  redis.disconnect();
  await db.end();
}
