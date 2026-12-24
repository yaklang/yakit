# P0 专题：Vitest 拆分 Electron 与渲染端实施蓝图

## 1. 现状痛点（已实测确认）

1. **环境混跑**：根目录 `vitest.config.ts` 将 `app/main/**`、`e2e/**` 和 `app/renderer/src/main/src/**` 揉在同一个默认 `environment: 'jsdom'` 配置中，强制加载渲染端 `setupVitest.ts`、CSS/Monaco/i18n stub。
   - 扫描结果：`app/main` 与 `e2e` 下共 **89** 个测试文件 **0 个**使用 DOM，但有 **55** 个被迫在顶部手写 `// @vitest-environment node`。
2. **双配置漂移**：根目录 `vitest.config.ts` 与 `app/renderer/src/main/vitest.config.mts` 各自维护了一套不同的 `plugins`、`alias`、`css` 处理、`nodePolyfills` 与 `include/exclude`，容易出现“渲染端目录过、根目录 CI 挂”或反之。

## 2. 目标架构（彻底解耦 + 单一真相源）

| 配置文件 | 负责范围 | 运行环境 | 依赖与 Setup |
| :--- | :--- | :--- | :--- |
| `vitest.electron.config.ts`（**新增**） | `app/main/**/__test__/**`、`e2e/**/__test__/**` | 纯 `node` | **零渲染端依赖**，不加载 `setupVitest.ts`、React、CSS、Monaco 或 i18n alias |
| `app/renderer/src/main/vitest.config.mts`（**升级为唯一渲染端配置**） | `app/renderer/src/main/src/**`（含 `engineLinkStartup`） | `jsdom`（后续可在此直接扩展 Vitest Browser Mode） | 合并根配置现有的 `stub-style-modules`、`resolve-at-monorepo`、i18n/Monaco/bridge stub、`setupVitest.ts`、JUnit & v8 coverage 与图标迁移排除项 |
| `vitest.config.ts`（**精简为聚合入口**） | 通过 Vitest 4 `test.projects` 聚合上面两份配置 | 各自隔离 | 保留 `yarn test:vitest <任意路径>` 的向下兼容 |

> 注：现有的 3 个专项脚本配置（`scripts/engine-startup/vitest.config.mts`、`scripts/icon-migration/vitest.config.mts`、`scripts/release/vitest.config.mjs`）均已独立为 `node` 环境，**保持不动**。

## 3. 配置与脚本样板

根目录 `vitest.config.ts`：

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

根目录 `package.json` 脚本：

```json
"test:vitest": "vitest",
"test:electron": "vitest run --config vitest.electron.config.ts",
"test:renderer": "vitest run --config app/renderer/src/main/vitest.config.mts",
"test:e2e:preflight": "vitest run --config vitest.electron.config.ts app/main/__test__/e2eEnvironment.test.js e2e/fixtures/__test__ e2e/reporters/__test__",
"test:e2e:fixture": "vitest run --config vitest.electron.config.ts e2e/fixtures/__test__/yak-engine-fixture.test.js",
"test:electron-build": "vitest run --config vitest.electron.config.ts e2e/fixtures/__test__/electron-build.test.mjs e2e/fixtures/__test__/cli-build.test.mjs --maxWorkers=1"
```

## 4. 完整改造文件清单

| 文件路径 | 动作 | 具体改造要点 |
| :--- | :--- | :--- |
| `vitest.electron.config.ts` | 新增 | 专管 `app/main/**/__test__/**/*.test.{ts,tsx,js,jsx}`（含 `.spec`）与 `e2e/**/__test__/**/*.test.{ts,js,mjs}`（含 `.spec`）；`environment: 'node'`、`globals: true`；零渲染端 stub |
| `app/renderer/src/main/vitest.config.mts` | 升级 | 作为渲染端唯一配置，完整迁入根配置中的 `stub-style-modules`、`resolve-at-monorepo`（兼容 `engineLinkStartup` 的 `@/` 解析）、`i18next-resources-to-backend`、`@/i18n/i18n`、`@/services/electronBridge`、Monaco 正则 stub、React 19 shim alias、`setupVitest.ts`、JUnit reporter、`v8` coverage 与 3 个图标迁移测试排除项 |
| `vitest.config.ts` | 精简 | 改为 Vitest 4 `test.projects` 聚合上面两份配置，删除重复 plugins/alias/include |
| `package.json` | 修改 | 新增 `test:electron` 与 `test:renderer`；preflight/fixture/electron-build 切到 `--config vitest.electron.config.ts` |
| `scripts/ci-select-vitest-tests.js` | 修改 | 增量选测输出从单一 `tests` 拆分为 `electron_tests` 与 `renderer_tests` |
| `e2e/fixtures/__test__/ci-vitest-selection.test.mjs` | 同步更新 | 对齐双路选测输出结构与边界用例断言 |
| `.github/workflows/pull-request-test.yml` | 修改 | 将单一 `ci-vitest` 拆成并行的 `ci-vitest-electron` 和 `ci-vitest-renderer` 两个 job，并同步更新 `ci-pr-summary` 汇总映射与 `scripts/ci-render-pr-summary.js`（如涉及） |
| `.github/workflows/memfit-ui-regression.yml` | 修改 | 在 `pull_request.paths` 中补充 `app/renderer/src/main/vitest.config.mts` |
| `app/main` / `e2e` 下 55 个测试文件 | 可选清理 | 拆完后顶部 `// @vitest-environment node` 可按需移除，非阻断项 |

## 5. 注意事项与常见坑

- **相对路径基准**：从根目录 `vitest.config.ts` 迁到 `app/renderer/src/main/vitest.config.mts` 后，所有 `path.resolve(__dirname, ...)`、`setupFiles`、`include`/`exclude`、`reportsDirectory` 都要正确相对于新配置文件或通过显式 `root` 对齐（建议保留 `test.root` 或 `reports/junit.xml` 输出路径与 CI 一致）。
- **`engineLinkStartup` 双重 `@/` 解析**：迁移 `resolve-at-monorepo` 时务必保留“若 `importer` 路径包含 `/engineLinkStartup/` 则优先从 `engineLinkStartup/` 解析”的逻辑。
- **嵌套 `node_modules` 下 `vitest` 去重**：保留 `resolve.dedupe: ['vitest']`，确保 `setupVitest.ts` 中 `expect.extend(matchers)` 挂在同一个 `expect` 实例上。
- **先确认现有 CI 契约**：修改 `scripts/ci-select-vitest-tests.js` 输出前，先通读 `scripts/ci-render-pr-summary.js` 与 `e2e/fixtures/__test__/ci-vitest-selection.test.mjs`。

## 6. 验收命令清单

```bash
yarn test:electron
yarn test:renderer
yarn test:vitest app/main/__test__/ipc.test.js --run
yarn test:vitest app/renderer/src/main/src/utils/__test__ --run
yarn ci:electron
yarn test:memfit-ui
yarn test:vitest e2e/fixtures/__test__/ci-vitest-selection.test.mjs --run
```
