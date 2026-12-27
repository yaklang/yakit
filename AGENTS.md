# Yakit 项目上下文（Agent 常驻地图）

本文件是**唯一权威入口**：给 AI Agent 的最小必要项目事实与路由。它是一张地图，不是手册——详细步骤一律按需加载，不要在这里堆流程。

规则优先级：当前会话用户指令 > 本文件 > `.agents/skills/*/SKILL.md` > `docs/` 事实文档。所有工具私有配置只写"去哪读"，不复制规则。

## 项目事实

Yakit 是基于 Electron + React + TypeScript 的跨平台桌面安全应用。渲染端用 Vite 8 MPA，包管理器为 Yarn（根目录 `yarn.lock`），要求 Node >= 22.22.0（无 `.nvmrc`）。

| 模块 | 路径 | 说明 |
| --- | --- | --- |
| Electron 主进程 | `app/main/` | 源码 `index.js` → `dist/electron/main/index.js`；窗口、IPC、gRPC |
| 主渲染端 | `app/renderer/src/main/` | Vite 8 MPA 主界面，端口 `3000` |
| Link 渲染端 | `app/renderer/src/main/src/engineLinkStartup/` | 引擎链接启动页源码，产物在 `app/renderer/pages/link`，端口 `5173` |

- 两个入口由**两个独立 Vite 服务**提供（main `vite.config.mts` / link `vite.link.config.mts`）；**两个页面都真正就绪后再启动 Electron**，否则白屏。端口 LISTEN ≠ 首次编译完成。
- 发行版由 CLI 注入 `YAKIT_EDITION`（三端同名同值），**不再**使用 `env-cmd` / `--mode` / `REACT_APP_PLATFORM` / `VITE_PLATFORM`。主进程不区分版本，只加载当前已就绪的渲染端。
- 六版本 `-v`：`yakit` / `yakitEE` / `yakitSE` / `irify` / `irifyEE` / `memfit`（另有 `breachtrace`）。变更涉及版本行为时须确认六版本一致或差异符合预期。

## 常用命令

细节见 `cli/README.md`。本仓库日常用 `yarn cli`；`pnpm cli` / `npm run cli --` / `node ./cli/cli.mjs` 语义相同。

| 命令 | 作用 |
| --- | --- |
| `yarn check-deps` | 启动前检查本地依赖是否与仓库一致 |
| `yarn cli install [electron\|main\|cli]` | 安装依赖（默认根目录 + 主渲染端） |
| `yarn cli start -v <edition> [--main\|--link]` | 启动渲染服务 |
| `yarn cli electron` | 启动 Electron 主进程 |
| `yarn cli dev -v <edition>` | start + 页面检查 + 主进程构建 + electron |
| `yarn cli build -v <edition>` / `yarn cli pack -s <os> -v <edition>` | 生产构建 / 打安装包 |
| `yarn type-check`（在 `app/renderer/src/main`） | 渲染端 TS 检查 |
| `yarn test:vitest <文件...> --run`（仓库根） | 跑选中用例 |
| `yarn ci:tsc` / `ci:eslint` / `ci:electron` / `ci:renderer-boundary` | CI 同款门禁 |
| `yarn i18n:check` | 语言包一致性 |

## 硬约定与容易踩的坑（非标准、代码里推不出来）

- 两处独立依赖：根 `package.json`、`app/renderer/src/main/package.json`，各配独立 `yarn.lock`；Link 与主渲染端共用后者。只改 json 不改 lock 会导致 `yarn check-deps` 不一致。
- `yarn check-deps` 通过 `git diff HEAD -- yarn.lock` 判断，**只能发现工作区未提交的 lock 改动**；刚 `git pull` 拉到别人已提交的新 lock 时会误报"依赖一致"。
- 新增动态注册模块必须更新 `app/main/ipcModules.js` 保持延迟加载；运行资源通过 `runtimePaths.js` 定位并加入构建资源清单。
- 保存主进程 / preload 不自动构建、不自动重启、不重载窗口；关闭 Electron 后重跑 `yarn cli electron`。
- 主进程及 preload 支持 JS / TS 混合：新 TS 严格检查，历史 JS 暂不全面检查（`yarn typecheck:electron`）。发布先 tsc 再 bundle + minify。
- 暗色主题是既有功能，新增硬编码颜色需核对暗色表现；新增 UI 文案走 i18n。
- Yakit 有"字符串路径引用"（lazy import、路由表、菜单/侧边栏配置、注册表），tsc 覆盖不到，改名/移动组件必须 grep。
- 代码风格遵守 `.editorconfig` 与 `.prettierrc.js`：LF、2 空格缩进、无分号、JS/TS 单引号（JSX 属性双引号）、行宽 120、尾逗号、对象大括号内空格 `{ key: value }`、单参数箭头函数加括号 `(x) => x`、JSX 闭合 `>` 换行、文件末尾换行、无行尾空格。
- 精准改动：只改必须改的，不"改善"相邻代码、不重构没问题的代码；风格优先级为**项目显式规范 > 当前文件既有风格 > 个人习惯**。
- 改动前先查影响面，收尾时补上下文：见下方路由表中的 `impact-check`。

## 按需路由表（要做什么，先读哪里）

| 场景 | 读 |
| --- | --- |
| 启动、依赖安装、六版本选择、白屏/编译报错排查 | `.agents/skills/start-dev/SKILL.md` |
| **任何改动动手前**：查引用、契约、影响面、需跑的测试 | `.agents/skills/impact-check/SKILL.md` |
| 提交代码 / commit message | `.agents/skills/commit-msg/SKILL.md` |
| 提 PR / 更新 PR | `.agents/skills/create-pr/SKILL.md` |
| 代码评审（六维 + tsc/vitest 强制验证） | `.agents/skills/code-review/SKILL.md` 与 `references/check-dimensions.md` |
| Electron 主进程工程化 | `docs/electron-main-engineering.md` |
| 渲染端崩溃恢复 | `docs/renderer-crash-recovery.md` |
| E2E 自动化与 Electron 测试 | `docs/electron-e2e-automation-roadmap.md` |
| 发布管线 | `docs/release-pipeline.md` |
| 图标与保留本地图标 | `docs/yakit-ui-icons-retained-local-icons.md` |
| AI 风险资源查询前端 | `docs/ai-risk-resource-query-frontend-guide.md` |
| CI 门禁与选测逻辑 | `.github/workflows/pull-request-test.yml`、`scripts/ci-select-vitest-tests.js` |
| PR 必填字段与上下文门禁 | `.github/PULL_REQUEST_TEMPLATE.md`、`.github/workflows/pr-context-gate.yml` |

## 工作方式

- 需要用户决策时，使用**当前环境可用的交互工具**弹出选项让用户一键选择；没有合适工具则在对话中询问。未收到实际答复不算同意。已有明确授权直接沿用，不重复确认。
- 实现前把任务转成可验证目标，多步任务列出"步骤 → 验证方式"；完成后核验实际状态，不编造命令输出与测试结果。
- 只写能从代码/命令推导之外的上下文，追加式、可判定、带来源；一条过时的规则比没有规则更糟。
