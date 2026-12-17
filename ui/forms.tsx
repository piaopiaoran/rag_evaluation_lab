import { useState, type FormEvent } from "react";
import { Play, X, Loader2, Check, Search, FileText, ChevronDown } from "lucide-react";
import type { Detail, Experiment, Params, Mode, Stage } from "../src/types";
import { api, error, go, modes, stages, type State } from "./api";
import { Evidence } from "./details";

type Props = { data: State; dataset: string; reload: () => Promise<void> };
function Strategy({ p, change }: { p: Params; change: (p: Params) => void }) {
  return (
    <>
      <label>检索策略</label>
      <div className="segmented">
        {(Object.keys(modes) as Mode[]).map((mode) => (
          <button
            type="button"
            key={mode}
            className={p.mode === mode ? "chosen" : ""}
            onClick={() => change({ ...p, mode })}
          >
            {modes[mode]}
          </button>
        ))}
      </div>
      <label>
        返回片段数 <strong>Top {p.k}</strong>
        <input
          type="range"
          min="1"
          max="10"
          value={p.k}
          onChange={(e) => change({ ...p, k: +e.target.value })}
        />
      </label>
    </>
  );
}
export function Modal({
  data,
  dataset,
  reload,
  kind,
  close,
  initial,
  onDataset,
}: Props & { kind: string; close: () => void; initial?: Experiment; onDataset: (s: string) => void }) {
  const [p, change] = useState<Params>(
    initial
      ? { mode: initial.config.mode, k: initial.config.k, stage: initial.config.stage }
      : { mode: "hybrid", k: 3, stage: "retrieve" },
  );
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState("");
  const [target, setTarget] = useState(initial?.dataset ?? dataset);
  const [selected, setSelected] = useState<string[]>([]);
  const total = data.items.filter((s) => s.dataset === target).length;
  const isRun = kind === "run",
    isCase = kind === "case";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setFail("");
    const values = Object.fromEntries(new FormData(e.currentTarget));
    try {
      if (isRun) {
        const result = await api<{ id: string }>("runs", { ...p, name: values.name, dataset: target });
        onDataset(target);
        go("run/" + result.id);
      } else if (isCase) {
        if (!selected.length) throw new Error("请勾选至少一个相关片段");
        await api("cases", { ...values, dataset: target, relevant: selected });
        onDataset(target.trim());
      } else await api("docs", values);
      await reload();
      close();
    } catch (e) {
      setFail(error(e));
      setBusy(false);
    }
  }
  return (
    <div
      className="backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) close();
      }}
    >
      <form className="modal form panel" onSubmit={submit} role="dialog" aria-modal="true">
        <div className="panelTitle">
          <h2>{isRun ? "新建评测" : isCase ? "添加评测题" : "添加知识片段"}</h2>
          <button type="button" onClick={close} aria-label="关闭">
            <X size={20} />
          </button>
        </div>
        {isRun ? (
          <>
            <label>
              实验名称
              <input
                autoFocus
                required
                name="name"
                defaultValue={
                  initial
                    ? initial.name + " · 复测"
                    : "检索实验 " + String(data.experiments.length + 1).padStart(2, "0")
                }
                maxLength={70}
              />
            </label>
            <label>
              评测数据集
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                {[...new Set(data.items.map((s) => s.dataset))].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <Strategy p={p} change={change} />
            <label>
              评测范围
              <select value={p.stage} onChange={(e) => change({ ...p, stage: e.target.value as Stage })}>
                {Object.entries(stages).map(([v, l]) => (
                  <option key={v} value={v} disabled={v === "judge" && !data.services.canJudge}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <div className="notice">
              共 {total} 题 · {p.mode === "keyword" ? "BM25" : data.services.embedding}
              <br />
              {p.stage === "retrieve"
                ? "仅计算检索指标，不调用生成模型。"
                : data.services.llm +
                  " · " +
                  (data.services.llm === "fake"
                    ? "本地模拟应答"
                    : "预计调用 " +
                      (p.stage === "judge" ? total * 2 : total) +
                      " 次模型，可能产生费用。")}
            </div>
          </>
        ) : isCase ? (
          <>
            <label>
              数据集名称
              <input
                list="sets"
                value={target}
                required
                maxLength={50}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="可填写新名称"
              />
              <datalist id="sets">
                {[...new Set(data.items.map((s) => s.dataset))].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </datalist>
            </label>
            <label>
              问题
              <textarea name="question" maxLength={800} required />
            </label>
            <label>
              参考答案
              <textarea name="reference" maxLength={1600} required />
            </label>
            <label>关联证据 · 已选 {selected.length}</label>
            <div className="choices">
              {data.docs.map((d) => (
                <label key={d.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(d.id)}
                    onChange={() =>
                      setSelected(
                        selected.includes(d.id)
                          ? selected.filter((i) => i !== d.id)
                          : [...selected, d.id],
                      )
                    }
                  />
                  {d.id}　{d.title}
                </label>
              ))}
            </div>
          </>
        ) : (
          <>
            <label>
              标题
              <input required autoFocus name="title" maxLength={90} />
            </label>
            <label>
              知识片段
              <textarea
                required
                name="body"
                rows={8}
                maxLength={2000}
                placeholder="输入一个完整的知识点，最多 2000 字"
              />
            </label>
            <p>保存后可立即标注。下次使用向量或混合检索时自动构建向量。</p>
          </>
        )}
        {fail && <div className="error">{fail}</div>}
        <footer>
          <button type="button" className="outline" onClick={close}>
            取消
          </button>
          <button className="primary" disabled={busy}>
            {busy ? (
              <Loader2 className="spin" size={16} />
            ) : isRun ? (
              <Play size={15} />
            ) : (
              <Check size={16} />
            )}
            {isRun ? "开始评测" : "保存"}
          </button>
        </footer>
      </form>
    </div>
  );
}
export function Debug({ data }: { data: State }) {
  const [p, change] = useState<Params>({ mode: "hybrid", stage: "generate", k: 3 });
  const [q, setQ] = useState(data.items[2]?.question || "");
  const [d, setD] = useState<Detail>();
  const [busy, setBusy] = useState(false),
    [fail, setFail] = useState("");
  async function test() {
    setBusy(true);
    setD(undefined);
    setFail("");
    try {
      setD(await api<Detail>("debug", { ...p, question: q }));
    } catch (e) {
      setFail(error(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="debug">
      <section className="panel form">
        <label>
          问题
          <textarea value={q} maxLength={800} rows={4} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label>
          从数据集选题
          <select value="" onChange={(e) => setQ(e.target.value)}>
            <option value="" disabled>
              选择一道面试题
            </option>
            {data.items.map((s) => (
              <option key={s.id} value={s.question}>
                {s.question}
              </option>
            ))}
          </select>
        </label>
        <Strategy p={p} change={change} />
        <label className="check">
          <input
            type="checkbox"
            checked={p.stage === "generate"}
            onChange={(e) => change({ ...p, stage: e.target.checked ? "generate" : "retrieve" })}
          />
          调用 {data.services.llm} 生成回答
        </label>
        <button className="primary" disabled={busy || !q.trim()} onClick={test}>
          {busy ? <Loader2 className="spin" size={16} /> : <Play size={16} />}运行调试
        </button>
      </section>
      <section className="panel config">
        <h2>调试结果</h2>
        {fail ? (
          <p className="error">{fail}</p>
        ) : d ? (
          <>
            <p>{d.sample.question}</p>
            <Evidence d={d} />
          </>
        ) : (
          <div className="empty">{busy ? "正在执行检索与推理…" : "运行后查看证据排名与生成回答"}</div>
        )}
      </section>
    </div>
  );
}
export function Library({ data, dataset, reload, docs }: { docs: boolean } & Props) {
  const [term, setTerm] = useState(""),
    [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const list = docs ? data.docs : data.items.filter((s) => s.dataset === dataset);
  const visible = list.filter((v) =>
    JSON.stringify(v).toLowerCase().includes(term.trim().toLowerCase()),
  );
  return (
    <section className="panel cases">
      <div className="panelTitle">
        <label className="search">
          <Search size={16} />
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={docs ? "搜索知识库" : "搜索问题或证据 ID"}
          />
        </label>
        {docs ? (
          <button
            className="outline"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api("index", {});
                await reload();
                setMessage("索引已同步");
              } catch (e) {
                setMessage(error(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "正在同步…" : "同步向量索引"}
          </button>
        ) : (
          <span>共 {visible.length} 题</span>
        )}
      </div>
      {message && <p className="notice">{message}</p>}
      {visible.map((v) => (
        <details key={v.id}>
          <summary>
            <span className="code">{v.id}</span>
            <b>{"title" in v ? v.title : v.question}</b>
            {"body" in v ? (
              <span className={data.indexed.includes(v.id) ? "up" : ""}>
                <FileText size={14} /> {data.indexed.includes(v.id) ? "已索引" : "待索引"}
              </span>
            ) : (
              <span>{v.relevant.join(" / ")}</span>
            )}
            <ChevronDown size={15} />
          </summary>
          <div className="evidence">
            {"body" in v ? (
              v.body
            ) : (
              <>
                <h4>参考答案</h4>
                {v.reference}
                <h4>相关证据</h4>
                {v.relevant.map((id) => (
                  <p key={id}>
                    {id}　{data.docs.find((d) => d.id === id)?.title}
                  </p>
                ))}
              </>
            )}
          </div>
        </details>
      ))}
      {!visible.length && <div className="empty">未找到内容</div>}
    </section>
  );
}
