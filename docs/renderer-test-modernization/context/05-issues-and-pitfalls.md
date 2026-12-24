# 共享问题点、踩坑记录与架构决策（ADR）

> 所有已知坑点、扫描边界特例与关键决策集中记录在这里。新加入的 Agent 开工前必读；发现新问题请立即追加在底部对应章节。

## 1. 已知问题与踩坑点

| 编号 | 级别 | 问题 / 踩坑描述 | 影响范围 | 应对方式 |
| :--- | :--- | :--- | :--- | :--- |
| PIT-01 | 高 | 根 `vitest.config.ts` 默认 `environment: 'jsdom'` 混跑 Electron/E2E 单测，导致 89 个零 DOM 测试中有 55 个被迫手写 `// @vitest-environment node`，且强制加载渲染端 `setupVitest.ts` | Stage 0 | 通过 `vitest.electron.config.ts`（纯 `node`）彻底剥离 |
| PIT-02 | 高 | 根 `vitest.config.ts` 与 `app/renderer/src/main/vitest.config.mts` 双配置长期漂移（plugins、alias、CSS、nodePolyfills、exclude 不一致） | Stage 0 | 将后者升级为渲染端唯一真相源，根配置仅做 `test.projects` 聚合 |
| PIT-03 | 高 | `scripts/ci-select-vitest-tests.js` 强依赖同目录 `__test__/<stem>.test.*` 命名约定；若把测试集中放到顶层 `tests/` 目录会导致 PR 增量 CI 漏跑 | Stage 1 / 2 | 所有新增单测必须放在业务文件同目录 `__test__/` 下 |
| PIT-04 | 中 | `app/renderer/src/main/src/setupVitest.ts` 把 `window.yakitBridge` 初始化为全局 noop Proxy（全部返回 `undefined`），若测试未显式 spy/mock，容易让“调用了错误方法或参数”的 bug 静默通过 | Stage 1 / 2 | 涉及桥接调用的用例应显式 `vi.spyOn` 或注入 Fake Bridge 并断言入参/返回值 |
| PIT-05 | 中 | 渲染端 Vitest 把 CSS/SCSS/Less 全部 stub 为 `{}`，且 `monaco-editor` 与 `ResizeObserver` 被 stub 掉，导致 `jsdom` 无法验证真实布局、滚动、溢出、Canvas 和编辑器行为 | Stage 2 / 3 | 重型 UI 仅在 Vitest 中测抽出的纯逻辑；真实布局与交互交由 WDIO E2E 或后续 Vitest Browser Mode |
| PIT-06 | 低 | 扫描脚本基于语法正则统计，`pages/yakRunner/FileTree/icon.ts`（1323 行）因含辅助逻辑被误归为 `B4_大体积副作用Hook/Service`，实际主要是静态图标映射表 | Stage 2 | 无需拆解 `icon.ts`，推进 B 类任务时先人工确认文件职责 |
| PIT-07 | 低 | `app/renderer/src/main/src/alibaba/` 下 89 个文件为 vendored 第三方构建产物 | 全量统计 | 已统一归为 `C6_第三方打包产物(alibaba)` 排除，不要为其补测或重构 |
| PIT-08 | 中 | 本地工作区 `reports/` 目录通常存放构建/测试临时产物（含之前生成的 `reports/renderer-test-audit.html`），切勿误 `git add reports/` | Git 提交 | 共享报告统一放在 `docs/renderer-test-modernization/audit-report.html` |
| PIT-09 | 低 | 仓库 `.lintstagedrc.json` 会对提交的 `.js/.mjs/.ts/.json/.md` 自动执行 `prettier --write`；`audit-report.html` 内嵌单行 1MB JSON，已加 `<!-- prettier-ignore -->` 防止误格式化；全部文件强制 LF | 全员 | 新建/修改脚本后保持 LF、2 空格、无分号、单引号；不要删除 `<!-- prettier-ignore -->` |

## 2. 已确认架构决策（ADR）

- **ADR-001**：保持 `WDIO v9 + @wdio/electron-service v10` 作为真实 Electron E2E 框架，不迁至 Playwright（已有深度性能矩阵与 CDP Trace 资产，迁移成本过高）。
- **ADR-002**：采用 Vitest 4 `test.projects` 聚合 `vitest.electron.config.ts` 与 `app/renderer/src/main/vitest.config.mts`；现有 3 个独立脚本配置（`scripts/engine-startup`、`icon-migration`、`release`）保持不动。
- **ADR-003**：本协作目录采用「Markdown 拆分上下文 + 单文件离线 HTML + 可重跑 Node 刷新脚本」三件套，既方便 Agent 按需读取小文件，又方便人类浏览器检索/导出。
- **ADR-004**：不在本需求中顺手清理 `.husky/pre-commit` 的 husky v10 弃用提示，避免扩大 PR 改动面。

## 3. 新增问题点 / ADR 登记模板

```markdown
- **PIT-XX**（高/中/低 | 日期 | 发现者/PR）：简述现象、影响范围、复现方式与当前规避/修复方案。
- **ADR-XXX**（日期 | 决策者/PR）：决策内容、备选方案、选择理由。
```
