import { useState, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  FlaskConical,
  BookOpen,
  Database,
  Settings2,
  ChevronRight,
  ChevronDown,
  Plus,
  PanelLeft,
  SquareTerminal,
  BookOpenText,
  ArrowUpRight,
  CircleHelp,
  Server,
  RefreshCw,
} from "lucide-react";
import type { Experiment } from "../src/types";
import { api, error, go, type State } from "./api";
import { Dashboard, metrics, RunTable } from "./dashboard";
import { Details } from "./details";
import { Debug, Modal, Library } from "./forms";
import "./style.css";

const navigation = [
  ["home", "评测概览", LayoutDashboard],
  ["runs", "实验记录", FlaskConical],
  ["debug", "单题调试", SquareTerminal],
  ["cases", "评测数据集", Database],
  ["docs", "知识库", BookOpenText],
  ["guide", "指标手册", BookOpen],
  ["services", "服务连接", Settings2],
] as const;
function Guide() {
  return (
    <div className="guide">
      {metrics.map(({ label, title, icon: Icon, color, desc }) => (
        <section className="panel config" key={label}>
          <h3>
            <Icon color={color} size={19} />
            {label} · {title}
          </h3>
          <p>{desc}</p>
        </section>
      ))}
      <section className="panel config wide">
        <h3>手算例题</h3>
        <p>
          有两条正确证据 A、B。Top 3 返回 X、B、A。此时 Recall = 2/2 = 100%，Precision = 2/3 ≈
          66.7%，首个相关片段排第 2，RR = 1/2。nDCG = (1/log₂3 + 1/log₂4) / (1 + 1/log₂3) ≈ 0.693。
        </p>
        <p>
          每题单独计分，再对所有题等权平均。命中率只看有没有找到任意一条正确证据。pp 表示百分点，例如 70%
          到 75% 增加 5 pp。
        </p>
      </section>
      <section className="panel config">
        <h3>检索实验怎么比</h3>
        <p>
          固定题集、知识库和 K 值，先对比 BM25、向量和混合检索。再固定策略改变
          K，看召回提升是否值得引入更多噪声。不同策略的原始检索分数不可直接比较。
        </p>
      </section>
      <section className="panel config">
        <h3>如何判断生成质量</h3>
        <p>
          正确性对照参考答案，忠实度对照实际证据。裁判按 0、0.5、1
          三档打分。证据本身过时时，两项分数可能相反。自评存在偏差，建议抽样人工复核。
        </p>
      </section>
    </div>
  );
}
function Services({ data, reload }: { data: State; reload: () => Promise<void> }) {
  const { redis, smith, embedding, llm } = data.services;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  return (
    <section className="panel services">
      {[
        [
          "PostgreSQL + pgvector",
          "postgres · " + data.indexed.length + " / " + data.docs.length + " 个片段已索引",
          "已连接",
        ],
        ["Redis", "查询向量缓存 · 有效期 24 小时", redis ? "已连接" : "缓存停用"],
        ["Embedding", embedding, "当前配置"],
        ["LLM", llm, "当前配置"],
        ["LangSmith", smith.project, smith.message],
      ].map(([name, desc, status]) => (
        <div key={name}>
          <strong>{name}</strong>
          <span>{desc}</span>
          <b
            className={
              status.includes("失败") || status.includes("超时") || status.includes("停用") ? "down" : ""
            }
          >
            {status}
          </b>
        </div>
      ))}
      <article>
        <p>
          LangSmith
          开启时会发送问题、证据、参考答案、模型输出与打分。连接异常时评测继续保存在本机。修改项目 .env
          后请重启服务。
        </p>
        {smith.status === "error" && <p>如返回 403，请检查密钥权限、所属区域与工作区 ID。</p>}
        <button
          className="outline"
          disabled={busy || !smith.enabled}
          onClick={async () => {
            setBusy(true);
            try {
              await api("tracing/verify", {});
              await reload();
              setMsg("已刷新");
            } catch (e) {
              setMsg(error(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <RefreshCw size={15} className={busy ? "spin" : ""} />
          测试 Trace 写入
        </button>{" "}
        {msg}
      </article>
    </section>
  );
}
function App() {
  const [data, setData] = useState<State>(),
    [failure, setFailure] = useState("");
  const [path, setPath] = useState(location.hash.slice(1) || "home");
  const [dataset, select] = useState("");
  const [dialog, setDialog] = useState(""),
    [initial, setInitial] = useState<Experiment>();
  const [toggle, setToggle] = useState(false);
  const [page, ...ids] = path.split("/");
  const info = navigation.find((item) => item[0] === page);
  const title = info?.[1] ?? (page === "compare" ? "实验对比" : "实验详情");
  async function reload() {
    try {
      const state = await api<State>("state");
      setData(state);
      setFailure("");
    } catch (e) {
      setFailure(error(e));
    }
  }
  useEffect(() => {
    const route = () => {
      setPath(location.hash.slice(1) || "home");
      setDialog("");
      if (window.innerWidth < 850) setToggle(false);
      void reload();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDialog("");
        if (innerWidth < 850) setToggle(false);
      }
    };
    window.addEventListener("hashchange", route);
    window.addEventListener("keydown", esc);
    void reload();
    return () => {
      removeEventListener("hashchange", route);
      removeEventListener("keydown", esc);
    };
  }, []);
  const running = data?.experiments.some((r) => r.status === "running");
  useEffect(() => {
    const timer = setInterval(reload, running ? 1800 : 15000);
    return () => clearInterval(timer);
  }, [running]);
  if (!data) return <div className="empty">{failure || "正在加载评测工作台…"}</div>;
  const sets = [...new Set(data.items.map((v) => v.dataset))];
  const ds = sets.includes(dataset) ? dataset : sets[0];
  const history = data.experiments.filter((r) => r.dataset === ds);
  const latest = history.find((r) => r.status === "done");
  const smith = data.services.smith;
  const section = (i: number, j: number) =>
    navigation.slice(i, j).map(([key, label, Icon]) => (
      <a key={key} className={(info?.[0] ?? "runs") === key ? "active" : ""} href={"#" + key}>
        <Icon size={18} />
        {label}
      </a>
    ));
  function open(kind: string, r?: Experiment) {
    setInitial(r);
    setDialog(kind);
  }
  const props = { data, dataset: ds, reload };
  const picker = (
    <label className="select">
      <Database size={16} />
      <select value={ds} aria-label="切换数据集" onChange={(e) => select(e.target.value)}>
        {sets.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <ChevronDown size={15} />
    </label>
  );
  const headings: Record<string, ReactNode> = {
    home: latest ? (
      <span className="recent">
        最新实验 <button onClick={() => go("run/" + latest.id)}>{latest.name}</button> <span>·</span> Top{" "}
        {latest.config.k} <span>·</span> {latest.total} 道题
      </span>
    ) : (
      "选择题库，开始你的第一组实验"
    ),
    runs: "勾选两组已完成的实验，逐题对比证据和得分。",
    cases: "为每道问题标注参考答案和相关的知识片段。",
    docs: data.docs.length + " 个知识片段 · " + data.services.embedding,
    debug: "查看单个问题的检索结果和生成过程，不计入实验历史。",
    guide: "了解每个分数的含义，练习从实验结果定位问题。",
    services: "查看当前模型配置、索引进度和追踪状态。",
  };
  return (
    <div className={"shell" + (toggle ? " toggle" : "")}>
      <div className="shade" onClick={() => setToggle(false)} />
      <aside>
        <a className="brand" href="#home">
          <img src="/logo.svg" />
          RAG Eval Lab
        </a>
        <nav>
          <small>实验工作台</small>
          {section(0, 3)}
          <small>数据管理</small>
          {section(3, 5)}
        </nav>
        <nav className="bottom">{section(5, 7)}</nav>
        <button className="instance" onClick={() => go("services")}>
          <i>
            <Server size={17} />
          </i>
          <span>
            <b>本地环境</b>
            <small>
              <i />
              服务运行中
            </small>
          </span>
          <ChevronRight size={15} />
        </button>
      </aside>
      <div className="workspace">
        <header>
          <button title="切换侧边栏" onClick={() => setToggle(!toggle)}>
            <PanelLeft size={18} />
          </button>
          <i />
          <span className="crumb" onClick={() => go(info ? "home" : "runs")}>
            {info ? "工作空间" : "实验记录"}
          </span>
          <ChevronRight size={14} />
          <strong>{title}</strong>
          <div className="spacer" />
          <button title={smith.message} onClick={() => go("services")} className="smith">
            <i className={smith.status} />
            LangSmith <ArrowUpRight size={14} />
          </button>
          <i />
          <button title="指标手册" onClick={() => go("guide")}>
            <CircleHelp size={19} />
          </button>
        </header>
        <main>
          {failure && <div className="error">{failure}</div>}
          {info && (
            <div className="pageHeading">
              <div>
                <h1>{title}</h1>
                <p>{headings[page]}</p>
              </div>
              <div className="actions">
                {["home", "cases"].includes(page) && picker}
                {["home", "runs", "cases", "docs"].includes(page) && (
                  <button
                    className="primary"
                    onClick={() => open(page === "cases" ? "case" : page === "docs" ? "doc" : "run")}
                  >
                    <Plus size={17} />
                    {page === "cases" ? "添加评测题" : page === "docs" ? "添加片段" : "新建评测"}
                  </button>
                )}
              </div>
            </div>
          )}
          {page === "home" && <Dashboard key={ds} runs={history} />}
          {page === "runs" && <RunTable runs={data.experiments} all />}
          {page === "debug" && <Debug data={data} />}
          {(page === "cases" || page === "docs") && (
            <Library key={page} {...props} docs={page === "docs"} />
          )}
          {page === "guide" && <Guide />}
          {page === "services" && <Services data={data} reload={reload} />}
          {!info && ids.length > 0 && <Details key={path} ids={ids} retry={(r) => open("run", r)} />}
        </main>
      </div>
      {dialog && (
        <Modal
          {...props}
          kind={dialog}
          initial={initial}
          onDataset={select}
          close={() => setDialog("")}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
