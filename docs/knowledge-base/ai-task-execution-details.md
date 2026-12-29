# 任务执行详情看板与用户交互统计

来源为「任务详情看板 → 任务统计新增提问与回答交互状态视图」需求（配套 `yaklang` PR #5739 的提问/追问快照投影）。核对基线为 `485770a2c`，本地分支 `feat/task-clarification-stats` 改动未提交。证据为静态核对与 Vitest 单元测试运行验证。

## `AITaskExecutionDetails` 与 `AITaskClarificationList`

在所有包含 AI Agent 会话或内嵌 AI 面板的版本（`yakit`、`yakitEE`、`irify`、`irifyEE`、`memfit`；`yakitSE` 无 AI Agent 入口）中，用户通过 AI 工作区标签页 [`AIChatWorkspaceTabContent.tsx`](../../app/renderer/src/main/src/pages/ai-agent/aiChatContent/AIChatWorkspace/AIChatWorkspaceTabs/AIChatWorkspaceTabContent.tsx)、任务规划树详情 [`AITaskContent.tsx`](../../app/renderer/src/main/src/pages/ai-re-act/aiTaskContent/AITaskContent.tsx) 或历史会话任务详情浮层 [`TaskDetailsPopover.tsx`](../../app/renderer/src/main/src/components/historyAIReActChat/TaskDetailsPopover.tsx) 进入 [`AITaskExecutionDetails.tsx`](../../app/renderer/src/main/src/pages/ai-agent/chatTemplate/aiTaskExecutionDetails/AITaskExecutionDetails.tsx)。

「任务统计」卡片支持三个视图页签：`进度`（`AITaskGantt`）、`看板`（`AITaskBoard`）与 `用户交互`（[`AITaskClarificationList.tsx`](../../app/renderer/src/main/src/pages/ai-agent/chatTemplate/aiTaskExecutionDetails/aiTaskClarificationList/AITaskClarificationList.tsx)）：

1. **数据源双通道同步**：
   - 实时交互流：[`aiInteractiveUI.ts`](../../app/renderer/src/main/src/pages/ai-re-act/hooks/grpcStreamHandler/aiInteractiveUI.ts)（`ui_question` / `user_message`）通过 [`clarificationSnapshotHelper.ts`](../../app/renderer/src/main/src/pages/ai-re-act/hooks/clarificationSnapshotHelper.ts) 的 `upsertTaskClarificationFromRequest` 即时更新 `rawData.taskDetailsMap.get(taskId).clarifications`。
   - 快照投影流：[`aiTaskDetail.ts`](../../app/renderer/src/main/src/pages/ai-re-act/hooks/grpcStreamHandler/aiTaskDetail.ts) 在 `session_snapshot`（含跨任务延迟补答回写）与 `task_snapshot`（切换 `AITaskSelectDropdown` 触发 `task_snapshot_sync` 时）中同步后端持久化的 `clarifications` 列表与统计计数。
2. **默认视图与状态筛选**：
   - 当选中任务存在待办项时默认展示 `进度`；当无待办但存在提问记录时自动切换到 `用户交互`，避免仅发起提问的任务显示「暂无待办任务」空白页。
   - 顶部复用 [`AITaskStatisticsStatus.tsx`](../../app/renderer/src/main/src/pages/ai-agent/chatTemplate/aiTaskExecutionDetails/aiTaskStatisticsStatus/AITaskStatisticsStatus.tsx) 按 `总提问 / 待回答 / 已回答 / 已跳过 / AI 自行解决 / 已取消` 统计并筛选阻塞与异步提问明细（明细卡片进一步区分等待回答、留待后续、手动跳过、超时自动跳过、AI 自行解决说明与用户已提交答案）。

| 改动点 | 可能影响的已有功能和版本 | 如何回归、预期结果 |
| --- | --- | --- |
| `AITaskExecutionDetails`、`AITaskStatisticsStatus`、`AITaskClarificationList` | `yakit`、`yakitEE`、`irify`、`irifyEE`、`memfit` 的任务详情看板、任务规划节点详情及历史任务详情浮层 | 运行 `AITaskExecutionDetails.test.tsx`；验证有待办任务默认展示甘特图且筛选/拖拽正常，无待办但有提问任务自动展示用户交互列表与各状态计数 |
| `aiTaskDetail.ts`、`aiInteractiveUI.ts`、`clarificationSnapshotHelper.ts` | 会话实时提问、问卷队列联动、`task_snapshot_sync` 历史任务切换 | 运行 `aiTaskDetail.handlers.test.ts` 与 `streaming.test.ts`；验证阻塞/异步提问、跳过、超时、AI 自行解决及终态后延迟补答均同步更新 `taskDetailsMap` |
