import React, { useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  Focus,
  Target,
  ChartNoAxesCombined,
  Layers3,
  FlaskConical,
  GitCompareArrows,
  Info,
  Search,
} from "lucide-react";
import type { Experiment, Scores } from "../src/types";
import { go, modes, pct, time, stages } from "./api";

export const metrics = [
  {
    key: "recall",
    title: "召回率",
    label: "Recall",
    icon: Focus,
    color: "#5b55ec",
    desc: "前 K 个结果命中的相关片段数 ÷ 所有标注相关片段数。衡量找得全不全。",
  },
  {
    key: "precision",
    title: "精确率",
    label: "Precision",
    icon: Target,
    color: "#0ead94",
    desc: "前 K 个结果命中的相关片段数 ÷ K。衡量噪声比例，返回不足 K 条仍按 K 计算。",
  },
  {
    key: "mrr",
    title: "平均倒数排名",
    label: "MRR",
    icon: ChartNoAxesCombined,
    color: "#f19326",
    desc: "取首条相关证据排名的倒数，再对各题求平均。前 K 条未命中记 0。",
  },
  {
    key: "ndcg",
    title: "归一化折损增益",
    label: "nDCG",
    icon: Layers3,
    color: "#397fef",
    desc: "对每条相关结果累加 1/log₂(名次+1)，再除以理想排序得分。这里使用二元相关性。",
  },
] as const;
const format = (key: keyof Scores, n: number) =>
  key === "mrr" || key === "ndcg" ? n.toFixed(3) : pct(n);
const nameOf = (key: keyof Scores, label: string, k: number) => label + (key === "mrr" ? "" : "@" + k);
function curve(values: number[], w: number, h: number, min = 0, max = 1) {
  const points = values.map((v, i) => [
    values.length === 1 ? w / 2 : (i * w) / (values.length - 1),
    h - ((v - min) * h) / Math.max(0.001, max - min),
  ]);
  let path = "";
  points.forEach(([x, y], i) => {
    if (!i) {
      path = "M" + x + " " + y;
      return;
    }
    const [px, py] = points[i - 1],
      d = (x - px) * 0.4;
    path += " C" + (px + d) + " " + py + " " + (x - d) + " " + y + " " + x + " " + y;
  });
  return { path, points };
}
function Spark({ values, color, id }: { values: number[]; color: string; id: string }) {
  const { path } = curve(values, 100, 31, Math.min(...values) - 0.02, Math.max(...values) + 0.02);
  return (
    <svg className="spark" viewBox="0 -2 100 45" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".2" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={path + " L100 43 L0 43Z"} fill={"url(#" + id + ")"} />
      <path d={path} stroke={color} strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
export function Cards({ runs }: { runs: Experiment[] }) {
  const [r, prev] = runs;
  return (
    <div className="cards">
      {metrics.map(({ key, label, icon: Icon, color, desc }) => {
        const v = r.summary![key],
          delta = prev ? v - prev.summary![key] : 0;
        const shift =
          key === "mrr" || key === "ndcg"
            ? Math.abs(delta).toFixed(3)
            : (Math.abs(delta) * 100).toFixed(1) + " pp";
        return (
          <section className="panel metric" key={key}>
            <div className="metricName">
              <i style={{ color, background: color + "14" }}>
                <Icon size={18} />
              </i>
              {nameOf(key, label, r.config.k)}
              <button className="inlineInfo" title={desc} aria-label={desc} onClick={() => go("guide")}>
                <Info size={14} />
              </button>
            </div>
            <b>{format(key, v)}</b>
            <div className="comparison">
              {prev ? (
                <>
                  <span className={delta > 0 ? "up" : delta < 0 ? "down" : ""}>
                    {delta !== 0 &&
                      (delta > 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />)}
                    {delta === 0 ? "持平" : shift}
                  </span>
                  较上次
                </>
              ) : (
                "本次实验"
              )}
            </div>
            {runs.length > 1 && (
              <Spark
                color={color}
                id={key}
                values={runs
                  .slice(0, 8)
                  .reverse()
                  .map((x) => x.summary![key])}
              />
            )}
          </section>
        );
      })}
    </div>
  );
}
function Trend({ runs }: { runs: Experiment[] }) {
  const [limit, setLimit] = useState(8);
  const [hover, setHover] = useState<number | null>(null);
  const series = runs.slice(0, limit).reverse();
  const cols = [
    ["recall", "Recall@K", "#5b55ec"],
    ["mrr", "MRR", "#10b89c"],
  ] as const;
  const selected = hover === null ? null : series[hover];
  return (
    <section className="panel trend">
      <div className="panelTitle">
        <h2>评测趋势</h2>
        <label className="select small">
          <select value={limit} onChange={(e) => setLimit(+e.target.value)}>
            {[5, 8, 12, 20].map((n) => (
              <option key={n} value={n}>
                最近 {n} 次
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      <div className="legend">
        {cols.map(([key, label, color]) => (
          <span key={key}>
            <i style={{ background: color }} />
            {label}
          </span>
        ))}
      </div>
      <div className="plot" onMouseLeave={() => setHover(null)}>
        {[1, 0.75, 0.5, 0.25, 0].map((v) => (
          <div key={v} style={{ top: (1 - v) * 100 + "%" }} className="gridline">
            <span>{Math.round(v * 100)}%</span>
          </div>
        ))}
        <svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-label="各实验召回率和平均倒数排名">
          {cols.map(([key, , color]) => {
            const { path } = curve(
              series.map((r) => r.summary![key]),
              600,
              200,
            );
            return (
              <g key={key}>
                <defs>
                  <linearGradient id={"line" + key} x2="0" y2="1">
                    <stop stopColor={color} stopOpacity=".14" />
                    <stop offset="1" stopColor={color} stopOpacity="0" />
                  </linearGradient>
                </defs>
                {series.length > 1 && (
                  <path d={path + " L600 200 L0 200Z"} fill={"url(#line" + key + ")"} />
                )}
                <path
                  d={path}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.5"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          })}
        </svg>
        {series.map((r, i) => {
          const x = series.length === 1 ? 50 : (i / (series.length - 1)) * 100;
          return (
            <React.Fragment key={r.id}>
              {cols.map(([key, , color]) => (
                <i
                  key={key}
                  className="point"
                  style={{ borderColor: color, left: x + "%", bottom: r.summary![key] * 100 + "%" }}
                />
              ))}
              <button
                style={{ left: x + "%", width: 90 / series.length + "%" }}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                onMouseEnter={() => setHover(i)}
                onClick={() => go("run/" + r.id)}
              >
                <span>
                  {series.length > 10 ? "" : modes[r.config.mode].replace("检索", "") + " · "}
                  {r.config.k}
                </span>
              </button>
            </React.Fragment>
          );
        })}
        {selected && (
          <div
            className="tooltip"
            style={{
              left:
                Math.min(72, Math.max(0, ((hover ?? 0) * 100) / Math.max(1, series.length - 1) - 14)) +
                "%",
            }}
          >
            <strong>
              {selected.name} · K={selected.config.k}
            </strong>
            {cols.map(([key, label]) => (
              <div key={key}>
                {label}　{format(key, selected.summary![key])}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
function Distribution({ run }: { run: Experiment }) {
  const s = run.summary!;
  const rows = [
    ["首位命中", s.first, "#5c55e9"],
    ["其他位置命中", s.later, "#20c4ae"],
    ["未命中", s.miss, "#ffb34d"],
  ] as const;
  let start = 0;
  return (
    <section className="panel distribution">
      <div className="panelTitle">
        <h2>命中分布</h2>
        <span className="hint">共 {run.total} 题</span>
      </div>
      <div className="donutLayout">
        <div className="donut">
          <svg viewBox="0 0 120 120">
            {rows.map(([label, n, color]) => {
              const ratio = (n / run.total) * 100,
                offset = start;
              start += ratio;
              return (
                n > 0 && (
                  <circle
                    key={label}
                    cx="60"
                    cy="60"
                    r="50"
                    pathLength={100}
                    stroke={color}
                    strokeWidth="14"
                    fill="none"
                    strokeDasharray={Math.max(0.1, ratio - (ratio < 100 ? 0.65 : 0)) + " 100"}
                    strokeDashoffset={-offset}
                    transform="rotate(-90 60 60)"
                  />
                )
              );
            })}
          </svg>
          <div>
            <b>{pct(1 - s.miss / run.total)}</b>
            <span>命中率</span>
          </div>
        </div>
        <div className="distributionList">
          {rows.map(([l, n, color]) => (
            <div key={l}>
              <i style={{ background: color }} />
              {l}
              <b>{n}</b>
              <span>{Math.round((n / run.total) * 100)}%</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
export function RunTable({ runs, all = false }: { runs: Experiment[]; all?: boolean }) {
  const [term, setTerm] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const list = all
    ? runs.filter((r) =>
        (r.name + r.dataset + modes[r.config.mode]).toLowerCase().includes(term.trim().toLowerCase()),
      )
    : runs.slice(0, 5);
  return (
    <section className="panel tablePanel">
      <div className="panelTitle">
        {all ? (
          <>
            <label className="search">
              <Search size={16} />
              <input
                placeholder="搜索实验名称或检索方式"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
            </label>
            <button
              className="outline"
              disabled={selection.length !== 2}
              onClick={() => go("compare/" + selection.join("/"))}
            >
              <GitCompareArrows size={16} />
              对比实验 ({selection.length}/2)
            </button>
          </>
        ) : (
          <>
            <h2>最近实验</h2>
            <button className="link" onClick={() => go("runs")}>
              查看全部 <ArrowRight size={15} />
            </button>
          </>
        )}
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {all && <th />}
              <th>实验名称</th>
              <th>检索策略</th>
              <th>Top K</th>
              <th>Recall@K</th>
              <th>MRR</th>
              <th>状态</th>
              <th>创建时间</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id} onClick={() => go("run/" + r.id)}>
                {all && (
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={"选择" + r.name}
                      checked={selection.includes(r.id)}
                      disabled={
                        r.status !== "done" || (!selection.includes(r.id) && selection.length === 2)
                      }
                      onChange={() =>
                        setSelection(
                          selection.includes(r.id)
                            ? selection.filter((x) => x !== r.id)
                            : [...selection, r.id],
                        )
                      }
                    />
                  </td>
                )}
                <td>
                  <button className="rowName">
                    <FlaskConical size={16} />
                    {r.name}
                  </button>
                  {all && (
                    <small>
                      {r.dataset} · {stages[r.config.stage]} · {r.total} 题
                    </small>
                  )}
                </td>
                <td>
                  <span className={"tag " + r.config.mode}>{modes[r.config.mode]}</span>
                </td>
                <td>{r.config.k}</td>
                <td>{r.summary ? pct(r.summary.recall) : "—"}</td>
                <td>{r.summary ? r.summary.mrr.toFixed(3) : "—"}</td>
                <td>
                  <span className={"status " + r.status}>
                    <i />
                    {r.status === "done"
                      ? "已完成"
                      : r.status === "running"
                        ? r.completed + "/" + r.total
                        : "失败"}
                  </span>
                </td>
                <td className="subtle">{time(r.created_at)}</td>
                <td>
                  <ChevronRight size={16} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <div className="empty">暂无匹配的实验</div>}
    </section>
  );
}
export function Dashboard({ runs }: { runs: Experiment[] }) {
  const history = runs.filter((x) => x.status === "done");
  return (
    <>
      {history.length ? (
        <>
          <Cards runs={history} />
          <div className="charts">
            <Trend runs={history} />
            <Distribution run={history[0]} />
          </div>
        </>
      ) : (
        <section className="panel empty">新建一次评测，查看召回率、排序表现和逐题结果。</section>
      )}
      <RunTable runs={runs} />
    </>
  );
}
