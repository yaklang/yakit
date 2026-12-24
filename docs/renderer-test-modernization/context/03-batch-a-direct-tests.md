# P1 专题：A 类可直接创建测试用例清单（617 个）

## 1. A 类判定规则

未测试、非 `C_SKIP` 且不命中 `B_SPLIT_FIRST` 阈值（行数 < 350、Hook < 12、无重型控件与业务大面积混写、无深层 UI+IPC 耦合）的文件：

- **A1_纯逻辑/工具/解析**（113 个）：无 JSX、无 IPC、无重型控件。
- **A2_轻量Hook/Store/IPC封装**（56 个）：无 JSX，含轻量 IPC 或重型引用。
- **A3_低耦合展示组件**（312 个）：含 JSX，无 IPC、无重型控件。
- **A4_中等耦合组件(Mock Bridge可测)**（136 个）：含 JSX，含少量 IPC 或重型引用。

> 建议优先推进 **公共基础设施（§2 ~ §6）**，再按业务模块分批补 A3/A4 组件（§8）。全量 617 条明细可在 [../audit-report.html](../audit-report.html) 中筛选并导出 CSV/Markdown。

## 2. `store/` 全部未测文件（14 个，推荐 Batch 1）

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

## 3. `services/` 与 `i18n/` 未测 A 类文件（3 个，推荐 Batch 1）

| 路径 | 行数 | 子分类 |
| :--- | ---: | :--- |
| `i18n/namespaces.ts` | 78 | A1_纯逻辑/工具/解析 |
| `services/yakChat.ts` | 173 | A1_纯逻辑/工具/解析 |
| `services/yakitBridge.ts` | 3 | A2_轻量Hook/Store/IPC封装 |

## 4. `utils/globalShortcutKey/` 全部未测文件（16 个，推荐 Batch 2）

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

## 5. `hook/` 全部轻量未测 Hook（13 个，推荐 Batch 2）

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

## 6. `engineLinkStartup/` 全部未测 A 类文件（9 个，推荐 Batch 3）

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

## 7. `utils/` 其余高价值未测纯工具 Top 20（推荐 Batch 4）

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

## 8. 各业务模块 A3/A4 可直接测组件 Top 20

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

## 9. A 类测试写法规范

- **文件位置**：业务文件同目录 `__test__/<stem>.test.ts` 或 `.tsx`（必须匹配 `scripts/ci-select-vitest-tests.js` 增量选测规则）。
- **组件交互**：优先 `@testing-library/react` + `@testing-library/user-event`（面向 Role/Label/文本断言，避免测内部实现细节）。
- **IPC / Bridge Mock**：优先复用 `app/renderer/src/main/src/setupVitest.ts` 提供的 `window.yakitBridge` stub；需要断言入参或模拟错误时再使用 `vi.spyOn` / `vi.mock`。
- **定时器与异步**：统一用 `vi.useFakeTimers()`（`afterEach` 恢复 `vi.useRealTimers()`），不要使用真实 `sleep`。
- **纯函数边界**：覆盖空值、非法输入、极值、重复项、多发行版（`edition`）开关与异常分支。
- **单批体量**：每个 PR 建议 10~15 个测试文件，跑通对应目录 Vitest + `yarn ci:tsc` 后及时更新 `01-progress-board.md` 与 `06-session-log.md`。
