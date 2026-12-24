# Yakit 渲染端测试现代化需求文档

| 字段 | 内容 |
| :--- | :--- |
| 基线分支 / Commit | `origin/master` @ `01e098c60`（`01e098c6039a9505739500476466811e4997e8f8`） |
| 基线提交说明 | Merge pull request #4614 from yaklang/codex/coding-agent-workspace-review |
| 盘点生成时间 | 2026/12/25 00:51:45 |
| 文档所在分支 | `docs/renderer-vitest-split-and-test-plan` |
| 当前状态 | 需求与盘点已就绪，**尚未修改任何业务代码/配置，尚未创建任何测试用例** |

## 1. 背景与业界调研

对比 GitHub 上热门的 Electron + React / Vue（及自研渲染框架）开源项目，渲染端测试已高度收敛为**「分层解耦」**模式——不把所有测试都塞进启动慢的 Electron 进程，主力工具链已统一为 **Vitest（部分老项目用 Jest）+ Testing Library + Playwright（`_electron`）**，中大型项目按需叠加 Storybook / Vitest Browser Mode：

| 项目 | 渲染技术栈 | 单元 / 组件测试 | 真实 Electron E2E / 冒烟 | 特色实践 |
| :--- | :--- | :--- | :--- | :--- |
| **Cherry Studio** (`CherryHQ/cherry-studio`) | Electron + React + Vite | Vitest + `@testing-library/react` / `user-event` | Playwright（普通 + `regression` 配置） | 现代 Vite + Vitest + Playwright 标准组合 |
| **AFFiNE** (`toeverything/AFFiNE`) | Electron + React + BlockSuite | Vitest（hooks / 状态 / 数据结构） | Playwright（Web + Electron） | Storybook 独立验证设计系统与复杂编辑器 |
| **Insomnia** (`Kong/insomnia`) | Electron + React | Vitest（同目录 `*.test.ts` + `vi.mock`） | Playwright（独立 `insomnia-smoke-test` 包） | 轻量 Smoke 套件防打包与启动回归 |
| **Bruno** (`usebruno/bruno`) | Electron + React | Jest + `jsdom`（`bruno-app` 与 Redux） | Playwright（多 project） | E2E 拉起本地 mock server 测完整协议栈 |
| **Beekeeper Studio** (`beekeeper-studio/beekeeper-studio`) | Electron + Vue | 已从 Jest 迁至 Vitest（`unit` / `integration`） | Playwright（`test:e2e`） | Vue + Electron 转向 Vitest 的典型代表 |
| **MarkText** (`marktext/marktext`) | Electron + Vue + Muya | 轻量逻辑单测 | Playwright（`_electron`）为主 | 富文本/公式/快捷键强依赖真实 Chromium |
| **Electron Fiddle** (`electron/fiddle`) | Electron + React | 从 Enzyme 迁至 Vitest + RTL | 打包构建 E2E 校验 | Vitest 多 project，部分用 `ELECTRON_RUN_AS_NODE=1` |
| **Signal Desktop** (`signalapp/Signal-Desktop`) | Electron + React | Storybook + `@storybook/test` | 桌面端集成校验 | Story 直接作为可执行交互用例 |
| **VS Code** (`microsoft/vscode`) | Electron + 自研 TS/DOM | Playwright 跑真浏览器单测（`test/unit/browser`） | Playwright 跑 `test/smoke` | 一套冒烟用例同时测 Electron 与 Web |

## 2. Yakit 现状评估（有什么 / 缺什么）

| 维度 | 主流开源做法 | Yakit 现状 | 评估 |
| :--- | :--- | :--- | :--- |
| 静态与边界守卫 | TS + ESLint + Prettier | TSC + ESLint + Prettier + i18n 三语对齐 + Link/Main 边界构建 + 媒体体积门禁（`.github/workflows/pull-request-test.yml`） | **领先** |
| 渲染端单元 & 组件 | Vitest + Testing Library | 全仓 774 个测试/bench 文件（渲染端占 681 个，含 383 个 RTL，仅 29 个用 `user-event`，118 个含 IPC mock），但覆盖极度偏科 | 数量多但偏科 |
| 真浏览器组件测试 | Vitest Browser Mode / Storybook | 仅 `memfit-ui` 有独立 WDIO 真 Electron 沙箱页（43 项检查），全仓其他组件无法复用 | 局部亮点、全局缺失 |
| 真实 Electron E2E | Playwright (`_electron`) | WDIO v9 + `@wdio/electron-service` v10（`smoke`、`ipc-startup`、`real-engine`、`recovery`、`web-fuzzer-mcp`），但**未接入主线 PR CI** | 本地极强、缺 PR 门禁 |
| 渲染性能与剖析 | 少数项目做基础 benchmark | Vitest Bench + MITM 流量矩阵 + Long Task / CDP Renderer Trace + A/B 回归对比 CLI | **大幅领先** |
| Vitest 进程隔离 | Node 与 jsdom/Browser 分 project | 根 `vitest.config.ts` 混跑 `jsdom`（`89` 个 main/e2e 测试 0 个用 DOM，却有 `55` 个手写指令），且与渲染端配置漂移 | **待拆分（P0）** |
| 视觉回归 / 无障碍 / 前端堆泄漏 | `toMatchScreenshot` / `axe-core` / CDP Heap | 仅保存人工截图无自动 diff；`axe` 用例为 0；`heap-profile` 测 Go 引擎，缺渲染进程 JS Heap/监听器泄漏巡检 | 缺失 |
| 覆盖率与 Mock 体系 | 覆盖率上报/门禁 + 统一 Mock/MSW | `vitest.config.ts` 配了 `v8` coverage 但无脚本/CI 上报；全局 `window.yakitBridge` 为空 Proxy，无 MSW | 偏弱 |

## 3. 核心需求与改造目标

1. **P0 · Vitest 彻底拆开 Electron 与渲染端**：
   - `app/main` 与 `e2e` 单测运行在独立纯 `node` 配置（`vitest.electron.config.ts`），零渲染端依赖。
   - 渲染端收口为单一配置真相源（`app/renderer/src/main/vitest.config.mts`），根 `vitest.config.ts` 仅作 Vitest 4 `test.projects` 聚合入口。
   - CI 增量选测拆分为 `ci-vitest-electron` 与 `ci-vitest-renderer` 并行 job。
2. **P1 · A 类直接补测（共 617 个非测试源码文件）**：
   - 优先补齐公共基础设施（`store/`、`utils/globalShortcutKey/`、`services/`、`i18n/`、`hook/`、`engineLinkStartup/`）与高频低耦合组件。
3. **P2 · B 类渐进「先拆后测」（共 297 个非测试源码文件）**：
   - 针对超大巨石、强 IPC/gRPC 耦合、重型控件混写文件，遵循无破坏小步原则先按 B1~B4 模式抽离纯逻辑/可注入边界，再补稳定单测。
4. **P3 · 后续质量防线增强（按需排期）**：
   - 主应用 `test:e2e:electron:smoke` 接入主线 PR CI 与每日全量 Vitest 定时巡检。
   - 在渲染端 Vitest 配置上按需扩展 Vitest Browser Mode（Chromium）、覆盖率增量上报、多主题视觉回归与 6 个发行版入口冒烟。

## 4. 全量盘点摘要（只读基线）

扫描对象：`app/renderer/src/main/src` 下全部 `.ts/.tsx/.js/.jsx` 非测试源码文件（共 **2213** 个，另有 **700** 个既有测试/bench 文件；读取错误 0）。

| 类别 | 文件数 | 占比 | 说明 |
| :--- | ---: | ---: | :--- |
| **已有测试覆盖** | **786** | 35.5% | 直接测试 `480` · 仅间接引用 `306` |
| **A 类 · 可直接写测试** | **617** | 27.9% | 零拆分成本，可按批直接补 Vitest 用例 |
| **B 类 · 需先拆分再测** | **297** | 13.4% | 建议先按 B1~B4 模式抽离纯逻辑/边界，再写单测 |
| **C 类 · 无需单测/跳过** | **513** | 23.2% | 自研类型/静态 `424` · `alibaba/` `89` |
| **超级巨石（≥1,000 行）** | **84** | - | 非 `alibaba/` 且非 C 类，含已直接/间接覆盖文件 |

全量文件逐条明细与筛选/导出能力见 [audit-report.html](./audit-report.html)。

## 5. 非目标边界（明确不做）

- 不替换现有 WDIO E2E 框架为 Playwright（现有 WDIO 资产与性能/Trace 体系极深，迁移成本远大于收益）。
- 不对 `alibaba/` 等 vendored 第三方构建产物或纯类型/生成文件编写单测。
- 不一次性对 297 个 B 类文件做大爆炸重构；必须按模块小 PR 渐进推进，保持外部接口不变。
- 不在本次需求阶段改动 `.husky/pre-commit` 或无关依赖版本。

## 6. 总体成功与验收标准

- Stage 0 完成后：`yarn test:electron` 与 `yarn test:renderer` 独立绿灯，`yarn ci:electron`、`yarn test:memfit-ui` 与双路选测测试全过，主进程单测不再加载任何渲染端 stub。
- Stage 1/2 每个 PR 必须通过：对应模块 Vitest 全绿、`yarn ci:tsc`、`yarn ci:eslint`（修改源码时），且同步更新 [context/01-progress-board.md](./context/01-progress-board.md) 与 [context/06-session-log.md](./context/06-session-log.md)。
- 任意协作者或新 Agent 仅读取本目录即可准确了解当前进展与所有踩坑注意点。
