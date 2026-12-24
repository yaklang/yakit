# 上下文导航索引（Agent 首读）

> 为避免上下文过长，本目录已按职责拆分。**不要一次性读取所有文件**，请先读完本索引，再按当前任务加载最小集合。

## 1. 全量上下文文件索引

| 文件 | 职责 | 体量 | 更新时机 |
| :--- | :--- | :--- | :--- |
| [00-index.md](./00-index.md) | 导航索引、按任务必读映射、未来拆分规范 | 精简 | 新增/拆分上下文文件时 |
| [01-progress-board.md](./01-progress-board.md) | 任务看板、认领状态、PR 编号、当前覆盖率基线 | 精简 | 每次认领或完成任务时 |
| [02-vitest-split-plan.md](./02-vitest-split-plan.md) | Stage 0：Vitest 拆开 Electron 与渲染端完整方案 | 中 | Stage 0 实施细节变更时 |
| [03-batch-a-direct-tests.md](./03-batch-a-direct-tests.md) | Stage 1：A 类（617 个）高价值清单与写法约定 | 中 | 完成整批或调整优先级时 |
| [04-batch-b-split-and-test.md](./04-batch-b-split-and-test.md) | Stage 2：B 类（297 个）B1~B4 模式、Top 30 与巨石预警 | 中 | 开始拆分某模块前/完成后 |
| [05-issues-and-pitfalls.md](./05-issues-and-pitfalls.md) | 已知问题点、踩坑记录、仓库硬约束与 ADR | 精简 | 发现新问题或定新决策时 |
| [06-session-log.md](./06-session-log.md) | 倒序交接日志（谁做了什么、改了哪些文件、跑了啥验证） | 增量 | 每次会话/PR 结束前 |

外部关联：

- 需求全貌与业界对比：[../requirement.md](../requirement.md)
- 协作规则与新 Agent 提示词：[../README.md](../README.md)
- 交互式全量 2,213 文件审计页：[../audit-report.html](../audit-report.html)
- 一键刷新审计 HTML 脚本：[../scripts/refresh-audit.mjs](../scripts/refresh-audit.mjs)

## 2. 按任务的「最小必读集合」

| 你要做的任务 | 必读文件 | 可选按需查阅 |
| :--- | :--- | :--- |
| 了解项目全局与进度 | `00-index.md`、`01-progress-board.md`、`05-issues-and-pitfalls.md` | `../requirement.md`、`06-session-log.md` |
| **Stage 0**：Vitest 拆分改造 | `00-index.md`、`01-progress-board.md`、`02-vitest-split-plan.md`、`05-issues-and-pitfalls.md` | 仓库根 `vitest.config.ts` 与 `scripts/ci-select-vitest-tests.js` |
| **Stage 1**：A 类直接补测 | `00-index.md`、`01-progress-board.md`、`03-batch-a-direct-tests.md`、`05-issues-and-pitfalls.md` | `../audit-report.html` 导出某模块明细 |
| **Stage 2**：B 类先拆后测 | `00-index.md`、`01-progress-board.md`、`04-batch-b-split-and-test.md`、`05-issues-and-pitfalls.md` | `context/modules/<mod>.md`（若已建） |
| **Stage 3**：CI / Browser Mode 增强 | `00-index.md`、`01-progress-board.md`、`05-issues-and-pitfalls.md`、`../requirement.md` | `.github/workflows/memfit-ui-regression.yml` |

## 3. 未来子目录扩展规范（防止单文件过大）

- **`context/modules/<module-name>.md`**（按需创建）：当某个复杂模块（如 `fuzzer`、`mitm`、`payloadManager`、`plugins`、`useHoldGRPCStream`）的拆分方案、接口契约或踩坑超过 100 行时，独立建文件并在本索引表新增一行。
- **`context/sessions/YYYY-MM.md`**（按需创建）：当 `06-session-log.md` 超过 20 条记录时，按月归档历史条目。
- **维护红线**：所有 Markdown 统一使用 **LF 换行符**与**简体中文**；相对链接必须指向真实存在的文件。
