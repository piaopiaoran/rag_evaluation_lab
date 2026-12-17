# rag_evaluation_lab

一个在本机运行的中文 RAG 评测工作台。用 20 道有相关证据标注的面试题做检索实验，再用两道题的小测验证回答和裁判。两道小测选自主题库，知识库共有 24 个片段。

[打开评测概览](http://127.0.0.1:4317/) · [面试练习与手算](INTERVIEW.md) · [数据库结构](sql/schema.sql)

## 先做一个实验

1. 在「实验记录」依次勾选「语义检索对照」和「混合检索优化」，点击「对比实验」。两组都是 Top 3，A 为先勾选的实验。
2. 展开 Q12，比较检索排名和已标注的 D12、D13。切换「召回变化」过滤题目，找出哪些问法适合混合检索。
3. 在「新建评测」固定数据集和策略，仅调整 Top K。先用「仅检索」，再选择「生成质量小测」和「生成 + 裁判」。完成后展开题目，核对参考答案、证据和裁判理由。
4. 在「知识库」新增一个片段。在「评测数据集」添加问题、参考答案和证据，输入新数据集名即可分组。新增片段会影响后续所有题库的检索范围。

## 启动

本机项目已安装依赖并配置私有 `.env`。若服务已在运行，可直接打开页面。停服后在项目目录执行 `npm start`。服务仅绑定 127.0.0.1，默认端口 4317。Ctrl+C 停止。

在其他机器上使用 Node.js 22.14+ 或 24、预装 vector 扩展的 PostgreSQL、Redis 8。首次运行可执行以下命令。

```sh
npm ci
# 仅在没有本机配置时创建，按实际情况填入 DATABASE_URL
test -f .env || cp .env.example .env
chmod 600 .env
# 编辑 .env 后再继续
npm run index
npm run baselines
npm start
```

首次启动自动在已有数据库中建表并导入内置题目。向量在手动同步或首次向量检索时写入。基线脚本为可选步骤，只跑内置 20 题，不调用生成模型，关闭批量追踪，优先预热查询向量缓存。已成功的同名同向量模型基线会跳过。在界面新建评测可使用全部最新数据。

| 命令 | 用途 |
| --- | --- |
| `npm start` | 构建 React 前端并启动 Express 服务 |
| `npm run build` | TypeScript 类型检查和 Vite 生产构建 |
| `npm run serve` | 使用已构建的 dist 启动服务 |
| `npm run index` | 初始化表和数据，补齐当前模型缺少的文档向量 |
| `npm run baselines` | 跑 8 组检索基线 |
| `npm run check:db` | 只读核验本项目表、索引、关联序列、RULE、RLS 策略、向量维度和文档标注 |
| `npm test` | 离线测试评分、排名、内置题和本地模拟追踪接收端 |
| `npm run smoke` | 用 Q03 验证真实数据库和当前配置，真实生成模式会调用模型两次 |

## 从代码理解链路

```text
React 工作台 → Express API → 实验调度器 → 每道题一个 LangGraph
                                  ↓
  START → retrieve ─┬────────────────────────────→ metrics → END
                    └→ generate ─┬───────────────→ metrics
                                 └→ judge ───────→ metrics

  retrieve     BM25 / Redis 查询向量缓存 + pgvector / RRF
  generate     LangChain ChatPromptTemplate → ChatOpenAI → StringOutputParser
  judge        证据 + 生成回答 + 参考答案 → 结构化三档评分
  metrics      本地检索指标 → PostgreSQL 中的逐题结果、实验汇总
  LangSmith    每次图调用的 Trace、节点、模型调用、输出指标和实验元数据
```

- [src/graph.ts](src/graph.ts) 定义条件边。检索只接收问题。生成只接收问题和检索结果，参考答案与标注不会拼入生成提示词。裁判独立读取参考答案。
- [src/ranking.ts](src/ranking.ts) 用中文连续双字和英文词实现 BM25。混合检索各取 max(12, K) 条候选，使用 RRF，常数为 60。分数仅适合在同一策略、同一查询内比较。
- [src/retrieval.ts](src/retrieval.ts) 实现 LangChain Embeddings 接口。小语料用 pgvector 余弦距离精确排序，避免近似检索误差影响基线。不依赖框架默认表或持久化检查点。
- [src/scoring.ts](src/scoring.ts) 计算二元相关性下的四个指标。每道题权重相同。先算单题再做宏平均。无标注的「单题调试」不出检索分，也不写实验历史。
- [src/runner.ts](src/runner.ts) 每组最多并发两道题。服务端最多同时接受两组实验。实验记录数据集、样本 ID、语料哈希、模型和策略。每道题保存实际证据文本、名次和耗时，后续追加知识片段不会改写历史报告。
- [src/tracing.ts](src/tracing.ts) 通过 LangChainTracer 接入 LangSmith。项目名默认 rag_evaluation_lab。根节点可通过实验 ID、样本 ID 和标签定位，评分保存在节点输出。本项目将评测集和实验报表保存在本地 PostgreSQL。

## 本机配置与故障排查

| 配置 | 行为 |
| --- | --- |
| DATABASE_URL | 本机连接 127.0.0.1:5432/postgres，共享库。仅使用 public 下 rag_evaluation_lab_ 前缀对象 |
| REDIS_URL | 默认 127.0.0.1:6379。仅操作项目查询向量缓存键，按模型和文本哈希隔离，TTL 24 小时。不可用时普通查询直接计算 |
| LLM_PROVIDER | openai 走兼容 Chat Completions 接口。本机 deepseek-flash 温度 0.2，超时 20000 ms。裁判用温度 0 和 JSON 输出。fake 返回首条证据且禁用模型裁判 |
| EMBEDDING_PROVIDER | siliconflow 使用 BAAI/bge-m3，固定 1024 维。缺少密钥或设为 fake 时使用确定性哈希向量，仍存入 pgvector。已配置的远程调用报错时如实记录失败 |
| LANGSMITH_TRACING | true 且配置密钥时尝试追踪。失败状态在「服务连接」显示，评测仍可保存。可设置 LANGSMITH_ENDPOINT 与 LANGSMITH_WORKSPACE_ID |

**LangSmith 返回 403 时**，请核对密钥是否有效、是否有目标工作区写入权限、区域地址和工作区 ID。修改本机 `.env` 并重启后，进入「服务连接」点击「测试 Trace 写入」。该按钮只发送一条固定内容的测试记录。测试通过后运行新评测，展开单题可打开 Trace。历史实验不会自动补传。参考 [LangSmith 官方集成说明](https://docs.langchain.com/langsmith/trace-with-langchain)。

**只在本机练习**时可在启动前设置以下环境变量，避免向远端服务发送问题和知识片段。切换到 fake 后已有真实向量保留在独立模型分区，模拟向量无法反映真实语义效果。

```sh
LLM_PROVIDER=fake EMBEDDING_PROVIDER=fake LANGSMITH_TRACING=false npm start
```

**数据与开销**　启用远程向量服务时发送知识片段与查询，启用生成时发送问题与检索证据，裁判还会读取参考答案。LangSmith 追踪也可能包含这些内容。请只使用适合发送的资料。20 题的「生成 + 裁判」成功完成通常涉及 40 次聊天请求。一次失败会停止派发后续题目，已完成的单题仍可查看；失败实验不参与均分和趋势。复测会按当前数据重新执行整组。

**项目边界**　本地单用户学习工具，未提供公网鉴权。共享数据库中有 documents、vectors、cases、runs、results 五张带项目前缀的表，主键使用文本或 UUID，不创建序列、RULE 或 RLS 策略。代码不会创建数据库或扩展。请勿提交或分享 `.env`。项目的无密钥副本只应包含 `.env.example`。
