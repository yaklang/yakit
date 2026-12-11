# Code Review 报告：feat(aiAgent): 适配未绑定会话与工作区管理交互（PR #4568）

> 审查范围：base `dfffaf2` … head `5267ed9` 净 diff，45 个文件（+1737 / -597）；验证在 base / head 两个隔离 worktree 双跑。

## 一、Review 结果汇总

| 检查项 | 结果 |
| --- | --- |
| 代码逻辑检查 | ❌ |
| TS 定义检查 | ✅ |
| UI 引用与 Props 检查 | ✅ |
| CSS 样式检查 | ✅ |
| 依赖版本影响检查 | ⏭️ N/A（无 package.json 改动） |
| 配置项影响检查 | ⏭️ N/A（无配置文件改动） |
| TS 验证（tsc） | ✅ 通过（head / base 双跑 `exit=0`） |
| 测试验证（vitest） | ⚠️ 环境异常（全量并发 2 例超时 flaky；单文件复跑双快照均通过） |
| 测试用例缺失检查 | ❌ 缺失 1 处 |

**统计：正确 4 项 / 问题 2 项（P0 0 项 / P1 2 项）/ 警告 5 项**

## 二、明细解释

### ✅ 正确项

- TS 定义检查整体通过：`app/renderer/src/main/src/pages/ai-agent/type/aiChat.d.ts:151`  
  原因结果：`DeleteAISessionFilter`（:151）与 `QueryAISessionRequest.Filter`（:179）新增的 `OnlyUnboundWorkspace` 与 `app/protos/grpc.proto` 字段 6 / 7 对齐，`SessionWorkspaceQueryFilter` 的 Pick 与 `useSessionList` 调用处一致，全项目 tsc 无错误。

- UI 引用与 Props 检查整体通过：`app/renderer/src/main/src/pages/ai-agent/aiWorkspace/AIWorkspaceHeader/CreateWorkspaceModal/SourceFolderField/SourceFolderField.tsx:9`  
  原因结果：9 个新增 i18n key 均有使用方、9 个删除 key 无残留引用，三语言 `yarn i18n:check` 通过；`SourceFolderFieldProps` 的 9 个 props 在 `CreateWorkspaceModal.tsx:183` 全部传入，新 scss 类名与 tsx 双向无孤儿。

- CSS 样式检查整体通过：`app/renderer/src/main/src/pages/ai-agent/aiWorkspace/AIWorkspaceHeader/CreateWorkspaceModal/CreateWorkspaceModal.module.scss:1`  
  原因结果：新增 `.modal/.title/.submit/.form/.field/.fieldLabel` 及 `SourceFolderField.module.scss` 全部被引用，颜色一律使用主题变量、无硬编码白/黑，删除的 `.folder-*` 系列无残留引用，暗色主题兼容。

- TS 验证（tsc）双快照通过：`app/renderer/src/main` 的 `yarn type-check`  
  原因结果：head `5267ed9` 与 base `dfffaf2` 分别在隔离子项目执行完整 `tsc -b`，均 `exit=0`（142s / 141s），非单文件检查、非当前工作目录结果。

### ❌ 问题项

- [P1] `app/renderer/src/main/src/pages/ai-agent/historyChat/engineOnlyUnboundWorkspace.ts:41`  
  原因结果：`current.includes('dev')` 无条件返回 true，低于 `1.4.9-1023` 的 dev 构建（如 `1.4.8-dev`）会被误判支持新字段；旧引擎按 proto3 忽略 `OnlyUnboundWorkspace` 后，`ClearHistoryChatsButton.tsx:208` 清空未绑定空间会退化成 `Source`-only 删除全部本地会话 → 仅当解析后的 base 版本 ≥ 最低版本（或确认为无法解析的纯 dev 串）才视为满足，并同步给查询侧加版本守卫。

- [P1] `app/renderer/src/main/src/pages/ai-agent/historyChat/__test__/engineOnlyUnboundWorkspace.test.ts:13`  
  原因结果：新增纯函数 `yakVersionAtLeast` 只覆盖 `'dev'` 达标与常规版本比较，缺「低于最低版本但含 dev 后缀」「空 / 非法版本串」断言，致使上述边界缺陷漏网 → 在该 `describe` 补 `1.4.8-dev`、`''`、`v1.4.9` 的期望值及对应回退行为断言。

### ⚠️ 警告项

- `app/renderer/src/main/src/pages/ai-agent/aiWorkspace/AIWorkspaceHeader/AIWorkspaceHeader.tsx:156`（及 `:174`）  
  原因结果：`UNBOUND_WORKSPACE` 是常量，`if (fallback)` 恒真、`if (!next)` 恒假，两处均为不可达兜底；末尾提交声称「移除不可达兜底」却仍遗留 → 删除分支及其中不可达的 `setSelectedId(undefined)`。

- `app/renderer/src/main/src/pages/ai-agent/aiWorkspace/defaultWorkspace.ts:10`（及 `historyChat/workspaceSessionDelete.ts:12`）  
  原因结果：`resolveWorkspaceGroupKey` 的 `_names` 与 `sessionBelongsToWorkspace` 的 `includeUnbound` / `names` 已不再被读取，但 `ClearHistoryChatsButton.tsx:136` 等调用方仍在传，接口与行为不符易误导 → 删除孤立参数并清理调用方实参。

- `app/renderer/src/main/src/pages/ai-agent/aiWorkspace/SessionSpace/SessionSpace.tsx:68`  
  原因结果：未绑定空间直接下发 `OnlyUnboundWorkspace` 且无版本回退，旧引擎忽略该字段会拉回全部本地会话再由客户端过滤；而计数（`grpc.ts:582`）与删除（`ClearHistoryChatsButton.tsx:163`）两处均有回退，策略不一致 → 统一版本判断，或补注释与用例说明客户端过滤是预期兜底。

- `app/renderer/src/main/src/pages/ai-agent/aiWorkspace/AIWorkspaceHeader/CreateWorkspaceModal/CreateWorkspaceModal.tsx:81`（及 `:101`、`:132`）  
  原因结果：`setError(String(err))` 把原始错误对象直接展示给用户，未走 i18n，可能显示 `Error: xxx` 或 `[object Object]` → 提取 `err.message` 并映射到既有错误文案。

- 验证环境波动：`app/renderer/src/main/src/components/layout/__test__/FuncDomain.test.tsx:659`（及 `:673`）  
  原因结果：全量 82 文件 `--maxWorkers=4` 并发下两例 5s 超时 / 调用计数污染，head 81 / 82 文件通过、base 同批 79 / 79 全通过；两快照单文件复跑均 51 / 51 通过，判为并发 flaky 而非本 PR 引入 → 建议 CI 提高该用例 timeout 或隔离运行，无需改产品代码。

## 三、合并结论

**结论：需要修复**
