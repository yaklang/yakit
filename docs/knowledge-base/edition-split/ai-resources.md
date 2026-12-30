# AI 会话与资源编辑

来源为 [DEV-01 0.6](../../edition-split/archive/step-0.md#06-合并结果复核争议项)。源码基线为 `3000410f7`，静态核对，未运行客户端。

## AI_Agent 与资源列表

能进入 `AI_Agent` 会话，不能单独证明能进入资源页。当前盘点中，`AI_REPOSITORY`、`AI_Memory`、`AI_Tool`、`AI_Forge` 和下列四个新增、编辑路由只在 Memfit 找到完整入口。四个资源列表均可通过 [AI 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1317)和标签栏搜索进入。试验性菜单只提供其中的[知识库](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1397)和[记忆库](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1406)，[默认标签](../../../app/renderer/src/main/src/routes/newRoute.tsx#L673)只预置其中的知识库。

修改 [Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)、[试验性功能](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1014)或[默认标签](startup.md)时，应分别核对会话和资源列表。若其他版本新增从会话直达编辑器的调用，需要复查该版本的归属判定和依赖，不能沿用旧的排除结论。

## 主动询问的审批按钮

PR #4640 联调时核对了 Yakit、Memfit 等共用 [AIReActChatReview](../../../app/renderer/src/main/src/pages/ai-agent/components/aiReActChatReview/AIReActChatReview.tsx) 的会话。[审批事件处理器](../../../app/renderer/src/main/src/pages/ai-re-act/hooks/grpcStreamHandler/aiReview.ts#L163) 接收 `require_user_interactive`。当 `selectors` 中的 `continue` 可直接执行时，面板复用「立即执行」主按钮，点击后仍发送 `suggestion: 'continue'`。「拒绝执行」由 `cancel` 选项提供。允许补充说明的选项保留输入框，只有 `options` 的澄清请求仍使用「提交」。

[审批容器](../../../app/renderer/src/main/src/pages/ai-agent/aiAgentChat/AIAgentChat.tsx#L738) 按审批 ID 和当前消息对象隔离正文、按钮、折叠状态和反馈草稿。不同请求的 `renderNum` 都可能从 0 开始。同一 ID 重新下发新对象时也要重新展示，原对象仅更新评分时保留编辑状态。点击「立即执行」时重新核对当前审批、消息对象及可直接执行的 `continue` 选项。

回归见 [AIReActChatReview.test.tsx](../../../app/renderer/src/main/src/pages/ai-agent/components/aiReActChatReview/__test__/AIReActChatReview.test.tsx)。人工模式下让 `bash` 调用 `echo YAKIT_TEST` 并命中询问规则，确认主按钮只出现一次，填写反馈期间点击主按钮不会批准。连续切换到仅可拒绝的请求时，核对正文和拒绝操作的 ID 已更新，旧的执行按钮已移除。

## 会话通知与提问历史

PR #4640 复核。使用同一 AI 会话组件的 Yakit、Memfit 等版本共用[提问历史](../../../app/renderer/src/main/src/pages/ai-agent/template/useChatInputHistory.ts)和[通知格式](../../../app/renderer/src/main/src/pages/ai-re-act/hooks/aiSystemNotification.ts)。提问标题最多 80 个字符，实时提问与主动询问的通知正文连同提示前缀最多 180 个字符。两者均移除图片链接。异步提问过期后，有草稿时可留在面板中，不再弹新通知。

回归时在输入框锁定资料，确认向上键不替换草稿。解除锁定后，历史导航跳过解析失败的 Markdown，仍能向下恢复草稿。[主进程](../../../app/main/utils/osNotification.js)在主文档重载时清除未读和通知，页内跳转与子框架导航应保留未读。[会话控制器](../../../app/renderer/src/main/src/pages/ai-re-act/hooks/ChatMultiSessionController.ts)在删除成功后撤回对应会话通知，远端删除失败时保留。带或不带 `1 CANCELLED: ` 前缀的 `Call cancelled` 都只提醒一次中断。

## 会话工作树

**[SCOPE-24](../../edition-split/records/product-questions.md#scope-24-复核) 已确认**　两版 IRify 和 Memfit 保留工作树，Yakit 社区版、企业版移除，简易企业版维持无入口。保留的三个版本都能从工作树[打开关联会话](../../../app/renderer/src/main/src/pages/ai-agent/coding/CodingWorktreesPage.tsx#L189)，开关开启且工作树可用时还能[新建会话](../../../app/renderer/src/main/src/pages/ai-agent/coding/CodingWorktreesPage.tsx#L227)。本次决定只涉及工作树页面和跳转。

`b81473f1c` 新增独立页 [AI_Worktrees](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1119)。按 `d1ad75637` 复核，六版都有[设置 → 常规 → 实验性功能 → Coding Agent](../../../app/renderer/src/main/src/pages/settings/settingsContent/general/GeneralSettings.tsx#L319)，[默认关闭](../../../app/renderer/src/main/src/pages/ai-agent/coding/experimentalCodingStore.ts#L6)。打开开关后，正常入口如下。

| 版本 | 当前入口 |
| --- | --- |
| Memfit | [AI 菜单和标签栏「+」搜索](menu.md#新建标签)可直接打开。也能从默认的 AI 会话进入。 |
| IRify 社区版、企业版 | 从[规则美化](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/BottomEditorDetails/BottomEditorDetails.tsx#L282)或审计风险详情进入独立会话，再从会话进入。需要[匹配的模板和参数](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/utils.ts#L276)。 |
| Yakit 社区版、企业版 | 当前仍能从[已有的审计入口](#q02-独立-ai-会话的现有入口)进入独立会话，再从会话进入。[SCOPE-15](#移除审计入口对-ai-会话的影响)要求拆版时移除这两版的独立会话。 |
| Yakit 简易企业版 | 有开关，未找到工作树菜单或[独立会话入口](#简易版-ai-agent)。 |

**会话里的路径**　在独立 AI 会话中[切换到 Coding Agent](../../../app/renderer/src/main/src/pages/ai-agent/aiAgentChat/AIAgentChatLayout/AIAgentChatLayout.tsx#L217)，点[输入框上方](../../../app/renderer/src/main/src/pages/ai-agent/aiChatWelcome/AIChatWelcome.tsx#L175)的「选择项目」或当前项目名，再点[会话工作树](../../../app/renderer/src/main/src/pages/ai-agent/coding/CodingAgentControls.tsx#L292)。该按钮[发送打开页面的事件](../../../app/renderer/src/main/src/pages/ai-agent/coding/navigation.ts#L13)，工作区[打开或切回同一个标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2778)，不要求菜单里有这一项。

**回归**　关闭开关后还要检查已有 Coding 会话。[项目选择器只判断会话模式](../../../app/renderer/src/main/src/pages/ai-agent/coding/CodingAgentControls.tsx#L220)，[已启动的会话保留模式](../../../app/renderer/src/main/src/pages/ai-agent/coding/CodingAgentControls.tsx#L45)。普通内嵌 AI [默认使用常规模式](../../../app/renderer/src/main/src/pages/ai-agent/defaultConstant.tsx#L135)，未找到切换到 Coding Agent 的入口。详见 [DEV-01 复验](../../edition-split/tasks/DEV-01.md#工作树入口复核)。

## 新增与编辑共用组件

| 改动点 | 会同时影响 | 回归检查 |
| --- | --- | --- |
| [ForgeEditor](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1106) | [AIForge 列表](../../../app/renderer/src/main/src/pages/aiForge/AIForge.tsx#L135)的 `AddAIForge` 和 `ModifyAIForge` | 分别从新增和[已有记录编辑](../../../app/renderer/src/main/src/pages/aiForge/AIForge.tsx#L360)进入，核对模式与初始值 |
| [AIToolEditor](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1111) | [AITool 列表](../../../app/renderer/src/main/src/pages/aiTool/AITool.tsx#L140)的 `AddAITool` 和 `ModifyAITool` | 同时检查新建页和[已有工具编辑页](../../../app/renderer/src/main/src/pages/aiTool/AITool.tsx#L359)的 `pageId` 与数据回填 |

两个编辑器都由修改路由传入 `isModify={true}`。改动默认值、参数传递或[清单的合并规则](inventory.md)时，保留两个模式各自的检查项。

## 简易版 AI Agent

[DEV-01 C09](../../edition-split/records/review-c.md#c09-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.AI_Agent → AIAgent](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1092)。yakitSE 不可达。SCOPE-15 明确 Yakit 社区版和企业版不提供该独立页，保留各功能内嵌的 AI。两版 IRify 和 Memfit 仍有独立入口。本页是 AI 会话工作台。AI 代码审计 `Irify_AI_Code_Audit`、知识库 `AI_REPOSITORY`、技能编辑 `AddAIForge` 是另外的页面。能进入本页，不能单独证明能进入资源页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[启动时请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980)、[简易版设置菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877) | yakitSE 的本页 | 确认简易菜单、手动打开的 SimpleDetect、标签栏和设置菜单仍打不开本页。试验性菜单里的 AI Agent 仍只对 Memfit 显示。 |
| [规则管理 toAI](../../../app/renderer/src/main/src/pages/ruleManagement/template.tsx#L776)、[审计风险详情](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1559) | 简易版和共用结果表的版本 | 规则编辑器未绑定 toAI。已有审计风险时，从结果表选中记录，验证详情中的 AI 操作。简易版仅在[异常通知路径](entry-points.md#c05-简易版历史风险)成立后联查 C05 的结果表。 |
| Memfit 菜单、默认标签、试验性菜单、知识库侧栏、代码审计的规则美化和审计风险详情中的 AI 操作 | irify、irifyEE、memfit 的本页 | 按各版已核实入口打开 `AIAgent`。从审计页进入时需匹配 Forge 和参数配置。 |

[C01～C10 二次复核](../../edition-split/records/review-c.md#c01c10-二次复核)区分三条路径。C03 的[规则美化](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/BottomEditorDetails/BottomEditorDetails.tsx#L282)与 C07 的 AI 操作依赖匹配的模板和参数。[编译进度按钮](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/YakRunnerAuditCode.tsx#L988)要求有效项目路径，IRify 打开 C08。非 IRify 的代码分支按模板进入 C09，按新范围已无对应的编译页面入口。非 Memfit 恢复页面缓存时会丢掉 `AI_Agent`。

SCOPE-07 后，非 IRify 版本需要限制跳往独立代码审计页。SCOPE-10 后仅两版 IRify 可经 SSA 结果对比的风险详情进入 AI 会话，详见[审计页与共享入口](entry-points.md#审计独立页产品范围scope-07)。

## Q02 独立 AI 会话的现有入口

以下是拆版前的入口，供回归检查。基线 `3000410f7`，两版 Yakit 的现有代码均可有条件打开 [AIAgent 一级标签](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1092)（[路由 `ai-agent`](../../../app/renderer/src/main/src/enums/yakitRoute.ts#L103)）。它与 Memfit 共用[会话页](../../../app/renderer/src/main/src/pages/ai-agent/AIAgent.tsx#L438)，有[对话输入框和最近会话](../../../app/renderer/src/main/src/pages/ai-agent/aiChatWelcome/AIChatWelcome.tsx#L168)。[Memfit 工作区外壳](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L545)另计。

| 版本 | 当前从哪里打开 | 必要条件 |
| --- | --- | --- |
| 社区版、企业版 | 顶栏设置 → [试验性功能](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1008) → `ssa-result-diff` → [选中对比结果中的风险](../../../app/renderer/src/main/src/pages/ssaResDiff/SsaResDiff.tsx#L248) → [在AIAgent中打开](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1565) | 有风险记录和 `ssapoc` 模板 |
| 社区版、企业版 | 同一菜单 → SSA项目编译历史 → [打开项目](../../../app/renderer/src/main/src/pages/ssaCompileHistory/SSACompileHistory.tsx#L284) → 代码审计 → 规则编写 → [美化](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/BottomEditorDetails/BottomEditorDetails.tsx#L282) | 有编译记录、规则文本和 `sf_rule_completion` 模板，规则未在执行 |
| 企业版另有 | [自定义菜单](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L151)添加[审计项目管理](../../../app/renderer/src/main/src/pages/YakRunnerProjectManager/YakRunnerProjectManager.tsx#L52)或 [Java 反编译](../../../app/renderer/src/main/src/pages/yakJavaDecompiler/RunnerFileTree/RunnerFileTree.tsx#L311) → 编译进度 → [进行AI审计](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/YakRunnerAuditCode.tsx#L1075) | 有效项目路径和 `code_audit` 模板 |

这些按钮都要[取到模板及有效参数](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/utils.ts#L257)才能[请求打开会话](../../../app/renderer/src/main/src/pages/ai-agent/historyChat/HistoryChat.tsx#L66)。[工作区](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1044)接收请求，打开或复用标签。代码扫描、规则执行结果和审计漏洞也可通过编译进度或 [SSA 风险详情](views.md#ssa-审计风险详情)间接进入，仍依赖审计功能。

- **菜单和历史**　[试验性菜单的 AI Agent 项](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L859)和[默认 AI 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)仅 Memfit 显示。[社区版新建标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/FirstTabRouteMenu.tsx#L24)未额外添加此页。企业版[系统功能列表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2188)未启用该项，[旧导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenuType.ts#L235)也要查该列表。两版均跳过[跨启动恢复 AI 标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3066)。
- **内嵌聊天**　[Web Fuzzer](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3685)、[HTTP History](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L377)、[Yak Runner](../../../app/renderer/src/main/src/pages/yakRunner/YakRunnerAiSidePanel.tsx#L85)共用[内嵌会话状态](../../../app/renderer/src/main/src/components/withHistoryAIReActChat.tsx#L574)，没有传入独立页的 [`openChatInNewTab`](../../../app/renderer/src/main/src/pages/ai-agent/AIAgent.tsx#L244)。[新建](../../../app/renderer/src/main/src/components/withHistoryAIReActChat.tsx#L483)和[切换历史会话](../../../app/renderer/src/main/src/pages/ai-agent/historyChat/HistoryChatList/HistoryChatList.tsx#L375)在原页面处理。
- **验证边界**　按正常用户操作追查首次入口。目录中保留路由、已开标签间切换、手工发送事件均不足以证明存在独立入口。正式拆分时用有记录和无记录的项目，分别回归上表按钮、模板缺失、内嵌聊天和历史恢复。

## 移除审计入口对 AI 会话的影响

[SCOPE-15 / Q02](../../edition-split/records/product-questions.md#scope-15-复核) 已由发起人确认。Yakit 社区版、企业版去掉独立 `AI_Agent`，保留各功能内嵌的 AI。以下为拆版目标。当前源码仍保留[原入口](#q02-独立-ai-会话的现有入口)。

- **独立页**　SCOPE-07、10 已排除代码审计等页面和 SSA 结果对比。SCOPE-14 再排除企业版编译入口。拆版时两版都不注册独立页，检查菜单、旧标签、历史导航和打开事件均不能恢复它。
- **内嵌 AI**　保留 Web Fuzzer、HTTP History、Yak Runner 等已有面板及其共用组件。回归各自的输入、历史切换和模型设置，确认不会拉起 AIAgent。不能按 `ai-agent` 目录整体删除依赖。
- **联动**　SCOPE-15 对两版 Yakit 排除了从独立会话出发的 13 条路径，其中 1 条为内部切换，其余 12 条涉及 11 个其他目标页面。逐版复核后，这些目标均有其他入口。[SCOPE-24](#会话工作树) 另排除通往工作树的 1 条路径，该页在这两版不再保留。两版 IRify 和 Memfit 保留独立会话，简易版维持原判定。

## AI 模型选择器

[DEV-01 H23](../../edition-split/records/review-h.md#h23-复核记录) 已确认。AI Agent 输入区和 Web Fuzzer AI 面板都挂了模型选择器。有模型时，管理模型打开设置页的 AI 模型面板。简易版不计这两条路径，独立设置页仍可达。改选择器或设置锚点时，回归两版 IRify 和 Memfit 的 AI Agent，以及两版 Yakit 和 Memfit 的 Web Fuzzer。两条入口均已核实的只有 Memfit。[二次复核](../../edition-split/records/review-h.md#h15h23-二次复核)确认：无模型时若先进入 Web Fuzzer AI 面板，配置提示可能被提前记为已消费，随后进入 AI Agent 不再弹出。

## 旧 Yak Chat

[DEV-01 H24](../../edition-split/records/review-h.md#h24-复核记录) 已确认六版排除。旧 Yak Chat 插件执行消息仍能跳到批量执行页，但当前界面打不开聊天。yakit、irify、memfit、yakitEE、irifyEE 会挂载组件。悬浮入口已注释。`onRunChatcsAIByFuzzer` 也能打开聊天，但没有发送方。默认 PluginAI，切到 ChatCS 的按钮已注释。旧消息卡片可能仍挂载，只是被 CSS 隐藏。yakitSE  不挂载。排除的是用户入口，不能据此认定旧聊天组件没有依赖或副作用。若恢复悬浮入口或其他打开调用，回查 H24。[二次复核](../../edition-split/records/review-h.md#h24h25-二次复核)保留排除结论。

## MCP 创建 Web Fuzzer 标签

[DEV-01 H25](../../edition-split/records/review-h.md#h25-复核记录) 目标页仅计 yakit、yakitEE、memfit。启动 Yak MCP 后，`create_web_fuzzer_tabs` 会让引擎推送 `web_fuzzer_tab`，前端补入 HTTPFuzzer 标签。需引擎已连接，且每项带非空请求和 `isHttps`。浏览器扩展打开捕获请求时也会广播同一事件。[H04 工作区交接](entry-points.md#httpfuzzer-工作区交接恢复)已按代码确认，仅 yakit、yakitEE 有条件可达，与本条推送分别回归。[二次复核](../../edition-split/records/review-h.md#h24h25-二次复核)确认：缓存版首次推送时，`openFlag: false` 仍可能切页；创建失败后仍可能聚焦。
