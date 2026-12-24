# 渲染端测试全量盘点与 Vitest 拆分实施交接文档

> 本文档由前期调研与全量只读代码扫描会话导出，供后续接手的 AI Agent 或开发者直接执行。

## 1. 文档定位与会话上下文（Agent Handoff Context）

| 字段 | 内容 |
| :--- | :--- |
| 生成时间 | 2026/12/25 00:39:54 |
| 基准分支与 Commit | `origin/master` @ `01e098c60`（`01e098c6039a9505739500476466811e4997e8f8`，Merge pull request #4614 from yaklang/codex/coding-agent-workspace-review） |
| 当前文档分支 | `docs/renderer-vitest-split-and-test-plan` |
| 当前代码状态 | **仅导出文档，未修改任何现有源码、配置或 CI 工作流，未创建任何测试用例** |
| 扫描范围 | `app/renderer/src/main/src` 下全部 `.ts/.tsx/.js/.jsx` 非测试源码文件（共 **2213** 个），另有 **700** 个既有测试/bench 文件 |
| Electron/E2E 扫描 | `app/main` 与 `e2e` 下共 **89** 个测试文件，0 个使用 DOM，但有 **55** 个被迫手写 `// @vitest-environment node` |
| 本地可视化附件 | 本会话同时在本地生成了未入库的交互式 HTML 审计页 `reports/renderer-test-audit.html`（不在本 PR 提交范围内） |

### 接手 Agent 必读约束（仓库规范）

- **编码风格**：强制 LF 换行符、2 空格缩进、不使用分号、使用单引号（遵循 `.prettierrc.js` 与 `.editorconfig`）。
- **语言要求**：沟通、注释与提交说明使用简体中文（专有名词、代码标识符除外）。
- **精准改动**：只改任务必需文件，不顺手重构无关代码，不擅自升级依赖或引入新的重型测试框架。
- **单测命名约定**：必须在业务文件同目录建 `__test__/` 目录，放置 `<stem>.test.ts(x)` / `<stem>.spec.ts(x)`（例如 `Foo.tsx` → `__test__/Foo.test.tsx`），以匹配 `scripts/ci-select-vitest-tests.js` 的增量选测规则。
- **拆分原则**：B 类大文件不要强行 Mock 几十个内部依赖；保持原组件对外 props/导出不变，按最小无破坏步骤抽离纯逻辑/可注入边界后再补测。
- **工作区边界**：注意本地可能存在未跟踪的 `reports/` 目录（如 `reports/renderer-test-audit.html`），切勿误提交。

---

## 2. 背景调研与 Yakit 渲染端测试基线

### 2.1 热门开源 Electron + React / Vue 项目共性方案

主流开源桌面端项目已高度收敛为**「分层解耦」**思路——不把所有测试都塞进启动慢的 Electron 进程，工具链基本统一为 **Vitest（部分老项目用 Jest）+ Testing Library + Playwright（`_electron`）**，中大型项目叠加 Storybook / Vitest Browser Mode：

| 项目 | 渲染技术栈 | 单元 / 组件测试 | 真实 Electron E2E / 冒烟 | 特色实践 |
| :--- | :--- | :--- | :--- | :--- |
| **Cherry Studio** (`CherryHQ/cherry-studio`) | Electron + React + Vite | Vitest + `@testing-library/react` / `user-event` | Playwright（普通 + `regression` 配置） | 现代 Vite + Vitest + Playwright 标准组合 |
| **AFFiNE** (`toeverything/AFFiNE`) | Electron + React + BlockSuite | Vitest（hooks / 状态 / 数据结构） | Playwright（Web + Electron） | 引入 Storybook 独立验证设计系统与复杂编辑器 |
| **Insomnia** (`Kong/insomnia`) | Electron + React | Vitest（同目录 `*.test.ts` + `vi.mock`） | Playwright（独立 `insomnia-smoke-test` 包） | 维护轻量 Smoke 套件防打包与启动回归 |
| **Bruno** (`usebruno/bruno`) | Electron + React | Jest + `jsdom`（`bruno-app` 与 Redux） | Playwright（多 project） | E2E 拉起本地 mock server 测完整协议栈 |
| **Beekeeper Studio** (`beekeeper-studio/beekeeper-studio`) | Electron + Vue | 已从 Jest 迁至 Vitest（`unit` / `integration`） | Playwright（`test:e2e`） | Vue + Electron 转向 Vitest 的典型代表 |
| **MarkText** (`marktext/marktext`) | Electron + Vue + Muya | 轻量逻辑单测 | Playwright（`_electron`）为主 | 富文本/公式/快捷键强依赖真实 Chromium 验证 |
| **Electron Fiddle** (`electron/fiddle`) | Electron + React | 从 Enzyme 迁至 Vitest + RTL | 打包构建 E2E 校验 | Vitest 多 project，部分用 `ELECTRON_RUN_AS_NODE=1` |
| **Signal Desktop** (`signalapp/Signal-Desktop`) | Electron + React | Storybook + `@storybook/test`（向 Vitest 过渡） | 桌面端集成校验 | 重度组件驱动，Story 直接作为可执行交互用例 |
| **VS Code** (`microsoft/vscode`) | Electron + 自研 TS/DOM | Playwright 跑真浏览器单测（`test/unit/browser`） | Playwright 跑 `test/smoke` | 一套冒烟用例同时测 Electron 与 Web |

### 2.2 Yakit 现状对比（我们有什么 / 我们缺什么）

| 维度 | 主流开源做法 | Yakit 现状 | 评价 |
| :--- | :--- | :--- | :--- |
| 静态与边界守卫 | TS + ESLint + Prettier | TSC + ESLint + Prettier + i18n 三语对齐 + Link/Main 边界构建 + 媒体体积门禁（`.github/workflows/pull-request-test.yml`） | **领先** |
| 渲染端单元 & 组件 | Vitest + Testing Library | 全仓 774 个测试/bench 文件（渲染端占 681 个，含 383 个 RTL，仅 29 个用 `user-event`，118 个含 IPC mock），但覆盖极度偏科 | 数量多但偏科 |
| 真浏览器组件测试 | Vitest Browser Mode / Storybook | 仅 `memfit-ui` 有独立 WDIO 真 Electron 沙箱页（43 项检查），全仓其他组件无法复用 | 局部亮点、全局缺失 |
| 真实 Electron E2E | Playwright (`_electron`) | WDIO v9 + `@wdio/electron-service` v10（`smoke`、`ipc-startup`、`real-engine`、`recovery`、`web-fuzzer-mcp`），但**未接入主线 PR CI** | 本地极强、缺 PR 门禁 |
| 渲染性能与剖析 | 少数项目做基础 benchmark | Vitest Bench + MITM 流量矩阵 + Long Task / CDP Renderer Trace + A/B 回归对比 CLI | **大幅领先** |
| Vitest 进程隔离 | Node 与 jsdom/Browser 分 project | 根 `vitest.config.ts` 混跑 `jsdom`（55 个纯 Node 测试被迫手写指令），且与 `app/renderer/src/main/vitest.config.mts` 双配置漂移 | **待拆分（P0）** |
| 视觉回归 / 无障碍 / 前端堆泄漏 | `toMatchScreenshot` / `axe-core` / CDP Heap | 仅保存截图供人工审阅无自动 diff；`axe` 用例为 0；`heap-profile` 测 Go 引擎，缺渲染进程 JS Heap/监听器泄漏巡检 | 缺失 |
| 覆盖率与 Mock 体系 | 覆盖率上报/门禁 + 统一 Mock/MSW | `vitest.config.ts` 配了 `v8` coverage 但无脚本/CI 上报；全局 `window.yakitBridge` 为空 Proxy，无 MSW | 偏弱 |

---

## 3. 阶段一（P0）：Vitest 拆分 Electron 与渲染端实施蓝图

### 3.1 现状痛点

1. **环境混跑**：根目录 `vitest.config.ts` 将 `app/main/**`、`e2e/**` 和 `app/renderer/src/main/src/**` 混在一个默认 `environment: 'jsdom'` 的配置中，强制加载渲染端 `setupVitest.ts`、CSS/Monaco/i18n stub。
   - 扫描确认：`app/main` 与 `e2e` 下共 **89** 个测试文件没有任何 DOM 依赖，但有 **55** 个被迫在顶部手写 `// @vitest-environment node`。
2. **双配置漂移**：根目录 `vitest.config.ts` 与渲染端 `app/renderer/src/main/vitest.config.mts` 各自维护了一套不同的 `plugins`、`alias`、`css` 处理、`nodePolyfills` 与 `include/exclude`，容易出现“渲染端目录过、根目录 CI 挂”或反之。

### 3.2 目标架构（彻底解耦 + 单一真相源）

| 配置文件 | 负责范围 | 运行环境 | 依赖与 Setup |
| :--- | :--- | :--- | :--- |
| `vitest.electron.config.ts`（**新增**） | `app/main/**/__test__/**`、`e2e/**/__test__/**` | 纯 `node` | **零渲染端依赖**，不加载 `setupVitest.ts`、React、CSS、Monaco 或 i18n alias |
| `app/renderer/src/main/vitest.config.mts`（**升级为唯一渲染端配置**） | `app/renderer/src/main/src/**`（含 `engineLinkStartup`） | `jsdom`（后续可在此直接扩展 Vitest Browser Mode） | 合并根配置现有的 `stub-style-modules`、`resolve-at-monorepo`、i18n/Monaco/bridge stub、`setupVitest.ts`、JUnit & v8 coverage 与图标迁移排除项 |
| `vitest.config.ts`（**精简为聚合入口**） | 通过 Vitest 4 `test.projects` 聚合上面两份配置 | 各自隔离 | 保留 `yarn test:vitest <任意路径>` 的向下兼容 |

> 注：现有的 3 个专项脚本配置（`scripts/engine-startup/vitest.config.mts`、`scripts/icon-migration/vitest.config.mts`、`scripts/release/vitest.config.mjs`）均已独立为 `node` 环境，**保持不动**。

推荐根目录 `vitest.config.ts` 示意：

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      './vitest.electron.config.ts',
      './app/renderer/src/main/vitest.config.mts',
    ],
  },
})
```

### 3.3 完整改造文件清单

| 文件路径 | 动作 | 具体改造要点 |
| :--- | :--- | :--- |
| `vitest.electron.config.ts` | 新增 | 专管 `app/main/**/__test__/**/*.test.{ts,tsx,js,jsx}`（含 `.spec`）与 `e2e/**/__test__/**/*.test.{ts,js,mjs}`（含 `.spec`）；`environment: 'node'`、`globals: true`；零渲染端 stub |
| `app/renderer/src/main/vitest.config.mts` | 升级 | 作为渲染端唯一配置，完整迁入根配置中的 `stub-style-modules`、`resolve-at-monorepo`（兼容 `engineLinkStartup` 的 `@/` 解析）、`i18next-resources-to-backend`、`@/i18n/i18n`、`@/services/electronBridge`、Monaco 正则 stub、React 19 shim alias、`setupVitest.ts`、JUnit reporter、`v8` coverage 与 3 个图标迁移测试排除项 |
| `vitest.config.ts` | 精简 | 改为 Vitest 4 `test.projects` 聚合上面两份配置，删除重复 plugins/alias/include |
| `package.json` | 修改 | 新增 `test:electron` 与 `test:renderer`；将 `test:e2e:preflight`、`test:e2e:fixture`、`test:electron-build` 改走 `--config vitest.electron.config.ts`（去掉临时 `--environment node`） |
| `scripts/ci-select-vitest-tests.js` | 修改 | 增量选测输出从单一 `tests` 拆分为 `electron_tests` 与 `renderer_tests` |
| `e2e/fixtures/__test__/ci-vitest-selection.test.mjs` | 同步更新 | 对齐双路选测输出结构与边界用例断言 |
| `.github/workflows/pull-request-test.yml` | 修改 | 将单一 `ci-vitest` 拆成并行的 `ci-vitest-electron` 和 `ci-vitest-renderer` 两个 job，并同步更新 `ci-pr-summary` 汇总映射与 `scripts/ci-render-pr-summary.js`（如涉及） |
| `.github/workflows/memfit-ui-regression.yml` | 修改 | 在 `pull_request.paths` 中补充 `app/renderer/src/main/vitest.config.mts` |
| `app/main` / `e2e` 下 55 个测试文件 | 可选清理 | 拆完后顶部 `// @vitest-environment node` 可按需移除，非阻断项 |

推荐 `package.json` 脚本示意：

```json
"test:vitest": "vitest",
"test:electron": "vitest run --config vitest.electron.config.ts",
"test:renderer": "vitest run --config app/renderer/src/main/vitest.config.mts",
"test:e2e:preflight": "vitest run --config vitest.electron.config.ts app/main/__test__/e2eEnvironment.test.js e2e/fixtures/__test__ e2e/reporters/__test__",
"test:e2e:fixture": "vitest run --config vitest.electron.config.ts e2e/fixtures/__test__/yak-engine-fixture.test.js",
"test:electron-build": "vitest run --config vitest.electron.config.ts e2e/fixtures/__test__/electron-build.test.mjs e2e/fixtures/__test__/cli-build.test.mjs --maxWorkers=1"
```

### 3.4 Vitest 拆分验收命令

```bash
yarn test:electron
yarn test:renderer
yarn test:vitest app/main/__test__/ipc.test.js --run
yarn test:vitest app/renderer/src/main/src/utils/__test__ --run
yarn ci:electron
yarn test:memfit-ui
yarn test:vitest e2e/fixtures/__test__/ci-vitest-selection.test.mjs --run
```

---

## 4. 阶段二：渲染端全量源码扫描盘点（2,213 个非测试源码文件）

### 4.1 分类判定规则（供后续脚本复跑一致）

- **已有测试覆盖（`ALREADY_TESTED`）**：
  - `DIRECT`：同目录（或同级 `__test__/`、`__tests__/`）存在同名 `*.test.*` / `*.spec.*` / `*.bench.*`。
  - `INDIRECT`：无同名测试，但被任一测试文件通过相对路径、`@/` 或 `@renderer/` `import`。
- **C 类 · 无需单测/跳过（`C_SKIP`）**：
  - `C6_第三方打包产物(alibaba)`：`alibaba/` 下全部 vendored 构建产物。
  - `C1_纯类型定义`：`.d.ts` 或仅含 `interface` / `type` / `enum`。
  - `C2_纯导出入口`：纯 re-export barrel 文件。
  - `C3_自动生成/Proto`：`*_pb.(ts|js)`、proto/generated 文件。
  - `C4_测试脚手架/Shim`：`setupVitest.ts`、`/shims/`、`Stub.ts`。
  - `C5_纯常量/配置/图标映射`：无 `function` / `=>` / `class` 的纯静态数据或映射表。
- **B 类 · 需先拆分再测（`B_SPLIT_FIRST`）**：未测试且非 C 类，命中任一条件即归入：
  - 行数 `>= 350`；或含 JSX 且行数 `>= 200` 且（IPC 引用 `>= 3` 或 `useEffect/useLayoutEffect >= 4`）；或含 JSX 且重型控件引用 `>= 2` 且行数 `>= 150`；或不含 JSX 且行数 `>= 300` 且 IPC 引用 `>= 4`；或 React Hook 调用 `>= 12`。
  - 细分：`B1_重型控件+业务混写`、`B2_UI与IPC/gRPC强耦合`、`B3_超大组件/Hook密集`、`B4_大体积副作用Hook/Service`。
- **A 类 · 可直接写测试（`A_DIRECT_TESTABLE`）**：其余未测试业务代码：
  - `A1_纯逻辑/工具/解析`：无 JSX、无 IPC、无重型控件。
  - `A2_轻量Hook/Store/IPC封装`：无 JSX，含轻量 IPC 或重型引用。
  - `A3_低耦合展示组件`：含 JSX，无 IPC、无重型控件。
  - `A4_中等耦合组件(Mock Bridge可测)`：含 JSX，含少量 IPC 或重型引用。
- **超级巨石标签（`isSuperMonolith`）**：非 `alibaba`、非 `C_SKIP` 且行数 `>= 1000`（即使已直接/间接覆盖也单独预警）。

### 4.2 全量分类与子分类汇总

| 类别 | 文件数 | 占比 | 说明 |
| :--- | ---: | ---: | :--- |
| **已有测试覆盖** | **786** | 35.5% | 直接测试 `480` · 仅间接引用 `306` |
| **A 类 · 可直接写测试** | **617** | 27.9% | 零拆分成本，可按批直接补 Vitest 用例 |
| **B 类 · 需先拆分再测** | **297** | 13.4% | 建议先按 B1~B4 模式抽离纯逻辑/边界，再写单测 |
| **C 类 · 无需单测/跳过** | **513** | 23.2% | 自研类型/静态 `424` · `alibaba/` `89` |
| **合计（非测试源码）** | **2213** | 100.0% | 另有 **84** 个超级巨石（≥1,000 行） |

子分类计数明细：

| 子分类 | 文件数 |
| :--- | ---: |
| `已存在直接测试` | 480 |
| `C1_纯类型定义` | 353 |
| `A3_低耦合展示组件` | 312 |
| `仅被间接引用` | 306 |
| `B2_UI与IPC/gRPC强耦合` | 145 |
| `A4_中等耦合组件(Mock Bridge可测)` | 136 |
| `A1_纯逻辑/工具/解析` | 113 |
| `C6_第三方打包产物(alibaba)` | 89 |
| `B3_超大组件/Hook密集` | 88 |
| `C5_纯常量/配置/图标映射` | 64 |
| `A2_轻量Hook/Store/IPC封装` | 56 |
| `B1_重型控件+业务混写` | 51 |
| `B4_大体积副作用Hook/Service` | 13 |
| `C2_纯导出入口` | 5 |
| `C4_测试脚手架/Shim` | 2 |

### 4.3 按顶层目录分布

| 顶层目录 | 总文件 | 已有测试（直/间） | A 直接测 | B 先拆后测 | C 跳过 | 最大行数 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `pages` | 1367 | 521 (324/197) | 366 | 225 | 255 | 7649 |
| `components` | 396 | 146 (97/49) | 141 | 52 | 57 | 3839 |
| `utils` | 145 | 49 (27/22) | 51 | 9 | 36 | 1504 |
| `alibaba` | 89 | 0 (0/0) | 0 | 0 | 89 | 2728 |
| `engineLinkStartup` | 40 | 19 (13/6) | 9 | 3 | 9 | 1363 |
| `store` | 30 | 16 (7/9) | 14 | 0 | 0 | 981 |
| `hook` | 29 | 6 (3/3) | 13 | 5 | 5 | 932 |
| `defaultConstants` | 24 | 4 (0/4) | 1 | 0 | 19 | 2592 |
| `enums` | 22 | 7 (0/7) | 0 | 0 | 15 | 145 |
| `auxWindow` | 20 | 2 (1/1) | 13 | 1 | 4 | 144 |
| `demoComponents` | 9 | 0 (0/0) | 3 | 1 | 5 | 219 |
| `models` | 6 | 0 (0/0) | 1 | 0 | 5 | 88 |
| `services` | 6 | 3 (0/3) | 2 | 0 | 1 | 3004 |
| `i18n` | 5 | 3 (1/2) | 1 | 0 | 1 | 229 |
| `(root)` | 5 | 1 (0/1) | 1 | 0 | 3 | 172 |
| `routes` | 5 | 1 (0/1) | 1 | 0 | 3 | 2485 |
| `types` | 4 | 0 (0/0) | 0 | 0 | 4 | 1222 |
| `apiUtils` | 3 | 2 (2/0) | 0 | 0 | 1 | 280 |
| `reportExport` | 3 | 3 (3/0) | 0 | 0 | 0 | 375 |
| `constants` | 2 | 1 (0/1) | 0 | 0 | 1 | 69 |
| `newApp` | 2 | 1 (1/0) | 0 | 1 | 0 | 336 |
| `theme` | 1 | 1 (1/0) | 0 | 0 | 0 | 130 |

### 4.4 未测业务数（A+B）Top 35 模块分布（不含 alibaba）

| 模块 | 总文件 | 已有测试（直/间） | A 直接测 | B 先拆后测 | C 跳过 | 最大行数 | 巨石数 | 业务测试率 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `pages/ai-agent` | 469 | 235 (146/89) | 123 | 18 | 93 | 1101 | 2 | 62.5% |
| `utils` | 145 | 49 (27/22) | 51 | 9 | 36 | 1504 | 2 | 45.0% |
| `components/yakitUI` | 110 | 34 (15/19) | 34 | 11 | 31 | 2004 | 3 | 43.0% |
| `pages/fuzzer` | 77 | 25 (22/3) | 24 | 18 | 10 | 6018 | 6 | 37.3% |
| `components/MilkdownEditor` | 38 | 3 (1/2) | 23 | 9 | 3 | 586 | 0 | 8.6% |
| `pages/ai-re-act` | 135 | 94 (39/55) | 27 | 2 | 12 | 2747 | 2 | 76.4% |
| `pages/pluginHub` | 32 | 0 (0/0) | 9 | 18 | 5 | 1555 | 2 | 0.0% |
| `pages/plugins` | 44 | 2 (0/2) | 12 | 15 | 15 | 1995 | 5 | 6.9% |
| `pages/KnowledgeBase` | 32 | 3 (2/1) | 13 | 14 | 2 | 1063 | 1 | 10.0% |
| `components/playground` | 34 | 2 (2/0) | 14 | 11 | 7 | 933 | 0 | 7.4% |
| `pages/yakRunner` | 43 | 10 (5/5) | 14 | 7 | 12 | 1594 | 4 | 32.3% |
| `pages/mitm` | 52 | 24 (15/9) | 9 | 11 | 8 | 1714 | 7 | 54.5% |
| `components/HTTPFlowTable` | 51 | 25 (15/10) | 16 | 4 | 6 | 3839 | 3 | 55.6% |
| `pages/yakRunnerAuditCode` | 39 | 8 (6/2) | 12 | 7 | 12 | 3283 | 4 | 29.6% |
| `pages/irifyAiCodeAudit` | 31 | 5 (3/2) | 14 | 5 | 7 | 1694 | 2 | 20.8% |
| `hook` | 29 | 6 (3/3) | 13 | 5 | 5 | 932 | 0 | 25.0% |
| `pages/notepadManage` | 26 | 2 (2/0) | 5 | 9 | 10 | 575 | 0 | 12.5% |
| `auxWindow` | 20 | 2 (1/1) | 13 | 1 | 4 | 144 | 0 | 12.5% |
| `store` | 30 | 16 (7/9) | 14 | 0 | 0 | 981 | 0 | 53.3% |
| `components` | 24 | 11 (7/4) | 10 | 3 | 0 | 2365 | 2 | 45.8% |
| `pages/yakJavaDecompiler` | 20 | 0 (0/0) | 7 | 5 | 8 | 1022 | 1 | 0.0% |
| `engineLinkStartup` | 40 | 19 (13/6) | 9 | 3 | 9 | 1363 | 1 | 61.3% |
| `pages/webShell` | 13 | 0 (0/0) | 4 | 7 | 2 | 582 | 0 | 0.0% |
| `components/layout` | 31 | 19 (17/2) | 6 | 5 | 1 | 3580 | 3 | 63.3% |
| `pages/layout` | 42 | 27 (17/10) | 6 | 4 | 5 | 7649 | 2 | 73.0% |
| `pages/pluginEditor` | 13 | 1 (1/0) | 3 | 6 | 3 | 1123 | 1 | 10.0% |
| `pages/robotControl` | 10 | 1 (1/0) | 8 | 1 | 0 | 682 | 0 | 10.0% |
| `pages/securityTool` | 11 | 0 (0/0) | 3 | 5 | 3 | 1278 | 1 | 0.0% |
| `pages/yakitStore` | 8 | 0 (0/0) | 5 | 3 | 0 | 708 | 0 | 0.0% |
| `pages/assetViewer` | 19 | 10 (9/1) | 2 | 4 | 3 | 975 | 0 | 62.5% |
| `components/configNetwork` | 8 | 2 (2/0) | 3 | 3 | 0 | 1628 | 2 | 25.0% |
| `pages/invoker` | 15 | 1 (0/1) | 3 | 3 | 8 | 460 | 0 | 14.3% |
| `pages/yakRunnerAuditHole` | 10 | 0 (0/0) | 3 | 3 | 4 | 1832 | 1 | 0.0% |
| `pages/yakRunnerCodeScan` | 7 | 0 (0/0) | 3 | 3 | 1 | 2957 | 1 | 0.0% |
| `pages/payloadManager` | 5 | 0 (0/0) | 1 | 4 | 0 | 4598 | 1 | 0.0% |

---

## 5. 阶段三（P1）：A 类可直接创建测试用例清单（617 个）

> 推荐从**公共基础设施**开始（无 UI 重度耦合、复用面广、单测稳定性高），再逐步覆盖高频业务模块的 A3/A4 组件。

### 5.1 `store/` 全部未测文件（14 个，全部短小精悍，建议一次性补齐）

| 路径（相对 `app/renderer/src/main/src/`） | 行数 | 子分类 | 判定原因 |
| :--- | ---: | :--- | :--- |
| `store/aiSystemStream.ts` | 59 | A1_纯逻辑/工具/解析 | 纯TS/JS逻辑无DOM/IPC |
| `store/tabSubscribe.ts` | 54 | A3_低耦合展示组件 | 无IPC与重型控件耦合 |
| `store/binaryDisplayEnabled.ts` | 53 | A1_纯逻辑/工具/解析 | 纯TS/JS逻辑无DOM/IPC |
| `store/performanceSampling.tsx` | 51 | A3_低耦合展示组件 | 无IPC与重型控件耦合 |
| `store/keepSearchName.ts` | 47 | A1_纯逻辑/工具/解析 | 纯TS/JS逻辑无DOM/IPC |
| `store/yakMcpStream.ts` | 47 | A1_纯逻辑/工具/解析 | 纯TS/JS逻辑无DOM/IPC |
| `store/editorFontSize.ts` | 46 | A3_低耦合展示组件 | 无IPC与重型控件耦合 |
| `store/runNode.tsx` | 45 | A3_低耦合展示组件 | 无IPC与重型控件耦合 |
| `store/editorShowLineBreaks.ts` | 44 | A3_低耦合展示组件 | 无IPC与重型控件耦合 |
| `store/screenRecorder.ts` | 37 | A3_低耦合展示组件 | 无IPC与重型控件耦合 |
| `store/editorActionBar.ts` | 34 | A1_纯逻辑/工具/解析 | 纯TS/JS逻辑无DOM/IPC |
| `store/mitmState.ts` | 34 | A3_低耦合展示组件 | 无IPC与重型控件耦合 |
| `store/publicMenu.tsx` | 29 | A3_低耦合展示组件 | 无IPC与重型控件耦合 |
| `store/editorState.ts` | 20 | A3_低耦合展示组件 | 无IPC与重型控件耦合 |

### 5.2 `utils/globalShortcutKey/` 全部未测文件（16 个，整套纯逻辑）

| 路径 | 行数 | 子分类 |
| :--- | ---: | :--- |
| `utils/globalShortcutKey/events/pageMaps.ts` | 199 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/keyMaps.ts` | 157 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/global.ts` | 138 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/multiple/yakitMultiple.ts` | 129 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/page/yakRunnerAiCodeAudit.ts` | 100 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/page/yakRunner.ts` | 97 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/shortcutKeyCore.ts` | 95 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/page/yakRunnerAuditCode.ts` | 93 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/page/mitm.ts` | 72 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/page/chatCS.ts` | 66 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/page/httpFuzzer.ts` | 66 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/page/hotPatchManagement.ts` | 57 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/page/pluginHub.ts` | 54 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/useShortcutKeyTrigger.ts` | 24 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/events/page/yakEditorPageShortcut.ts` | 13 | A1_纯逻辑/工具/解析 |
| `utils/globalShortcutKey/shortcutKeyFocusHook/hooks/useDispatcher.ts` | 8 | A1_纯逻辑/工具/解析 |

### 5.3 `services/` 与 `i18n/` 未测 A 类文件（3 个）

| 路径 | 行数 | 子分类 |
| :--- | ---: | :--- |
| `i18n/namespaces.ts` | 78 | A1_纯逻辑/工具/解析 |
| `services/yakChat.ts` | 173 | A1_纯逻辑/工具/解析 |
| `services/yakitBridge.ts` | 3 | A2_轻量Hook/Store/IPC封装 |

### 5.4 `hook/` 全部轻量未测 Hook（13 个）

| 路径 | 行数 | IPC | Hook | 子分类 |
| :--- | ---: | ---: | ---: | :--- |
| `hook/useResultEmpty/SearchEmpty.ts` | 162 | 0 | 2 | A1_纯逻辑/工具/解析 |
| `hook/useLogger/useLogger.ts` | 117 | 4 | 9 | A2_轻量Hook/Store/IPC封装 |
| `hook/useUploadOSS/useUploadOSS.ts` | 97 | 10 | 2 | A2_轻量Hook/Store/IPC封装 |
| `hook/useRafPolling/useRafPolling.ts` | 94 | 0 | 7 | A3_低耦合展示组件 |
| `hook/useDownloadUrlToLocal/useDownloadUrlToLocal.ts` | 80 | 10 | 2 | A2_轻量Hook/Store/IPC封装 |
| `hook/useAdmin.ts` | 50 | 0 | 4 | A3_低耦合展示组件 |
| `hook/useAiChatLog/useAiChatLog.ts.ts` | 44 | 8 | 5 | A2_轻量Hook/Store/IPC封装 |
| `hook/useGetSetState.ts` | 42 | 0 | 4 | A3_低耦合展示组件 |
| `hook/useThrottleState/index.ts` | 38 | 0 | 4 | A3_低耦合展示组件 |
| `hook/useGetColorsByTheme/index.ts` | 14 | 0 | 2 | A1_纯逻辑/工具/解析 |
| `hook/useHoldGRPCStream/constant.ts` | 14 | 0 | 0 | A1_纯逻辑/工具/解析 |
| `hook/useCompare/useCompare.ts` | 11 | 0 | 2 | A1_纯逻辑/工具/解析 |
| `hook/useThrottleState/utils.ts` | 2 | 0 | 0 | A1_纯逻辑/工具/解析 |

### 5.5 `engineLinkStartup/` 全部未测 A 类文件（9 个）

| 路径 | 行数 | IPC | Hook | 子分类 |
| :--- | ---: | ---: | ---: | :--- |
| `engineLinkStartup/pages/StartupPage/components/QuestionModal/index.tsx` | 184 | 5 | 11 | A4_中等耦合组件(Mock Bridge可测) |
| `engineLinkStartup/pages/StartupPage/components/AgreementContentModal/index.tsx` | 114 | 0 | 6 | A4_中等耦合组件(Mock Bridge可测) |
| `engineLinkStartup/pages/StartupPage/components/MoreYaklangVersion/index.tsx` | 100 | 0 | 8 | A3_低耦合展示组件 |
| `engineLinkStartup/components/Editor/index.tsx` | 82 | 0 | 5 | A4_中等耦合组件(Mock Bridge可测) |
| `engineLinkStartup/App.tsx` | 45 | 0 | 5 | A3_低耦合展示组件 |
| `engineLinkStartup/i18n/localeLoader.ts` | 30 | 0 | 0 | A1_纯逻辑/工具/解析 |
| `engineLinkStartup/hooks/useYakitStatus.ts` | 20 | 0 | 0 | A3_低耦合展示组件 |
| `engineLinkStartup/i18n/lang.ts` | 7 | 0 | 0 | A1_纯逻辑/工具/解析 |
| `engineLinkStartup/utils/openWebsite.tsx` | 6 | 0 | 0 | A3_低耦合展示组件 |

### 5.6 `utils/` 其余高价值未测纯工具 Top 20

| 路径 | 行数 | IPC | 重型 | 子分类 |
| :--- | ---: | ---: | ---: | :--- |
| `utils/monacoSpec/yakCompletionHint.ts` | 322 | 0 | 1 | A2_轻量Hook/Store/IPC封装 |
| `utils/monacoSpec/syntaxflowEditor.ts` | 247 | 0 | 1 | A2_轻量Hook/Store/IPC封装 |
| `utils/ConfigYaklangEnvironment.tsx` | 225 | 1 | 0 | A4_中等耦合组件(Mock Bridge可测) |
| `utils/monacoSpec/spaceengine.ts` | 216 | 0 | 2 | A2_轻量Hook/Store/IPC封装 |
| `utils/pluginUsageCache.ts` | 186 | 5 | 0 | A4_中等耦合组件(Mock Bridge可测) |
| `utils/antdCompat.ts` | 171 | 0 | 0 | A3_低耦合展示组件 |
| `utils/imControl.ts` | 167 | 13 | 0 | A4_中等耦合组件(Mock Bridge可测) |
| `utils/showByCursor.tsx` | 160 | 0 | 0 | A3_低耦合展示组件 |
| `utils/ConfigEngineProxy.tsx` | 130 | 1 | 0 | A4_中等耦合组件(Mock Bridge可测) |
| `utils/ConfigPcapPermission.tsx` | 130 | 1 | 0 | A4_中等耦合组件(Mock Bridge可测) |
| `utils/login.tsx` | 114 | 1 | 0 | A4_中等耦合组件(Mock Bridge可测) |
| `utils/monacoSpec/syntaxflowLanguage.ts` | 113 | 3 | 2 | A2_轻量Hook/Store/IPC封装 |
| `utils/editorMarkers.tsx` | 94 | 0 | 1 | A4_中等耦合组件(Mock Bridge可测) |
| `utils/timeRange.tsx` | 94 | 0 | 0 | A3_低耦合展示组件 |
| `utils/SelectItem/index.tsx` | 93 | 4 | 0 | A4_中等耦合组件(Mock Bridge可测) |
| `utils/template/issues.ts` | 68 | 0 | 0 | A1_纯逻辑/工具/解析 |
| `utils/webSocket/webSocket.tsx` | 59 | 1 | 0 | A4_中等耦合组件(Mock Bridge可测) |
| `utils/deleteTool.tsx` | 56 | 0 | 0 | A3_低耦合展示组件 |
| `utils/visitorsStatistics.tsx` | 54 | 1 | 0 | A4_中等耦合组件(Mock Bridge可测) |
| `utils/xtermUtils.ts` | 51 | 0 | 22 | A2_轻量Hook/Store/IPC封装 |

### 5.7 各业务模块 A3/A4 可直接测组件 Top 20

| 模块 | A3 低耦合展示 | A4 中等耦合(Mock Bridge) | 合计 |
| :--- | ---: | ---: | ---: |
| `pages/ai-agent` | 77 | 24 | 101 |
| `components/yakitUI` | 26 | 2 | 28 |
| `utils` | 8 | 12 | 20 |
| `pages/ai-re-act` | 15 | 4 | 19 |
| `pages/fuzzer` | 15 | 3 | 18 |
| `components/playground` | 4 | 10 | 14 |
| `components/HTTPFlowTable` | 11 | 3 | 14 |
| `pages/KnowledgeBase` | 8 | 4 | 12 |
| `pages/plugins` | 8 | 2 | 10 |
| `store` | 9 | 0 | 9 |
| `components` | 6 | 3 | 9 |
| `pages/pluginHub` | 5 | 3 | 8 |
| `pages/yakRunner` | 4 | 4 | 8 |
| `pages/irifyAiCodeAudit` | 6 | 2 | 8 |
| `auxWindow` | 3 | 5 | 8 |
| `engineLinkStartup` | 4 | 3 | 7 |
| `pages/robotControl` | 7 | 0 | 7 |
| `components/MilkdownEditor` | 1 | 5 | 6 |
| `pages/mitm` | 3 | 3 | 6 |
| `components/layout` | 2 | 3 | 5 |

### 5.8 A 类测试写法约定

- **文件位置**：业务文件同目录 `__test__/<stem>.test.ts` 或 `.tsx`（必须匹配 `scripts/ci-select-vitest-tests.js`）。
- **组件交互**：优先使用 `@testing-library/react` + `@testing-library/user-event`（面向 Role/Label/文本断言，避免测内部实现细节）。
- **IPC / Bridge Mock**：优先复用 `app/renderer/src/main/src/setupVitest.ts` 提供的 `window.yakitBridge` stub；需要校验调用参数或模拟异常时用 `vi.spyOn` / `vi.mock`。
- **定时器与异步**：统一用 `vi.useFakeTimers()`（`afterEach` 恢复 `vi.useRealTimers()`），不要使用真实 `sleep`。
- **纯函数覆盖**：聚焦边界输入（空值、非法字符、极值、重复项、多版本 edition 开关）与错误分支。

---

## 6. 阶段四（P2）：B 类先拆后测 4 种模式与重点清单（297 个）

### 6.1 四种标准拆分模式

| 模式 | 文件数 | 问题特征 | 拆分刀法 | 拆后测什么 |
| :--- | ---: | :--- | :--- | :--- |
| **B1 · 重型控件+业务混写** | 51 | Monaco / CodeMirror / Xterm / ECharts / 虚拟表 与统计聚合、查询构建、补全规则混写 | 将 ECharts `option` 生成器、统计聚合、查询构造、词法/补全纯计算抽到 `*.helpers.ts`，控件挂载壳留薄 | 纯函数高覆盖 Vitest 单测；控件真实渲染/滚动/布局交给 E2E 或后续 Browser Mode |
| **B2 · UI 与 IPC/gRPC 强耦合** | 145 | 超大页面直调 `ipcRenderer` / `yakitBridge` / gRPC，同时塞入数十个 `useState`/`useEffect` | 四刀法：① 参数校验/筛选映射 → `*.utils.ts`；② IPC/gRPC → 可注入 `*.service.ts`；③ 弹窗/步骤/Tab 状态机 → `useXxxController.ts`；④ 表单/卡片 → 受控子组件 | 纯转换单测 + Adapter 错误/重试单测 + `renderHook` 状态机测试 + 子组件 RTL 交互测试 |
| **B3 · 超大组件/Hook 密集** | 88 | 无强 IPC 或重型控件，但行数 ≥ 350 或 Hook ≥ 12，职责过多 | 按视觉/业务区块拆出受控子组件，表单校验和数据结构变换外提纯函数 | 校验纯单测 + 受控子组件 RTL + `userEvent` 交互断言 |
| **B4 · 大体积副作用 Hook/Service** | 13 | 流式订阅、批处理合帧、节流调度、导出/提取与 React 生命周期或文件 IO 纠缠 | 把缓冲队列、批处理合帧、节流/重试状态机、格式转换抽成纯类/纯函数，Hook 只做订阅与清理 | 配合 `vi.useFakeTimers()` 确定性测乱序、背压、超时、取消订阅与清理 |

### 6.2 B 类未测 Top 30 最大文件明细

| 路径 | 行数 | 子分类 | IPC | 重型控件 | Hook |
| :--- | ---: | :--- | ---: | ---: | ---: |
| `pages/payloadManager/newPayload.tsx` | 4598 | B2_UI与IPC/gRPC强耦合 | 88 | 0 | 130 |
| `components/yakChat/chatCS.tsx` | 3361 | B2_UI与IPC/gRPC强耦合 | 4 | 0 | 89 |
| `pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx` | 3283 | B2_UI与IPC/gRPC强耦合 | 12 | 0 | 103 |
| `pages/yakRunnerCodeScan/YakRunnerCodeScan.tsx` | 2957 | B2_UI与IPC/gRPC强耦合 | 18 | 0 | 88 |
| `pages/ruleManagement/template.tsx` | 2708 | B2_UI与IPC/gRPC强耦合 | 33 | 1 | 108 |
| `pages/codec/NewCodec.tsx` | 2540 | B2_UI与IPC/gRPC强耦合 | 11 | 0 | 49 |
| `pages/plugins/manage/PluginManage.tsx` | 1995 | B2_UI与IPC/gRPC强耦合 | 13 | 0 | 72 |
| `pages/plugins/funcTemplate.tsx` | 1939 | B2_UI与IPC/gRPC强耦合 | 3 | 1 | 64 |
| `pages/yakRunnerAuditCode/RunnerTabs/RunnerTabs.tsx` | 1841 | B1_重型控件+业务混写 | 14 | 4 | 41 |
| `pages/fingerprintManage/FingerprintManage.tsx` | 1832 | B2_UI与IPC/gRPC强耦合 | 39 | 0 | 64 |
| `pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx` | 1832 | B2_UI与IPC/gRPC强耦合 | 18 | 0 | 55 |
| `pages/hTTPHistoryAnalysis/HTTPHistoryAnalysis.tsx` | 1782 | B1_重型控件+业务混写 | 7 | 2 | 71 |
| `pages/fuzzer/HttpQueryAdvancedConfig/HttpQueryAdvancedConfig.tsx` | 1757 | B1_重型控件+业务混写 | 2 | 2 | 33 |
| `pages/mitm/MITMManual/MITMManual.tsx` | 1714 | B2_UI与IPC/gRPC强耦合 | 24 | 0 | 44 |
| `pages/plugins/utils.ts` | 1698 | B2_UI与IPC/gRPC强耦合 | 32 | 0 | 0 |
| `pages/aiForge/forgeEditor/ForgeEditor.tsx` | 1688 | B1_重型控件+业务混写 | 20 | 12 | 57 |
| `pages/yakRunner/RunnerTabs/RunnerTabs.tsx` | 1594 | B2_UI与IPC/gRPC强耦合 | 12 | 0 | 43 |
| `pages/dataStatistics/DataStatistics.tsx` | 1587 | B1_重型控件+业务混写 | 0 | 49 | 54 |
| `pages/loginOperationMenu/AccountAdminPage.tsx` | 1559 | B3_超大组件/Hook密集 | 0 | 0 | 34 |
| `pages/pluginHub/pluginHubList/HubListLocal.tsx` | 1555 | B2_UI与IPC/gRPC强耦合 | 7 | 0 | 54 |
| `pages/fuzzer/MatcherAndExtractionCard/MatcherAndExtractionCard.tsx` | 1510 | B2_UI与IPC/gRPC强耦合 | 4 | 0 | 28 |
| `pages/pluginHub/pluginHubList/funcTemplate.tsx` | 1480 | B3_超大组件/Hook密集 | 2 | 1 | 36 |
| `pages/customizeMenu/CustomizeMenu.tsx` | 1427 | B2_UI与IPC/gRPC强耦合 | 8 | 0 | 42 |
| `pages/payloadGenerater/NewJavaPayloadPage.tsx` | 1346 | B2_UI与IPC/gRPC强耦合 | 26 | 0 | 36 |
| `pages/yakRunner/FileTree/icon.ts` | 1323 | B4_大体积副作用Hook/Service（注：实为静态图标映射表+极薄辅助逻辑，可忽略拆分） | 0 | 0 | 0 |
| `pages/yakRunner/YakRunner.tsx` | 1320 | B2_UI与IPC/gRPC强耦合 | 15 | 0 | 40 |
| `pages/securityTool/yakPoC/YakPoC.tsx` | 1278 | B3_超大组件/Hook密集 | 0 | 0 | 55 |
| `pages/ruleManagement/RuleManagement.tsx` | 1268 | B2_UI与IPC/gRPC强耦合 | 10 | 0 | 52 |
| `pages/memoryBase/MemoryBase.tsx` | 1221 | B2_UI与IPC/gRPC强耦合 | 10 | 0 | 28 |
| `pages/irifyAiCodeAudit/YakRunnerIrifyAiCodeAudit.tsx` | 1167 | B2_UI与IPC/gRPC强耦合 | 16 | 0 | 30 |

### 6.3 超级巨石预警 Top 15（≥1,000 行，含已直接/间接覆盖文件）

> 这些文件即便当前显示“已测（直接/间接）”，体量依然过大、单测粒度偏粗，后续涉及业务改动时建议顺手按 B1~B4 渐进拆分。

| 路径 | 行数 | 测试状态 | 子分类 | IPC | 重型控件 | Hook |
| :--- | ---: | :--- | :--- | ---: | ---: | ---: |
| `pages/layout/mainOperatorContent/MainOperatorContent.tsx` | 7649 | 直接 | 已存在直接测试 | 25 | 1 | 87 |
| `pages/fuzzer/HTTPFuzzerPage.tsx` | 6018 | 直接 | 已存在直接测试 | 43 | 1 | 202 |
| `pages/payloadManager/newPayload.tsx` | 4598 | 未测 | B2_UI与IPC/gRPC强耦合 | 88 | 0 | 130 |
| `components/HTTPFlowTable/HTTPFlowTable.tsx` | 3839 | 仅间接 | 仅被间接引用 | 20 | 0 | 143 |
| `components/layout/FuncDomain.tsx` | 3580 | 直接 | 已存在直接测试 | 22 | 4 | 104 |
| `pages/fuzzer/FuzzerSequence/FuzzerSequence.tsx` | 3373 | 直接 | 已存在直接测试 | 16 | 0 | 114 |
| `components/yakChat/chatCS.tsx` | 3361 | 未测 | B2_UI与IPC/gRPC强耦合 | 4 | 0 | 89 |
| `pages/risks/YakitRiskTable/YakitRiskTable.tsx` | 3288 | 仅间接 | 仅被间接引用 | 6 | 0 | 65 |
| `pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx` | 3283 | 未测 | B2_UI与IPC/gRPC强耦合 | 12 | 0 | 103 |
| `services/swagger/resposeType.ts` | 3004 | 仅间接 | 仅被间接引用 | 0 | 1 | 0 |
| `pages/hTTPHistoryAnalysis/HTTPHistory/HTTPHistoryFilter.tsx` | 2986 | 直接 | 已存在直接测试 | 12 | 0 | 66 |
| `pages/yakRunnerCodeScan/YakRunnerCodeScan.tsx` | 2957 | 未测 | B2_UI与IPC/gRPC强耦合 | 18 | 0 | 88 |
| `pages/softwareSettings/ProjectManage.tsx` | 2750 | 直接 | 已存在直接测试 | 34 | 0 | 54 |
| `pages/ai-re-act/hooks/ChatMultiSessionController.ts` | 2747 | 仅间接 | 仅被间接引用 | 47 | 0 | 0 |
| `components/TableVirtualResize/TableVirtualResize.tsx` | 2745 | 直接 | 已存在直接测试 | 0 | 13 | 72 |

---

## 7. 接手 Agent 分步执行指引与验收 Checklist

建议严格按**小 PR、可独立验证**的方式推进，不要把 Vitest 拆分、补测和业务重构混在同一个 PR 中：

### Stage 0：Vitest 拆分 Electron 与渲染端（1 个独立 PR）

- [ ] 新增 `vitest.electron.config.ts`（纯 `node`，零渲染端 stub）。
- [ ] 升级 `app/renderer/src/main/vitest.config.mts` 为渲染端唯一配置（完整吸收根配置 plugins/alias/coverage/exclude）。
- [ ] 精简根 `vitest.config.ts` 为 Vitest 4 `test.projects` 聚合入口。
- [ ] 更新 `package.json` 脚本、`scripts/ci-select-vitest-tests.js`、`e2e/fixtures/__test__/ci-vitest-selection.test.mjs`、`.github/workflows/pull-request-test.yml` 及 `memfit-ui-regression.yml`。
- [ ] （可选）移除 `app/main` 与 `e2e` 下不再需要的 `// @vitest-environment node` 注释。
- [ ] 验收：`yarn test:electron`、`yarn test:renderer`、`yarn ci:electron`、`yarn test:memfit-ui` 与单文件 `yarn test:vitest <path> --run` 全部通过。

### Stage 1：A 类公共基础设施补测（建议分 2~3 个小 PR）

- [ ] **Batch 1**：`store/`（14 个）+ `services/yakChat.ts` + `i18n/namespaces.ts`。
- [ ] **Batch 2**：`utils/globalShortcutKey/` 全部未测文件 + `hook/` 轻量未测 Hook（`useRafPolling`、`useGetSetState`、`useAdmin`、`useCompare`、`useLogger` 等）。
- [ ] **Batch 3**：`engineLinkStartup/` 全部未测 A 类文件 + `components/yakitUI/`、`auxWindow/` 等高复用 A3/A4 组件（每批 10~15 个测试文件）。
- [ ] 每批验收：只跑对应目录 Vitest + `yarn ci:tsc` + `yarn ci:eslint`（如改了文件；仅新增测试则重点跑 Vitest 与 `tsc`）。

### Stage 2：B 类按业务模块渐进「先拆后测」（每次 1 个模块，独立 PR）

- [ ] 优先推荐切入点：`hook/useHoldGRPCStream` / `useHoldBatchGRPCStream` / `useHttpVirtualTableHook`、`pages/mitm/MITMManual`、`pages/plugins`、`pages/fuzzer`、`pages/payloadManager/newPayload.tsx`。
- [ ] 每次拆分先保持原组件对外接口不变，仅抽出 `*.utils.ts` / `*.helpers.ts` / `*.service.ts` / `useXxxController.ts` 并为其补高覆盖单测。
- [ ] 每批验收：对应模块 Vitest 全绿 + `yarn ci:tsc` + `yarn ci:eslint` + 若涉及启动/Link/核心流程则追加本地 `yarn test:e2e:electron:smoke`（按 `AGENTS.md` 说明执行）。

### Stage 3（后续增强项，按需排期）

- [ ] 将仓库已有的 `yarn test:e2e:electron:smoke` 接入主线 PR CI（可参考 `.github/workflows/memfit-ui-regression.yml` 中的 `xvfb-run` 配置），并增加每日全量 Vitest 定时回归。
- [ ] 在 `app/renderer/src/main/vitest.config.mts` 中按需引入 Vitest Browser Mode（Chromium）覆盖强依赖真实布局/Canvas/虚拟滚动/Monaco 的组件。
- [ ] 引入覆盖率趋势/增量上报、关键视图多主题（亮/暗/IRify 紫）视觉回归以及 6 个发行版的入口裁剪冒烟。
