# Yakit 渲染端测试现代化协作空间

> 面向**多人 + 多 AI Agent 共享协作**的渲染端测试拆分、补测与进度同步目录。
> 任何新加入的开发者或 Agent，只需读取本目录内的 `context/` 即可快速同步背景、当前进度、已知问题与下一步任务，无需重复翻阅历史聊天记录。

## 目录结构

| 路径 | 职责 | 适合谁读 |
| :--- | :--- | :--- |
| [README.md](./README.md) | 协作总入口与接力协议（3 步接入、认领防冲突、回写规则） | 所有人 / Agent |
| [requirement.md](./requirement.md) | 需求文档（业界调研、Yakit 对比、目标、非目标边界与验收标准） | 评审人 / 新成员 |
| [audit-report.html](./audit-report.html) | 交互式离线盘点页（内嵌全部 **2,213** 个渲染端源码筛选/导出） | 人类浏览器查看 |
| [scripts/refresh-audit.mjs](./scripts/refresh-audit.mjs) | 跨平台一键刷新脚本（重扫 `git ls-files` 并重建 `audit-report.html`） | 刷新数据 / CI |
| [context/00-index.md](./context/00-index.md) | 上下文导航索引、按任务「最小必读集合」、后续扩展拆分规范 | 所有 Agent 首读 |
| [context/01-progress-board.md](./context/01-progress-board.md) | 共享进度看板（任务 ID、状态、认领人/分支、PR、基线指标） | 所有 Agent 首读 |
| [context/02-vitest-split-plan.md](./context/02-vitest-split-plan.md) | **P0 专题**：Vitest 拆开 Electron 与渲染端实施蓝图与验收命令 | 做 Stage 0 的 Agent |
| [context/03-batch-a-direct-tests.md](./context/03-batch-a-direct-tests.md) | **P1 专题**：A 类（617 个）可直接补测文件明细与写法规范 | 做 Stage 1 的 Agent |
| [context/04-batch-b-split-and-test.md](./context/04-batch-b-split-and-test.md) | **P2 专题**：B 类（297 个）先拆后测 4 种模式与巨石清单 | 做 Stage 2 的 Agent |
| [context/05-issues-and-pitfalls.md](./context/05-issues-and-pitfalls.md) | 共享问题点、踩坑记录、仓库约束与架构决策（ADR）登记簿 | 所有 Agent 首读 |
| [context/06-session-log.md](./context/06-session-log.md) | 增量交接日志（每次会话/PR 倒序追加一条摘要） | 接力交接 / 复盘 |

## 新加入的人 / Agent 3 步上手协议

### Step 1：同步最小上下文（每次新开会话必做）

按顺序读取以下 3 个小文件（无需把所有专题一次塞进上下文）：

1. [context/00-index.md](./context/00-index.md) — 确认当前应该读哪份专题文件。
2. [context/01-progress-board.md](./context/01-progress-board.md) — 查看已完成、进行中、被阻塞和待认领任务。
3. [context/05-issues-and-pitfalls.md](./context/05-issues-and-pitfalls.md) — 避开已知坑点与仓库硬性约束。

### Step 2：按认领任务加载对应专题

- 推进 **Vitest 拆分**（Stage 0）→ 仅加载 [context/02-vitest-split-plan.md](./context/02-vitest-split-plan.md)。
- 推进 **A 类直接补测**（Stage 1）→ 仅加载 [context/03-batch-a-direct-tests.md](./context/03-batch-a-direct-tests.md)。
- 推进 **B 类先拆后测**（Stage 2）→ 仅加载 [context/04-batch-b-split-and-test.md](./context/04-batch-b-split-and-test.md)。
- 想查某个具体文件的全量指标/原因 → 用浏览器打开 [audit-report.html](./audit-report.html) 搜索或导出 CSV/Markdown。

### Step 3：认领防冲突 + 完成后必须回写

1. **开工前**：在 [context/01-progress-board.md](./context/01-progress-board.md) 将对应任务改为 `进行中`，填写认领人/Agent 标识与分支名，避免多人重复改同一批文件。
2. **完工后（随 PR 一并更新）**：
   - 更新 [context/01-progress-board.md](./context/01-progress-board.md) 状态、PR 编号与实测验证结果。
   - 若踩到新坑、发现扫描误判或做了新设计决策，追加到 [context/05-issues-and-pitfalls.md](./context/05-issues-and-pitfalls.md)。
   - 在 [context/06-session-log.md](./context/06-session-log.md) 顶部**倒序追加**一条本次交接记录。
   - 若本轮新增/删除了较多测试或拆分了文件，运行以下命令刷新交互式报告：

```bash
node docs/renderer-test-modernization/scripts/refresh-audit.mjs
```

## 上下文防膨胀与再拆分原则

- **单文件阈值**：任何 `context/*.md` 文件超过约 **350 行** 时，不再继续往里堆细节，而是拆出独立子文档。
- **按模块拆分**：某个复杂业务模块（如 `pages/payloadManager`、`pages/fuzzer`、`pages/mitm`、`hook/useHoldGRPCStream`）进入「先拆后测」并沉淀详细方案时，在 `context/modules/<module-name>.md` 新建独立文件，并在 [context/00-index.md](./context/00-index.md) 登记链接。
- **历史日志归档**：当 `context/06-session-log.md` 超过 20 条记录时，将早期记录归档到 `context/sessions/YYYY-MM.md`，主日志只保留最近摘要与归档链接。

## 给新 Agent 的可直接复制提示词

```text
请先阅读 docs/renderer-test-modernization/context/00-index.md、01-progress-board.md 和 05-issues-and-pitfalls.md，
然后按我指定的任务 ID（如 S0-01）只加载对应的专题文档，严格遵守仓库 AGENTS.md 与文档中的约束进行开发、验证，
并在完成后回写 01-progress-board.md、05-issues-and-pitfalls.md（如有新增）和 06-session-log.md。
```
