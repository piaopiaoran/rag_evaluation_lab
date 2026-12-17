import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronDown, Download, RotateCcw, CheckCircle2 } from "lucide-react";
import type { Detail, Experiment, Hit } from "../src/types";
import { metrics, Cards } from "./dashboard";
import { api, download, error, modes, pct, stages, type Report } from "./api";

export function Evidence({ d }: { d: Detail }) {
  const [failure, setFailure] = useState("");
  const { sample, hits } = d;
  return (
    <div className="evidence">
      {sample.reference && (
        <div className="reference">
          <h4>参考答案 · {sample.relevant.join(" / ")}</h4>
          {sample.reference}
        </div>
      )}
      {d.answer && (
        <div className="answer">
          <h4>生成回答</h4>
          {d.answer}
        </div>
      )}
      {d.verdict && (
        <div className="answer">
          <h4>
            裁判评分　正确性 {d.verdict.correctness}　忠实度 {d.verdict.faithfulness}
          </h4>
          {d.verdict.reason}
        </div>
      )}
      <h4>检索证据 · {hits.length} 条</h4>
      {hits.map((hit: Hit, i) => (
        <div key={hit.id} className="hit">
          <div>
            <strong>
              #{i + 1}　{hit.title}
            </strong>{" "}
            <span>{hit.id}</span>
            {sample.relevant.includes(hit.id) && (
              <span className="up">
                <CheckCircle2 size={13} /> 相关
              </span>
            )}
            <small>
              得分 {hit.score.toFixed(4)} {hit.vectorRank && " · 向量 #" + hit.vectorRank}{" "}
              {hit.keywordRank && " · 关键词 #" + hit.keywordRank}
            </small>
          </div>
          {hit.body}
        </div>
      ))}
      {!hits.length && <p>未检索到匹配片段。</p>}
      <div className="row subtle">
        检索 {d.retrieveMs} ms · 总耗时 {d.totalMs} ms {d.cached && " · 命中向量缓存"}
        {d.traceId && (
          <button
            className="link"
            onClick={async () => {
              try {
                const { url } = await api<{ url: string }>("tracing/" + d.traceId);
                window.open(url, "_blank", "noopener");
              } catch {
                setFailure("尚未找到 Trace，请检查 LangSmith 连接。");
              }
            }}
          >
            查看 Trace <ArrowUpRight size={14} />
          </button>
        )}
      </div>
      {failure && <p className="error">{failure}</p>}
    </div>
  );
}
export function Details({ ids, retry }: { ids: string[]; retry: (r: Experiment) => void }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [failure, setFailure] = useState("");
  const [filter, setFilter] = useState("全部");
  useEffect(() => {
    let stop = false,
      timer: number;
    async function refresh() {
      try {
        const values = await Promise.all(ids.map((id) => api<Report>("runs/" + id)));
        if (stop) return;
        setReports(values);
        if (values.some((v) => v.run.status === "running")) timer = window.setTimeout(refresh, 1000);
      } catch (e) {
        if (!stop) setFailure(error(e));
      }
    }
    void refresh();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [ids.join(",")]);
  const [a, b] = reports;
  if (failure) return <p className="error">{failure}</p>;
  if (!a) return <p>正在加载实验…</p>;
  if (b && (!a.run.summary || !b.run.summary))
    return <p className="error">仅支持对比两组已完成的实验。</p>;
  const { run: r, details } = a;
  const right = new Map(b?.details.map((d) => [d.sample.id, d]) ?? []);
  const rows = details.filter(
    (d) =>
      filter === "全部" ||
      (filter === "未命中"
        ? d.scores.mrr === 0
        : filter === "召回不全"
          ? d.scores.recall < 1
          : right.get(d.sample.id)?.scores.recall !== d.scores.recall),
  );
  return (
    <>
      <div className="pageHeading">
        <div>
          <h1>{b ? "实验对比" : r.name}</h1>
          <p>
            {r.dataset} · {r.total} 题 · {r.config.corpusSize} 个知识片段
          </p>
        </div>
        <div className="actions">
          <button className="outline" onClick={() => download(b ? reports : a, b ? "实验对比" : r.name)}>
            <Download size={16} />
            导出 JSON
          </button>
          {!b && r.status !== "running" && (
            <button className="primary" onClick={() => retry(r)}>
              <RotateCcw size={16} />
              重新评测
            </button>
          )}
        </div>
      </div>
      <div className="compareGrid">
        {reports.map(({ run: x }, idx) => (
          <section key={x.id} className="panel config">
            <h3>
              {b && (idx ? "B · " : "A · ")}
              {x.name} <span className={"tag " + x.config.mode}>{modes[x.config.mode]}</span>{" "}
              <span className="tag">Top {x.config.k}</span>
            </h3>
            <p>
              {stages[x.config.stage]} · {x.config.embedding}{" "}
              {x.config.stage !== "retrieve" && " · " + x.config.llm}{" "}
              {x.summary && " · P95 " + x.summary.p95Ms + " ms"}
            </p>
            {x.summary?.correctness !== undefined && (
              <p>
                裁判均分　正确性 {pct(x.summary.correctness)}　忠实度 {pct(x.summary.faithfulness!)}
              </p>
            )}
            {x.status === "running" && (
              <>
                <p>
                  评测中　{x.completed} / {x.total}
                </p>
                <progress max={x.total} value={x.completed} />
              </>
            )}
            {x.error && <p className="error">评测中断 · {x.error}</p>}
          </section>
        ))}
      </div>
      {b &&
        (a.run.config.corpusHash !== b.run.config.corpusHash ||
          a.run.config.caseIds.join() !== b.run.config.caseIds.join()) && (
          <p className="notice">两组实验的题集或知识库不同。整体均分请谨慎对比，下方仅对齐 A 组题目。</p>
        )}
      {!b && r.summary && <Cards runs={[r]} />}
      {b && (
        <section className="panel scroll">
          <table>
            <thead>
              <tr>
                <th>检索指标</th>
                <th>A</th>
                <th>B</th>
                <th>变化 B − A</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map(({ key, label }) => {
                const x = r.summary![key],
                  y = b.run.summary![key];
                return (
                  <tr key={key}>
                    <td>{label}</td>
                    <td>{x.toFixed(3)}</td>
                    <td>{y.toFixed(3)}</td>
                    <td className={x < y ? "up" : x > y ? "down" : ""}>{(y - x).toFixed(3)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      <section className="panel cases">
        <div className="panelTitle">
          <h2>
            逐题分析 <small>{rows.length}</small>
          </h2>
          <label className="select small">
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              {["全部", "召回不全", "未命中", ...(b ? ["召回变化"] : [])].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
        {rows.map((d) => {
          const other = right.get(d.sample.id);
          return (
            <details key={d.sample.id}>
              <summary>
                <span className="code">{d.sample.id}</span>
                <b>{d.sample.question}</b>
                <span className={d.scores.recall === 1 ? "up" : d.scores.recall ? "" : "down"}>
                  Recall {pct(d.scores.recall)} {b && "→ " + (other ? pct(other.scores.recall) : "—")}
                </span>
                <span>
                  RR {d.scores.mrr.toFixed(2)} {other && "→ " + other.scores.mrr.toFixed(2)}
                </span>
                <ChevronDown size={15} />
              </summary>
              <div className="compareGrid">
                {[d, other].map(
                  (detail, i) =>
                    detail && (
                      <div key={i}>
                        {b && (
                          <h4>
                            {i ? "B" : "A"} · {reports[i].run.name}
                          </h4>
                        )}
                        <p>
                          Precision {pct(detail.scores.precision)} · nDCG {detail.scores.ndcg.toFixed(3)}
                        </p>
                        <Evidence d={detail} />
                      </div>
                    ),
                )}
              </div>
            </details>
          );
        })}
        {!rows.length && (
          <div className="empty">
            {r.status === "running" ? "正在检索，请稍候…" : "没有符合筛选条件的结果"}
          </div>
        )}
      </section>
    </>
  );
}
