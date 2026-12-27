# 隐藏影响点检查表（动手前）

供 `impact-check` 第 2 步逐项使用。内容源自 `.agents/skills/code-review/references/check-dimensions.md` 的六维检查点，前移到改动之前；`code-review` 仍在提 PR 前按原六维复核一次。每项命中都要记录 `文件:行号`，无涉及时写「无」。

## 1. 导出符号与 TS 定义

- 导出的 type / interface / props 增删改 → grep 全仓库使用方逐一核对。
- 必填 ↔ 可选、默认值变化对调用方的影响。
- 新增 `any` / `as` 断言是否掩盖真实类型不匹配。
- tsc 能兜住静态引用，但**动态拼接（字符串路径、对象索引）查不到**，单独列为残余风险。

## 2. 组件引用与字符串路径（tsc 覆盖不到）

- props 定义增删改 → grep `<Component` 与 import，核对新增必填 props 是否所有使用处都传、删除/改名 props 是否残留传参。
- 组件重命名 / 移动 → 检查 lazy import、路由表、菜单 / 侧边栏配置、注册表等**字符串路径引用**，以及 i18n key、图标 / 静态资源路径。
- Yakit 特有：`yakitUI` 系列组件 props 与 `app/renderer/src/main/src/components/yakitUI/` 定义一致。
- CSS 类名增删改 → grep `className` / `classNames(...)` / `styles.xxx` 确认引用同步。

## 3. IPC / 主进程契约

- 涉及 `app/main/` 或 IPC 调用 → 核对 `app/main/ipcModules.js` 动态注册清单与 `runtimePaths.js` 运行资源定位、构建资源清单。
- 主进程 / preload 的 JS↔TS 混合边界、`yarn typecheck:electron` 覆盖范围。
- 保存主进程不自动构建 / 重启，改完需重跑 `yarn cli electron`；E2E 默认运行压缩主进程。
- gRPC / 接口调用的失败分支是否有处理与用户提示，不能静默吞掉。

## 4. 六版本差异

发行版由 CLI 注入 `YAKIT_EDITION`（`yakit` / `yakitEE` / `yakitSE` / `irify` / `irifyEE` / `memfit`）。

- 涉及版本守卫（`isEnterpriseOrSimpleEdition()`、`!isMemfit()`、`irifyHome`、`irifyAiCodeAudit`、企业 token / 远端配置 / `company-default-yakit.db`）时，逐一说明六个版本行为是否一致或差异符合预期。
- Link 渲染端独立 Vite 服务（`5173` / `engine-link.html`）与主渲染端（`3000`）的边界；改端口 / 等待地址 / 窗口匹配会触发 Link 边界 CI。

## 5. i18n / 主题 / UI 行为

- 新增 UI 文案是否走 i18n（对照同目录既有写法），新增 / 删除 key 是否有残留引用；`yarn i18n:check` 可校验语言包一致性。
- 暗色主题：新增硬编码颜色（`#fff`、`#000`、`rgba(...)`、`white`）在暗色下的表现，优先用主题变量；历史 bug 参考「暗色主题下关闭记事本时内容区闪白」。
- 布局健壮性：固定高度 / 宽度在内容变化或窗口缩放时的问题；历史 bug 参考「记事本代码块固定高度不随内容伸缩」。
- 资源清理与竞态：useEffect cleanup 是否清理定时器、事件监听、`ipcRenderer.on`、订阅；连续触发请求是否防重、过期响应是否丢弃。

## 6. 依赖与配置项

- 两处独立依赖：根 `package.json`、`app/renderer/src/main/package.json` 各有 `yarn.lock`；只改 json 不改 lock 会导致 `yarn check-deps` / 安装不一致。
- 新增依赖：是否已有等价能力、体积、license；跨 major 升级必查 breaking change 并 grep 受影响 API；主渲染端 `node >= 22.22.0` 不得被依赖 engines 破坏。
- 配置文件清单：`tsconfig*.json`、vite/vitest、electron-builder、`.github/workflows/`、`scripts/`、`cli/`、`.env*`、`.husky/`、`.lintstagedrc`、package.json 的 `scripts` 段。
- `tsconfig` 的 `strict` / `paths`（`@/*`、`@renderer`、`@engine`、`@app`）/ `include` 变化波及全项目；vite alias / plugin / target 变化影响启动与构建；CI workflow 改动影响 `ci-tsc` / `ci-vitest` / `ci-eslint` 各自 workdir 与触发条件。
- 改动 `scripts/`、`cli/` 或 package.json `scripts` 段时，确认没有破坏既有入口（`yarn cli install` / `start` / `dev`）。

## 7. 门禁映射（改到什么会触发什么）

| 改动 | 已有门禁 |
| --- | --- |
| 渲染端 TS / vite / tsconfig | `ci-tsc-renderer`、`ci-eslint-renderer` |
| Link 边界相关文件 | `ci-link-boundary`（`scripts/check-renderer-boundaries.js` + 构建 Link） |
| i18n 语言包 | `ci-i18n`（`yarn i18n:check`） |
| 图片 / 视频 | `ci-media`（体积检查） |
| 任意源码 | `prepare` 变更列表 → `ci-vitest` 选中用例、`ci-prettier` 变更文件格式 |
| 主进程 / 打包脚本 | `ci-electron`（`yarn ci:electron`） |
| 图标迁移 | `test:icon-migration` / `icon-migration-gate.yml` |
| Memfit UI | `test:memfit-ui*` / `memfit-ui-regression.yml` |

选测规则以 `scripts/ci-select-vitest-tests.js` 为准，不要凭文件名猜"应该不用跑测试"。
