# 共享开发进度看板

> 开工前先认领并把状态改为 `进行中`，避免多人 / 多 Agent 冲突；完成后随 PR 更新状态、PR 号和验证结果。

## 1. 当前基线指标（只读扫描）

| 指标 | 当前值 | 说明 |
| :--- | ---: | :--- |
| 基线 Commit | `01e098c60` | `origin/master`（Merge pull request #4614 from yaklang/codex/coding-agent-workspace-review） |
| 盘点时间 | 2026/12/25 00:51:45 | 可用 `node docs/renderer-test-modernization/scripts/refresh-audit.mjs` 刷新 |
| 非测试源码总数 | 2213 | `app/renderer/src/main/src` 下 `.ts/.tsx/.js/.jsx` |
| 既有测试/bench 文件 | 700 | 含 `__test__/` 与 `*.test/spec/bench.*` |
| 已有测试覆盖文件 | 786 | 直接 `480` · 仅间接 `306`（35.5%） |
| A 类 · 可直接写测试 | 617 | 27.9% |
| B 类 · 需先拆分再测 | 297 | 13.4%（含 84 个 ≥1,000 行超级巨石） |
| C 类 · 无需单测/跳过 | 513 | 自研类型/静态 `424` · `alibaba/` `89` |
| Main/E2E 纯 Node 测试 | 89 | 0 个使用 DOM，55 个手写 `@vitest-environment node` |

## 2. 状态图例

- `待认领`：方案已明确，可随时认领开工。
- `进行中`：已有人/Agent 认领，请勿并发改动同一范围。
- `待评审`：PR 已提交，等待 review / CI。
- `已阻塞`：遇到依赖或决策阻塞（必须在 `05-issues-and-pitfalls.md` 写明）。
- `已完成`：已合并或经确认收尾。

## 3. 任务看板

### 前置准备（已完成）

| ID | 任务 | 范围 | 状态 | 认领人 / 分支 | PR | 备注 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| PREP-01 | 业界调研、全量扫描与协作文档初始化 | `docs/renderer-test-modernization/**` | `已完成` | `docs/renderer-vitest-split-and-test-plan` | 待提 PR | 含需求文档、离线 HTML、刷新脚本与 7 份 context |

### Stage 0：Vitest 拆分 Electron 与渲染端（P0，建议 1 个独立 PR）

| ID | 任务 | 范围 | 状态 | 认领人 / 分支 | PR | 备注 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| S0-01 | 新增纯 Node Electron Vitest 配置 | `vitest.electron.config.ts` | `待认领` | - | - | 详见 `02-vitest-split-plan.md` |
| S0-02 | 合并渲染端唯一配置并精简根 `projects` | `app/renderer/src/main/vitest.config.mts`、`vitest.config.ts` | `待认领` | - | - | 保持 `yarn test:vitest <path>` 兼容 |
| S0-03 | 更新脚本与双路增量选测 / PR CI | `package.json`、`scripts/ci-select-vitest-tests.js`、`ci-vitest-selection.test.mjs`、`pull-request-test.yml`、`memfit-ui-regression.yml` | `待认领` | - | - | 拆为并行 `ci-vitest-electron` 与 `ci-vitest-renderer` |
| S0-04 | （可选）清理多余 `@vitest-environment node` | `app/main` 与 `e2e` 下 55 个测试文件 | `待认领` | - | - | 非阻断项，可单独清理 |

### Stage 1：A 类公共基础设施直接补测（P1，建议分批小 PR）

| ID | 任务 | 范围 | 状态 | 认领人 / 分支 | PR | 备注 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| S1-01 | Batch 1：Store + Services + i18n | `store/`（14）、`services/` & `i18n/`（3） | `待认领` | - | - | 短小精悍，最快见效 |
| S1-02 | Batch 2：快捷键体系 + 轻量 Hook | `utils/globalShortcutKey/`（16）、`hook/` 轻量（13） | `待认领` | - | - | 纯逻辑与 fake timers 为主 |
| S1-03 | Batch 3：Link 启动页 + 高复用 A3/A4 组件 | `engineLinkStartup/`（9）、`components/yakitUI/`、`auxWindow/` 等 | `待认领` | - | - | 建议每 PR 10~15 个测试文件 |
| S1-04 | Batch 4：`utils/` 其余高价值纯工具 | 见 `03-batch-a-direct-tests.md` §7 | `待认领` | - | - | 含 `pluginUsageCache.ts`、`antdCompat.ts` 等 |

### Stage 2：B 类按业务模块渐进「先拆后测」（P2，每次 1 个模块）

| ID | 任务 | 范围 | 状态 | 认领人 / 分支 | PR | 备注 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| S2-01 | 流式与虚拟表 Hook 拆分 + 补测 | `hook/useHoldGRPCStream`、`useHoldBatchGRPCStream`、`useHttpVirtualTableHook` | `待认领` | - | - | 典型 B4，适合 `vi.useFakeTimers()` |
| S2-02 | MITM 手动页拆分 + 补测 | `pages/mitm/MITMManual/MITMManual.tsx`（1714L） | `待认领` | - | - | 典型 B2，IPC=24，Hook=44 |
| S2-03 | Plugins 模块拆分 + 补测 | `pages/plugins/manage/PluginManage.tsx`、`funcTemplate.tsx`、`utils.ts` | `待认领` | - | - | 典型 B2 |
| S2-04 | Fuzzer 核心大组件拆分 + 补测 | `HttpQueryAdvancedConfig.tsx`、`MatcherAndExtractionCard.tsx` | `待认领` | - | - | 典型 B1 / B2 |
| S2-05 | Payload 管理巨石拆分 + 补测 | `pages/payloadManager/newPayload.tsx`（4598L） | `待认领` | - | - | 最大未测 B2，IPC=88，Hook=130 |
| S2-06 | 其他高频模块（按需认领） | 见 `04-batch-b-split-and-test.md` | `待认领` | - | - | 认领时拆分为子任务行并建 `context/modules/<mod>.md` |

### Stage 3：后续质量防线增强（P3，按需排期）

| ID | 任务 | 范围 | 状态 | 认领人 / 分支 | PR | 备注 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| S3-01 | 主应用 Electron Smoke 接入 PR CI + 每日全量 Vitest | `.github/workflows/` | `待认领` | - | - | 可参考 `memfit-ui-regression.yml` 的 `xvfb-run` |
| S3-02 | 按需引入 Vitest Browser Mode（Chromium） | `app/renderer/src/main/vitest.config.mts` | `待认领` | - | - | 仅用于强依赖布局/Canvas/虚拟滚动/Monaco 组件 |
| S3-03 | 覆盖率增量上报、多主题视觉回归与 6 Edition 冒烟 | CI / 视觉基线 | `待认领` | - | - | 覆盖亮/暗/IRify 紫及 6 个发行版入口裁剪 |
