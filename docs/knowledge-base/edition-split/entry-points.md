# 非菜单入口

源码基线 `3000410f7`。先按[六版清单](../../edition-split/inventory/index.html)和[公共决策](../../edition-split/README.md#公共决策记录)确认目标版本，再查本页的入口、依赖与回归方法。版本排除后，旧入口和共用代码仍可能存在。产品范围、源码行为和实际运行验证分别记录。

[0.4 入口补查](../../edition-split/archive/step-0.md#04-补查非菜单和动态入口) · [0.6 交叉复核](../../edition-split/archive/step-0.md#06-合并结果复核争议项) · [逐项证据](../../edition-split/tasks/DEV-01.md#逐项清单) · [分享导入](#分享导入与工作区分发) · [工作区交接](#httpfuzzer-工作区交接恢复)

## Web Fuzzer 产品范围与联动（SCOPE-03）

2026-12-23 确认，2026-12-24 依据 [Q03、Q04](../../edition-split/records/product-questions.md#q03q05-复核) 更新。下表以独立页面为单位。拆版时还要核对旧导航、分享、事件和标签恢复，避免非支持版通过旧入口打开页面。两种发包工具分别核对。

| 页面 | 保留版本 | 受影响的入口与共用能力 |
| --- | --- | --- |
| Web Fuzzer `HTTPFuzzer` · SCOPE-03 | yakit、yakitEE、memfit | H03、H15、H19、H25 只计这三版。H23 从 Web Fuzzer 进入也只计这三版。保留其他宿主的报文编辑器、插件结果、IPC 和设置页。 |
| WebSocket Fuzzer `WebsocketFuzzer` · SCOPE-11 / H16 | yakit、yakitEE、memfit | 其他三版限制发送操作和目标路由，保留 WebSocket 记录查看、握手包和报文详情。 |
| HTTP History `DB_HTTPHistory` · SCOPE-04 / I01 | yakit、yakitEE、memfit | 其他三版的旧入口依赖 Web Fuzzer 或序列分享。保留其他宿主的流量表和详情组件。 |
| 流量分析器 `DB_HTTPHistoryAnalysis` · SCOPE-05、12 / I02 | 除 yakitSE 外的五版 | 两版 IRify 的 AI 发包统计“详情”继续打开独立流量分析器。保留内嵌分析和共用依赖，不能由此恢复 HTTP History 或两种 Fuzzer。 |
| 字典管理 `PayloadManager` · SCOPE-06 / I03 | yakit、yakitEE、yakitSE、memfit | 两版 IRify 原入口依赖 Web Fuzzer 字典选择器。简易版有独立菜单。共用选择器与数据接口按调用方保留。 |

[范围联动复核](../../edition-split/records/review-gi.md#i01i03-范围联动复核) · [H15～H23 交互回归](../../edition-split/records/review-h.md#h15h23-二次复核) · [H24、H25 事件回归](../../edition-split/records/review-h.md#h24h25-二次复核)

### AI 工作区与 HTTP 流量

2026-12-25 静态核对，源码基线 `3000410f7`。按 SCOPE-04、12、15，简易版和两版 IRify 去掉独立 HTTP History 页及旧分享、导航跳转。下面这些场景仍需保留，见[六版清单](../../edition-split/inventory/index.html)中 `DB_HTTPHistory` 的分版详情。

| 适用版本 | 从哪里看 | 回归时看什么 |
| --- | --- | --- |
| 两版 IRify、Memfit | [AI 欢迎页](../../../app/renderer/src/main/src/pages/ai-agent/aiChatWelcome/WelcomeTipsCards/WelcomeTipsCards.tsx#L103)的「流量统计」或[工具执行结果](../../../app/renderer/src/main/src/pages/ai-agent/components/ToolInvokerCard.tsx#L593)的「流量」 | [工作区](../../../app/renderer/src/main/src/pages/ai-agent/aiChatContent/AIChatWorkspace/AIChatWorkspace.tsx#L346)在未进入会话时可查项目已有流量。工具有流量时可查本次执行，清除筛选后查看当前会话。[流量表](../../../app/renderer/src/main/src/pages/ai-agent/aiChatContent/AIChatWorkspace/AIChatWorkspaceTabs/AIChatWorkspaceTabContent.tsx#L215)支持查看请求、响应和核对已选记录。 |
| 两版 IRify、Memfit | AI 主会话的[发包统计](../../../app/renderer/src/main/src/pages/ai-agent/components/aiHttpFlowFuzzStatusCard/AIHttpFlowFuzzStatusCard.tsx#L70) | 有运行记录时，「查看详情」按本次运行打开[流量分析器](../../../app/renderer/src/main/src/pages/hTTPHistoryAnalysis/HTTPHistoryAnalysis.tsx#L799)，可查看列表和报文。该入口不依赖独立 HTTP History 页。 |
| Yakit 社区版、企业版和 Memfit | [HTTP History](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L377) 和 [Web Fuzzer](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L4181) | 保留独立历史页、勾选流量交给内嵌 AI 分析，以及 Web Fuzzer 的 AI 发包结果列表和单条详情。 |
| 六版 | [插件结果](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426)和[风险详情](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2458) | 执行、调试和批量执行提供「HTTP 流量」时可从列表查看[请求和响应](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L716)。风险详情仅展示记录自带的报文。 |
| Yakit 社区版、企业版 | [MITM V2 自动放行](../../../app/renderer/src/main/src/pages/mitm/MITMServerHijacking/MITMHijackedContent.tsx#L1061)、[端口/指纹扫描结果](../../../app/renderer/src/main/src/pages/securityTool/newPortScan/NewPortScan.tsx#L345) | 保留流量列表和单条报文详情。 |

**Yakit、Yakit EE 和 Memfit 的流量分析器入口**　从「数据库」打开 HTTP History，点击[工具栏](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L431)的[「流量分析」](../../../app/renderer/src/main/src/components/HTTPFlowTable/HTTPFlowTable.tsx#L3498)，由[工作区](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1023)打开独立标签页。Yakit 社区版和 Memfit 也可以用标签栏「+」搜索 HTTP History。Yakit EE 的[专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2325)和[扫描菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2403)都有历史页，自定义菜单需先添加。Memfit 另有上表中的 AI 主会话发包统计卡片。两版 Yakit 按 SCOPE-15 不计独立 AI 会话入口。

**页内分析与独立页分开核对**　[Web Fuzzer 的流量表](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L4202)通过回调打开[当前页的分析面板](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3421)，[序列](../../../app/renderer/src/main/src/pages/fuzzer/FuzzerSequence/FuzzerSequence.tsx#L1986)也在页内展示。

**Web Fuzzer 内嵌 AI 的「查看详情」**　Yakit、Yakit EE 和 Memfit 共用[内嵌 AI 面板](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3629)和[发包统计卡片](../../../app/renderer/src/main/src/pages/ai-agent/components/aiChatListItem/aiNodeItem/AINodeItem.tsx#L51)。在主窗口的 Web Fuzzer 页签中，卡片有运行 ID 时，点「查看详情」会[携带该 ID 打开独立流量分析器](../../../app/renderer/src/main/src/pages/ai-agent/components/aiHttpFlowFuzzStatusCard/AIHttpFlowFuzzStatusCard.tsx#L87)。[页内处理条件](../../../app/renderer/src/main/src/pages/ai-agent/components/aiHttpFlowFuzzStatusCard/AIHttpFlowFuzzStatusCard.tsx#L77)判断的是 `WebsocketFuzzer`，当前页签为 [`HTTPFuzzer`](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)，[两者取值不同](../../../app/renderer/src/main/src/enums/yakitRoute.ts#L9)。缺少运行记录时只提示，子窗口不显示按钮。

2026-12-25 依据 `3000410f7` 静态核对并模拟两处点击，详见 [I02 增量复核](../../edition-split/tasks/DEV-01.md#i02-内嵌-ai-入口复核)。只记录现有行为。卡片出现条件仍需用真实任务验证，其他内嵌 AI 面板的入口另查。

**两版 IRify 的流量分析器入口**　按 [Q04](../../edition-split/records/product-questions.md#q03q05-复核)，从 AI 主会话的[发包统计卡片点「查看详情」](../../../app/renderer/src/main/src/pages/ai-agent/components/aiHttpFlowFuzzStatusCard/AIHttpFlowFuzzStatusCard.tsx#L140)，按[本次运行记录](../../../app/renderer/src/main/src/pages/ai-agent/components/aiHttpFlowFuzzStatusCard/AIHttpFlowFuzzStatusCard.tsx#L87)打开独立流量分析器。[会话流量表](../../../app/renderer/src/main/src/pages/ai-agent/aiChatContent/AIChatWorkspace/AIChatWorkspaceTabs/AIChatWorkspaceTabContent.tsx#L48)复用[插件流量组件](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426)，未开启[默认关闭的分析按钮](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L526)。有流量时可以查看请求和响应报文，表中不会出现[直接跳转按钮](../../../app/renderer/src/main/src/components/HTTPFlowTable/HTTPFlowTable.tsx#L3498)。

### 只有一条已知上游路径时

[PLAN-02](../../edition-split/tasks/PLAN-02.md) 对照 `3000410f7` 的[清单](../../edition-split/inventory/pages.json)复核了以下依赖。若上游移除，需查替代入口并复验目标页，不能直接沿用旧的可达结论。

| 版本 | 已核实的上游与目标 | 复验条件 |
| --- | --- | --- |
| 简易版（旧入口） | 插件代码调试 → WebSocket 记录 → [WebSocket Fuzzer](../../../app/renderer/src/main/src/pages/websocket/WebsocketFuzzer.tsx#L617) | 管理员可进入插件，调试产生对应记录。按 SCOPE-11 检查[快捷键按协议分流](../../../app/renderer/src/main/src/components/HTTPFlowTable/useHTTPFlowTableShortcutKeys.ts#L189)及右键均不能再跳入该页。 |
| 两版 IRify | AI 主会话 → [发包统计详情](../../../app/renderer/src/main/src/pages/ai-agent/components/aiHttpFlowFuzzStatusCard/AIHttpFlowFuzzStatusCard.tsx#L70) → 流量分析器 | 需有运行 ID、非子窗口且未就地展示。SCOPE-12 保留该独立入口，验证[过滤列表](../../../app/renderer/src/main/src/pages/hTTPHistoryAnalysis/HTTPHistory/HTTPHistoryFilter.tsx#L1589)不能再跳转到两种发包工具。试验性流量分析另计。 |
| Memfit | Web Fuzzer → [选择字典](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L657) → [齿轮打开字典管理](../../../app/renderer/src/main/src/pages/payloadManager/newPayload.tsx#L1333) | 需至少一个本地字典组。验证有字典和无字典两种状态。 |

## 审计独立页产品范围（SCOPE-07）

2026-12-23 产品确认（SCOPE-07 / C02～C06）：代码扫描、代码审计、项目历史、规则管理、审计漏洞独立页仅 IRify、IRifyEE 保留；其余四版不提供。 现有自定义菜单、编译历史、风险详情、SSA 结果对比及旧导航仍可能打开被排除的目标路由；拆版时应限制非支持版的独立页跳转，保留项目列表、风险详情、代码编译进度、通用报告与 AI 等共享组件及真实依赖。

[SCOPE-10](../../edition-split/records/product-questions.md#scope-10-复核) 更新了 SCOPE-07 后的关联入口。SSA 项目编译历史与 SSA 结果对比只保留在两版 IRify。仅这两版继续核对 SSA 结果对比 → 选中 SSA 风险记录 → 在 AI Agent 中打开。风险详情显式 isShowExtra=true，goAI 查询匹配 Forge 和有效参数，随后 openAIAgentWithForge。需已有对比结果、风险记录及匹配模板；不依赖代码扫描、规则管理或审计漏洞独立页。C07 的三版关联入口同步失效，报告单独核对。[SCOPE-14](../../edition-split/records/product-questions.md#scope-14-复核) 将 Yakit 企业版的 C01、C08、C10 调整为产品排除，三页仅两版 IRify 保留。[SCOPE-15](ai-resources.md#移除审计入口对-ai-会话的影响) 排除 Yakit 社区版、企业版的独立 AI 会话，保留功能内嵌 AI。下方 C02～C06 的非支持版跳转用于回归旧代码。详见[审计页范围确认](../../edition-split/records/review-c.md#scope-07-审计独立页范围确认)。

## HTTPHistory 与旧插件结果

| 改动点 | 实际使用方 | 如何查影响 |
| --- | --- | --- |
| [WebTree](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L30) | [HTTP History 网站树](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L343) | 检查历史流量页的树展示与选中行为，沿实际导入继续找共用依赖 |
| [WebsiteTreeViewer](../../../app/renderer/src/main/src/pages/yakitStore/viewers/WebsiteTree.tsx#L461) | [旧插件结果的 website-trees 分支](../../../app/renderer/src/main/src/pages/yakitStore/viewers/base.tsx#L615) | 检查结果类型和组件是否确实挂载，再查对应菜单跳转 |

**0.7 更正**　这两个组件各有调用方。0.6 从 HTTP History 推断旧插件结果可达的依据已撤回。改动旧组件时应复查 `Mod_ScanPort`、`Mod_Brute` 和 `PoC` 的关联入口。缺少旧结果的产生和展示证据时，不能把该路径迁移到其他版本。具体版本见[D 组、H05～H10 复核记录](../../edition-split/tasks/DEV-01.md#逐项清单)。

## 旧网站树与旧端口表

[DEV-01 H05～H10](../../edition-split/records/review-h.md#h05h10-复核记录) 已确认六版排除。基线 `3000410f7`，静态核对。旧查看器 [WebsiteTreeViewer](../../../app/renderer/src/main/src/pages/yakitStore/viewers/WebsiteTree.tsx#L32) 只挂在 [PluginResultUI](../../../app/renderer/src/main/src/pages/yakitStore/viewers/base.tsx#L618)。当前插件执行、SimpleDetect、HTTP History 使用 [WebTree](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L343)。新流量处理遇到 `website-trees` 只保存网站数据。旧 [portscan/PortTable](../../../app/renderer/src/main/src/pages/portscan/PortTable.tsx#L32) 当前没有导入方。端口资产页使用 [assetViewer/PortTable](../../../app/renderer/src/main/src/pages/assetViewer/PortAssetPage.tsx#L235)。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [WebsiteTreeViewer 右键跳转](../../../app/renderer/src/main/src/pages/yakitStore/viewers/WebsiteTree.tsx#L426)、[PluginResultUI 的 website-trees 分支](../../../app/renderer/src/main/src/pages/yakitStore/viewers/base.tsx#L615) | 六版的 `Mod_ScanPort`、`Mod_Brute`、`PoC` 旧跳转 | 确认当前结果页仍走 WebTree。若旧查看器重新挂载，回查 H05～H07。 |
| [旧端口表查看完整数据](../../../app/renderer/src/main/src/pages/portscan/PortTable.tsx#L75)、[旧端口表记录操作](../../../app/renderer/src/main/src/pages/portscan/PortTable.tsx#L135) | 六版的 `DB_Ports`、`Mod_Brute`、`PoC` 旧跳转 | 确认端口资产页仍挂新端口表。若旧端口表重新挂载，回查 H08～H10。 |

## 分享导入与工作区分发

**当前产品范围**　2026-12-24 产品确认 [SCOPE-18](../../edition-split/tasks/DEV-01.md#scope-18-增量复核)。六版均下线旧版 MITM V1（`HTTPHacker`），覆盖 SCOPE-02、08 对 G01、H11、H12 的旧判定。现行 MITM V2（`MITMHacker`）仍仅 Yakit 社区版、企业版保留，G02、H13、H14 不变。旧分享按 [Q07](../../edition-split/records/product-questions.md#scope-19-复核) 处理。

**SCOPE-19 · 不支持的 MITM 分享**　2026-12-24 发起人确认。六版均拒绝 V1 分享。V2 分享仅 Yakit 社区版、企业版支持，其他四版收到时同样拒绝。顶栏和 Web Fuzzer / 序列导入共用一处判断。

- 收到 [module/extract 的返回类型](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L105) 后，在 [HTTPFlowsExtract](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L147) 前提示“当前版本不支持导入此分享”，结束加载，允许再次操作。
- 拒绝时不写入 HTTP History，不发送 `send-to-tab` 或历史定位事件，不切换已有标签。已存数据不受影响。用两种协议值模拟验证，另回归两版 Yakit 的正常 V2 导入和原本支持的 Web Fuzzer、HTTP History 分享。

[ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L109) 按协议值 `httpHacker` 与 `mitm-hijack` 接收旧分享。枚举名分别是 `HTTPHacker` 和 `MITMHacker`，测试不要用枚举名当 `module`。调整分享格式、`send-to-tab` 或[工作区接收逻辑](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1649)时，需检查资源导入和 Web Fuzzer 导入两个入口。

顶栏和 Web Fuzzer 导入共用 [ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L105)。目标由服务端返回的 `module` 决定。回归时交叉检查两个入口与两种格式，覆盖标签不存在和已打开的情况。当前代码仍能跳转到 V1，拆版时需单独核对旧版导入限制。勿将普通 Web Fuzzer 或 HTTP History 分享改为统一打开 MITM。

[DEV-01 H11～H14 二次复核](../../edition-split/records/review-h.md#h11h14-二次复核) 已按代码层确认有条件可达。基线 `3000410f7`。离线模拟确认，`httpHacker` 和 `mitm-hijack` 的前端接收、路由分发、新建和切回标签均通过。真实服务端是否仍返回对应格式仍待核实。共用 [ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L94) 还有两个前端缺陷：未知 `module` 走 [default](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L114) 后不提示、不清除 loading；[handleHttpHistoryShare](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L145) 在提取成功后立刻关弹窗，[send-to-tab](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L151) 和[历史定位](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L157)失败没有捕获。这两处修一次即可覆盖 H11～H14，也影响 `fuzzer` 和 `DB_HTTPHistory` 导入。分析阶段不改业务代码。

[G01 旧版页](../../edition-split/records/review-gi.md#g01-复核记录)在源码 `3000410f7` 中仍有[首页旧版按钮](../../../app/renderer/src/main/src/pages/home/Home.tsx#L1178)。拆版时移除[旧版懒加载](../../../app/renderer/src/main/src/routes/newRoute.tsx#L273)及[路由分支](../../../app/renderer/src/main/src/routes/newRoute.tsx#L933)，检查[带参打开](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L990)、[工作区消息](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1666)、旧导航和标签恢复均不能拉起 V1。核查六版产物不再引入 V1 专属实现。

[H11 顶栏导入](../../edition-split/records/review-h.md#h11-复核记录)和 [H12 Web Fuzzer 导入](../../edition-split/records/review-h.md#h12-复核记录)都不能再打开 V1。源码中[顶栏](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L138)和[导入数据包 ID](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImportExportData/index.tsx#L182)仍能分发 `httpHacker`。历史提交 `89db50198` 曾支持生成该类分享，未验证今天仍有有效样本。保留通用导入器，旧格式须明确处理，避免转圈或空白标签。按 SCOPE-19 拒绝 V1 分享。

**容易误删的依赖**　V2 的[跳转方法 toMITMHacker](../../../app/renderer/src/main/src/pages/hacker/httpHacker.tsx#L33)定义在 V1 文件中，先分离并保留[首页](../../../app/renderer/src/main/src/pages/home/Home.tsx#L1240)与[公共菜单](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L417)的调用。[旧版切换按钮](../../../app/renderer/src/main/src/pages/mitm/MITMServerStartForm/MITMServerStartForm.tsx#L577)随 V1 下线。两版 Yakit 的 [V2](../../../app/renderer/src/main/src/pages/mitm/MITMHacker/MITMHacker.tsx#L37)仍用共用表单。回归[证书添加跳转全局配置](../../../app/renderer/src/main/src/pages/mitm/MITMServerStartForm/MITMFormAdvancedConfiguration.tsx#L549)、[空插件列表导入插件源](../../../app/renderer/src/main/src/pages/mitm/MITMServerHijacking/MITMPluginLocalList.tsx#L217)后按 [ID 导入并打开插件仓库](../../../app/renderer/src/main/src/pages/mitm/MITMPage.tsx#L1447)、[发送到 WS Fuzzer](#报文编辑器发送到-websocket-fuzzer)。两版 Yakit 和 Memfit 的[顶栏插件导入](menu.md#菜单栏资源导入)也要保留。

[DEV-01 G02](../../edition-split/records/review-gi.md#g02-复核记录) 已按 SCOPE-02 确认。[二次复核](../../edition-split/records/review-gi.md#g01g02-二次复核)记录兼容风险。基线 `3000410f7`，静态核对。当前页是 [YakitRoute.MITMHacker → MITMHacker](../../../app/renderer/src/main/src/routes/newRoute.tsx#L939)。yakitSE、irify、irifyEE、memfit 按产品范围排除本页；旧格式接收或历史导航仍是实施风险。yakit、yakitEE 可从菜单进入。Memfit 还可从顶栏导入。当前生成分享的只有 `fuzzer` 和 `DB_HTTPHistory`。提交 `0d2165cb3` 新增了 V2 接收分支，当前分支历史未找到对应生成点。irifyEE 若因[刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L946)露出本页，也须回查。

[DEV-01 H13](../../edition-split/records/review-h.md#h13-复核记录) 已确认 yakit、yakitEE 在流量提取成功且格式匹配时可打开。基线 `3000410f7`，静态核对。本项只查顶栏资源导入。yakit、yakitEE、memfit 能打开[导入分享数据](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L138)。提取后若 `module` 为 `mitm-hijack`，会打开当前 MITM 页。当前生成点没有该格式。当前分支历史未找到对应生成点。yakitSE、irify、irifyEE 不显示该顶栏入口。H14 的 Web Fuzzer 导入另计。yakit、yakitEE 页面本身仍可由菜单打开。

[DEV-01 H14](../../edition-split/records/review-h.md#h14-复核记录) 已确认 yakit、yakitEE 在流量提取成功且格式匹配时可打开。基线 `3000410f7`，静态核对。本项只查 Web Fuzzer / 序列导入。按产品范围，yakit、yakitEE、memfit 可打开 [HTTPFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)，再经[导入数据包 ID](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImportExportData/index.tsx#L182) 进入同一 ShareImport。提取后若 `module` 为 `mitm-hijack`，会打开当前 MITM 页。当前生成点没有该格式。当前分支历史未找到对应生成点。YAML 导入只改当前请求，不打开本页。序列并发模式会隐藏导入按钮。H13 的顶栏资源导入另计。

V1、V2 都挂载 [MITMPage](../../../app/renderer/src/main/src/pages/hacker/httpHacker.tsx#L11)。[HTTPFuzzerPage](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L226) 和 [RuleManagement](../../../app/renderer/src/main/src/pages/ruleManagement/RuleManagement.tsx#L58) 直接引用 `pages/mitm` 内公共组件。拆分时不要按目录整块剔除。导入成功后会发送 [历史页定位事件](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L157)，当前渲染端找不到接收方，验收时要同时检查导入后的数据展示。

## Codec 独立页与菜单内工具

[DEV-01 B01](../../edition-split/records/review-ab.md#b01-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.Codec → NewCodec](../../../app/renderer/src/main/src/routes/newRoute.tsx#L955)。简易版和 Memfit 的独立页不可达。Memfit 展开菜单仍可使用 [MenuCodec](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuCodec.tsx#L158)，该工具记在 `otherPaths`，不计入独立页可达。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733) | yakitSE 独立 Codec 页 | 确认仍无独立页入口。编辑器[就地编解码](../../../app/renderer/src/main/src/utils/encodec.tsx#L40)不打开该页。 |
| [Memfit 主菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[工具栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1716)、[标签栏搜索](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/FirstTabRouteMenu.tsx#L21) | memfit 独立 Codec 页 | 确认搜索和工具栏仍打不开独立页。 |
| [PublicMenu 工具区](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L520) | memfit 的 MenuCodec | 展开菜单后检查默认 Codec、切换 DNSLog 再切回，结果仍在菜单内显示。 |
| 其他四版菜单或工具栏 | yakit、yakitEE、irify、irifyEE 的独立页 | 按各版已核实入口打开 `NewCodec`。IRify 额外工具只有 Codec。 |

改菜单、路由或编解码接口时，分别回归独立页和 Memfit 菜单内工具。不能从 MenuCodec 能调用 `Codec`/`NewCodec` 接口推断独立页可达。

## Yso-Java Hack 独立页

[DEV-01 B12](../../edition-split/records/review-ab.md#b12-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.PayloadGenerater_New → JavaPayloadPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L982)。yakitSE、irify、irifyEE、memfit 不可达。yakit、yakitEE 保持可达。本页生成 YAK 后可[发送到 Yak Runner](../../../app/renderer/src/main/src/pages/payloadGenerater/NewJavaPayloadPage.tsx#L1127)。该跳转是否成立，取决于能否先打开本页或同样挂载 [PayloadCode](../../../app/renderer/src/main/src/pages/reverseServer/NewReverseServerPage.tsx#L427) 的反连服务器。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733) | yakitSE 的 Yso-Java Hack | 确认简易菜单、手动打开的 SimpleDetect 和标签栏仍打不开本页。 |
| [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1258)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2217)、[额外工具](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1706) | irify、irifyEE 的 Yso-Java Hack | 确认菜单、Codec 工具栏、标签栏搜索和 IRify 首页仍打不开本页。 |
| [Memfit 主菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[工具栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1716) | memfit 的 Yso-Java Hack | 确认搜索和工具栏仍打不开本页。MenuCodec 不计入本页。 |
| 社区反连分组、企业专家反连分组、首页非扫描快捷入口 | yakit、yakitEE 的本页 | 按各版已核实入口打开 `JavaPayloadPage`。 |

[反连服务器](../../../app/renderer/src/main/src/pages/reverseServer/NewReverseServerPage.tsx#L17)复用本页表单和代码组件，不会打开 `PayloadGenerater_New` 标签。irifyEE 插件刷新后可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。改菜单、路由或 `add-yak-running` 时，同时回归 [Yak Runner](#yak-runner-独立页)。B10 已确认 yakitSE、irify、irifyEE、memfit 当前可见入口打不开反连服务器。

## Yak Runner 独立页

[B 组二次复核](../../edition-split/records/review-ab.md#b01b12-二次复核)改动 B10 或 B12 的共用面板时，分别从这两页验证首次打开和复用已有标签。若新增 `facade-server` 发送方或旧导航恢复了上游入口，联查对应版本的 B02。

[DEV-01 B02](../../edition-split/records/review-ab.md#b02-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.YakScript → YakRunner](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1012)。yakitSE、irify、irifyEE 不可达。yakit、yakitEE、memfit 保持可达。IRify 的项目管理、代码审计、扫描和漏洞页是另一组路由，不计入本项。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733) | yakitSE 的 Yak Runner | 确认简易菜单和启动页仍打不开本页。 |
| [IRify 额外工具](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1706)、[标签栏附加项](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L59) | irify、irifyEE 的 Yak Runner | 确认工具栏仍只有 Codec，搜索不追加 Yak Runner。 |
| [Memfit 工具栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1716)、标签栏「+」 | memfit 的 Yak Runner | 确认工具栏和搜索仍能打开本页。 |
| 社区/企业工具栏、首页工具箱 | yakit、yakitEE 的本页 | 按各版已核实入口打开 `YakRunner`。 |

会首次打开本页的业务跳转来自共用 [PayloadCode](../../../app/renderer/src/main/src/pages/payloadGenerater/NewJavaPayloadPage.tsx#L1127)。Yso-Java Hack 和反连服务器都会挂载它。生成类型为 YAK 后发送 `add-yak-running`，由[工作区接收](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1655)后[打开或复用标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2028)。清单里这条路径目前只核实到 yakit、yakitEE。B12 已确认 yakitSE、irify、irifyEE 当前可见入口打不开 Yso-Java Hack。B10 已确认这三版当前可见入口也打不开反连服务器。irifyEE 若因已保存导航露出本页或反连相关页，也要回查本项。

## 域名资产页

[DEV-01 B03](../../edition-split/records/review-ab.md#b03-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.DB_Domain → DomainAssetPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1008)。yakitSE、irify、irifyEE 不可达。yakit、yakitEE、memfit 保持可达。基线的[两项发送操作](../../../app/renderer/src/main/src/pages/assetViewer/DomainAssetPage.tsx#L363)均为离开本页的跳转。Memfit 按 [SCOPE-20](#弱口令检测页) 去掉这两项，保留本页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版数据库分组](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2454)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733) | yakitSE 的域名页 | 确认简易菜单、手动打开的 SimpleDetect 和标签栏仍打不开本页。 |
| [IRify 社区数据库菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1299)、[展开菜单 IRify 分支](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L422)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2237) | irify、irifyEE 的域名页 | 确认数据库菜单仍只有报告，搜索和 IRify 首页仍打不开本页。 |
| 社区/企业数据库菜单、Memfit 数据库菜单、首页工具箱 | yakit、yakitEE、memfit 的本页 | 按各版已核实入口打开 `DomainAssetPage`。 |

`send-to-tab` 可打开流量历史和漏洞风险，没有本路由。插件结果页跳到端口和风险。irifyEE 插件刷新后可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。

## CVE 管理页

[DEV-01 B04](../../edition-split/records/review-ab.md#b04-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.DB_CVE → CVEViewer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1010)。yakitSE、irify、irifyEE 不可达。yakit、yakitEE、memfit 保持可达。顶栏「CVE 数据库」更新打开的是 [DatabaseUpdateModal](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1277)，不打开本页。该弹窗见 [A01](views.md#cve-数据库更新弹窗)。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版数据库分组](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2454)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[简易版顶栏设置](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L798) | yakitSE 的 CVE 管理页 | 确认简易菜单、手动打开的 SimpleDetect、标签栏和顶栏仍打不开本页。SimpleDetect 的「CVE合规类漏洞」只是扫描插件分组。 |
| [IRify 社区数据库菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1299)、[展开菜单 IRify 分支](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L422)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2237) | irify、irifyEE 的 CVE 管理页 | 确认数据库菜单仍只有报告，搜索和 IRify 首页仍打不开本页。顶栏仍可打开更新弹窗。 |
| 社区/企业数据库菜单、Memfit 数据库菜单、首页工具箱 | yakit、yakitEE、memfit 的本页 | 按各版已核实入口打开 `CVEViewer`。 |

`send-to-tab` 可打开流量历史和漏洞风险，没有本路由。插件结果页跳到端口和风险。[CVEViewer](../../../app/renderer/src/main/src/pages/cve/CVEViewer.tsx#L62) 只挂载 `CVETable`。irifyEE 插件刷新后可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。若简易版重新获得本页入口，同时回查 A01。

## 空间引擎页

[DEV-01 B05](../../edition-split/records/review-ab.md#b05-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.Space_Engine → SpaceEnginePage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1058)。yakitSE、irify、irifyEE、memfit 不可达。yakit、yakitEE 保持可达。调试页里的 [SpaceEngineOperator](../../../app/renderer/src/main/src/components/playground/spaceengine/SpaceEngineOperator.tsx#L29) 是另一套操作台，不打开本页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733) | yakitSE 的空间引擎页 | 确认简易菜单、手动打开的 SimpleDetect 和标签栏仍打不开本页。 |
| [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1258)、[展开菜单按一级名渲染](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2217) | irify、irifyEE 的空间引擎页 | 确认没有「安全工具」一级菜单，搜索和 IRify 首页仍打不开本页。 |
| [Memfit 主菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[工具栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1716) | memfit 的空间引擎页 | 确认搜索和工具栏仍打不开本页。 |
| 社区/企业安全工具菜单、首页工具箱 | yakit、yakitEE 的本页 | 按各版已核实入口打开 `SpaceEnginePage`。 |

`send-to-tab` 可打开流量历史和漏洞风险，没有本路由。插件结果页跳到端口和风险。端口扫描页引用的是空间引擎网络配置接口，不打开本页。irifyEE 插件刷新后可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。

## 指纹库页

[DEV-01 B06](../../edition-split/records/review-ab.md#b06-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.FingerprintManage → FingerprintManage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1096)。yakitSE、irify、irifyEE 不可达。yakit、yakitEE、memfit 保持可达。端口扫描的[指纹扫描配置](../../../app/renderer/src/main/src/pages/securityTool/newPortScan/NewPortScanExtraParamsDrawer.tsx#L338)会读取指纹分组，不打开本页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版数据库分组](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2454)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733) | yakitSE 的指纹库页 | 确认简易菜单、手动打开的 SimpleDetect 和标签栏仍打不开本页。 |
| [IRify 社区数据库菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1299)、[展开菜单 IRify 分支](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L422)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2237) | irify、irifyEE 的指纹库页 | 确认数据库菜单仍只有报告，搜索和 IRify 首页仍打不开本页。 |
| 社区/企业数据库菜单、Memfit 数据库菜单 | yakit、yakitEE、memfit 的本页 | 按各版已核实入口打开 `FingerprintManage`。 |

`send-to-tab` 可打开流量历史和漏洞风险，没有本路由。插件结果页跳到端口和风险。普通首页工具箱没有本页入口。端口扫描页通过 [grpcFetchLocalFingerprintGroupList](../../../app/renderer/src/main/src/pages/securityTool/newPortScan/NewPortScanExtraParamsDrawer.tsx#L28) 读取指纹分组，不挂载本页。irifyEE 插件刷新后可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。

## DNSLog 独立页

[DEV-01 B07](../../edition-split/records/review-ab.md#b07-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.DNSLog → DNSLogPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L976)。[SCOPE-23](../../edition-split/records/product-questions.md#scope-23-复核) 替代 SCOPE-22，IRify 社区版保留独立页和现有跳转。yakit、yakitEE、memfit 继续保留，yakitSE、irifyEE 仍无正常入口。

**当前源码**　IRify 社区版和 Memfit 走社区菜单的 [PublicMenu](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L522)，展开后可用 [MenuDNSLog](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L527)。有记录时，两处[详情按钮](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuDNSLog.tsx#L291)使用[同一处理函数](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuDNSLog.tsx#L382)，窄屏下还有[查看访问记录](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuDNSLog.tsx#L341)。这些操作都能打开独立页。反连设置里的 [DNSLog 全局配置](../../../app/renderer/src/main/src/pages/settings/settingsContent/reverse/ReverseSettings.tsx#L243)只改地址和口令，不打开本页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[HeardMenu 分支](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L534)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733) | yakitSE 的 DNSLog 独立页 | 确认简易菜单、手动打开的 SimpleDetect 和标签栏仍打不开本页，也没有菜单内 DNSLog 工具。 |
| [IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2217)、[自定义菜单隐藏](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L736) | irifyEE 的 DNSLog 独立页 | 确认专家菜单、搜索和 IRify 首页仍打不开本页，也没有菜单内 DNSLog 工具。 |
| 社区反连菜单、企业专家反连菜单、首页快捷入口 | yakit、yakitEE 的本页 | 按各版已核实入口打开 `DNSLogPage`。 |
| [PublicMenu 工具区](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L527)、[MenuDNSLog 跳转](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuDNSLog.tsx#L217) | irify、yakit、memfit 共用的菜单工具 | IRify 社区版有记录时，核对“详情”和窄屏下的“查看访问记录”均可通过[工作区分发](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1678)打开独立页。Yakit 社区版与 Memfit 的跳转不变。 |

`send-to-tab` 打开本页的发送方目前只有 MenuDNSLog。插件结果页跳到端口和风险。irifyEE 插件刷新后可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。

## ICMP-SizeLog 页

[DEV-01 B08](../../edition-split/records/review-ab.md#b08-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.ICMPSizeLog → ICMPSizeLoggerPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L978)。yakitSE、irify、irifyEE、memfit 不可达。yakit、yakitEE 保持可达。本页没有类似 [MenuDNSLog](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L527) 的菜单内工具；展开菜单工具区只有 Codec 和 DNSLog。展开菜单的 [ICMP-SizeLog 项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L290)只在一级菜单为「反连」时渲染。[ICMPSizeLoggerPage](../../../app/renderer/src/main/src/pages/icmpsizelog/ICMPSizeLoggerPage.tsx#L30) 只查询本机 ICMP 触发记录，不跳到其他页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733) | yakitSE 的 ICMP-SizeLog 页 | 确认简易菜单、手动打开的 SimpleDetect 和标签栏仍打不开本页。简易菜单没有首页，普通首页工具箱不会出现。 |
| [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1258)、[展开菜单按一级名渲染](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2217) | irify、irifyEE 的 ICMP-SizeLog 页 | 确认菜单、Codec 工具栏、标签栏搜索和 IRify 首页仍打不开本页。展开菜单的 DNSLog 工具不能打开本页。 |
| [Memfit 主菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[工具栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1716) | memfit 的 ICMP-SizeLog 页 | 确认搜索和工具栏仍打不开本页。展开菜单没有「反连」一级项。 |
| 社区反连菜单、企业专家反连菜单、首页工具箱 | yakit、yakitEE 的本页 | 按各版已核实入口打开 `ICMPSizeLoggerPage`。 |

`send-to-tab` 可打开流量历史、漏洞风险和 DNSLog，没有本路由。插件结果页跳到端口和风险。irifyEE 插件刷新后可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。B09 的 TCP-PortLog 与本页同属反连分组，入口模式相近，但仍按独立页分别判断。

## TCP-PortLog 页

[DEV-01 B09](../../edition-split/records/review-ab.md#b09-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.TCPPortLog → RandomPortLogPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L980)。yakitSE、irify、irifyEE、memfit 不可达。yakit、yakitEE 保持可达。本页申请随机端口并查询 TCP 反连记录。端口扫描 `Mod_ScanPort`、端口表 `DB_Ports`、端口监听器 `ShellReceiver` 是另外的页面。本页没有类似 [MenuDNSLog](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L527) 的菜单内工具。展开菜单的 [TCP-PortLog 项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L301)只在一级菜单为「反连」时渲染。[RandomPortLogPage](../../../app/renderer/src/main/src/pages/randomPortLog/RandomPortLogPage.tsx#L33) 不跳到其他页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[简易版端口表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2464) | yakitSE 的 TCP-PortLog 页 | 确认简易菜单、手动打开的 SimpleDetect、端口表和标签栏仍打不开本页。简易菜单没有首页，普通首页工具箱不会出现。 |
| [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1258)、[展开菜单按一级名渲染](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2217) | irify、irifyEE 的 TCP-PortLog 页 | 确认菜单、Codec 工具栏、标签栏搜索和 IRify 首页仍打不开本页。展开菜单的 DNSLog 工具不能打开本页。 |
| [Memfit 主菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[工具栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1716)、[Memfit 端口表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1334) | memfit 的 TCP-PortLog 页 | 确认搜索、工具栏和端口表仍打不开本页。展开菜单没有「反连」一级项。 |
| 社区反连菜单、企业专家反连菜单、首页工具箱 | yakit、yakitEE 的本页 | 按各版已核实入口打开 `RandomPortLogPage`。 |

`send-to-tab` 可打开流量历史、漏洞风险和 DNSLog，没有本路由。插件结果页跳到端口表和风险。irifyEE 插件刷新后可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。B10 的反连服务器与本页同属反连分组，入口模式相近，但仍按独立页分别判断。

## 反连服务器页

[DEV-01 B10](../../edition-split/records/review-ab.md#b10-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.ReverseServer_New → NewReverseServerPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L984)。yakitSE、irify、irifyEE、memfit 不可达。yakit、yakitEE 保持可达。本页启动 Facade 反连服务，并挂载共用 [PayloadCode](../../../app/renderer/src/main/src/pages/reverseServer/NewReverseServerPage.tsx#L427)。Yso-Java Hack 可在该页内[直接启动 FacadeServer](../../../app/renderer/src/main/src/pages/payloadGenerater/NewJavaPayloadPage.tsx#L273)，不会打开本路由。[反连设置](../../../app/renderer/src/main/src/pages/settings/settingsContent/reverse/ReverseSettings.tsx#L233)只改桥接和 DNSLog 配置。工作区保留 [`facade-server` 接收分支](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1654)，当前没有发送方。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733) | yakitSE 的反连服务器页 | 确认简易菜单、手动打开的 SimpleDetect 和标签栏仍打不开本页。简易菜单没有首页，普通首页工具箱不会出现。 |
| [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1258)、[展开菜单按一级名渲染](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2217) | irify、irifyEE 的反连服务器页 | 确认菜单、Codec 工具栏、标签栏搜索和 IRify 首页仍打不开本页。展开菜单的 DNSLog 工具不能打开本页。 |
| [Memfit 主菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[工具栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1716) | memfit 的反连服务器页 | 确认搜索和工具栏仍打不开本页。Memfit 的 Yak Runner 另有工具栏入口。 |
| 社区反连菜单、企业专家反连菜单、首页工具箱 | yakit、yakitEE 的本页 | 按各版已核实入口打开 `NewReverseServerPage`。生成 YAK 后仍可跳到 Yak Runner。 |

`send-to-tab` 的现有发送方打开 Web Fuzzer、DNSLog、Yak Runner 等页面，没有 `facade-server`。若后续出现该发送方，须回查本项和 [Yak Runner](#yak-runner-独立页)。irifyEE 插件刷新后可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。B11 的端口监听器与本页同属反连分组，入口模式相近，但仍按独立页分别判断。

## 端口监听器页

[DEV-01 B11](../../edition-split/records/review-ab.md#b11-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.ShellReceiver → ShellReceiver](../../../app/renderer/src/main/src/routes/newRoute.tsx#L986)。yakitSE、irify、irifyEE、memfit 不可达。yakit、yakitEE 保持可达。本页开启端口监听并生成反弹 Shell 命令。端口扫描 `Mod_ScanPort`、端口表 `DB_Ports`、TCP-PortLog 是另外的页面。本页没有类似 [MenuDNSLog](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L527) 的菜单内工具。展开菜单的 [端口监听器项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L344)只在一级菜单为「反连」时渲染。[ShellReceiver](../../../app/renderer/src/main/src/pages/reverseShellReceiver/shellReceiver.tsx#L445) 只启动监听、生成反弹命令并交互，不跳到其他页。`listening-port` 与 `GenerateReverseShellCommand` 目前只在本页目录调用。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[简易版端口表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2464) | yakitSE 的端口监听器页 | 确认简易菜单、手动打开的 SimpleDetect、端口表和标签栏仍打不开本页。简易菜单没有首页，普通首页工具箱不会出现。 |
| [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1258)、[展开菜单按一级名渲染](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2217) | irify、irifyEE 的端口监听器页 | 确认菜单、Codec 工具栏、标签栏搜索和 IRify 首页仍打不开本页。展开菜单的 DNSLog 工具不能打开本页。 |
| [Memfit 主菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[工具栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1716)、[Memfit 端口表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1334)、[Memfit 固定标签](../../../app/renderer/src/main/src/routes/newRoute.tsx#L668) | memfit 的端口监听器页 | 确认搜索、工具栏和端口表仍打不开本页。菜单和标签栏搜索都没有首页，普通首页工具箱不会出现。展开菜单没有「反连」一级项。 |
| 社区反连菜单、企业专家反连菜单、首页工具箱 | yakit、yakitEE 的本页 | 按各版已核实入口打开 `ShellReceiver`。 |

`send-to-tab` 可打开流量历史、漏洞风险和 DNSLog，没有本路由。插件结果页跳到端口表和风险。irifyEE 插件刷新后可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。

## 审计项目管理页

[DEV-01 C01](../../edition-split/records/review-c.md#c01-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.YakRunner_Project_Manager → YakRunnerProjectManager](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1066)。SCOPE-14 后仅 irify、irifyEE 保留。本页管理 SSA 审计项目。软件里的[项目列表](../../../app/renderer/src/main/src/pages/softwareSettings/ProjectManage.tsx#L720)是另一页。展开菜单的 [项目管理项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L356)只在一级菜单为「代码审计」时渲染。[YakRunnerProjectManager](../../../app/renderer/src/main/src/pages/YakRunnerProjectManager/YakRunnerProjectManager.tsx#L18) 展示审计项目表，支持打开编译弹窗和[手动迁移旧项目数据](startup.md#项目数据迁移)。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [社区经典菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1342)、[扫描菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1503)、[展开菜单按一级名渲染](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)、[社区自定义只编辑常用插件](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L555) | yakit 的审计项目管理页 | 确认经典、扫描、专家菜单、标签栏搜索、普通首页工具箱和自定义菜单仍打不开本页。顶栏「项目管理」仍打开软件项目列表。 |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[启动时请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2968) | yakitSE 的审计项目管理页 | 确认简易菜单、手动打开的 SimpleDetect 和标签栏仍打不开本页。简易菜单没有首页，普通首页工具箱不会出现。 |
| [Memfit 主菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[工具栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1716)、[Memfit 固定标签](../../../app/renderer/src/main/src/routes/newRoute.tsx#L668) | memfit 的审计项目管理页 | 确认搜索、工具栏和 Yak Runner 仍打不开本页。展开菜单没有「代码审计」一级项。 |
| IRify 代码审计菜单、IRify 首页 | irify、irifyEE 的本页 | 按各版已核实入口打开 `YakRunnerProjectManager`。 |
| [企业菜单读写](menu.md#企业菜单读写) | yakitEE 的 C01、C08、C10 | 检查三项不能添加，已有旧项隐藏且不能打开。普通项目列表仍可用，旧 SSA 迁移另查 J05。 |

`send-to-tab` 可打开代码扫描、代码审计、AI 代码审计和审计漏洞，没有本路由。[Java 反编译](#java-反编译页)编译完成后可跳到本页，按当前范围仅计两版 IRify。

## 代码扫描页

[DEV-01 C02](../../edition-split/records/review-c.md#c02-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.YakRunner_Code_Scan → YakRunnerCodeScan](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1060)。yakitSE 不可达。SCOPE-07 仅保留 irify、irifyEE 独立页。本页执行 SyntaxFlow 扫描并查看结果。代码审计 `YakRunner_Audit_Code`、扫描历史 `YakRunner_ScanHistory`、审计漏洞 `YakRunner_Audit_Hole` 是另外的页面。展开菜单的 [代码扫描项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L383)只在一级菜单为「代码审计」时渲染。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[启动时请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2968)、[简易版设置菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L798) | yakitSE 的代码扫描页 | 确认简易菜单、手动打开的 SimpleDetect、标签栏和设置菜单仍打不开本页。简易菜单没有首页，IRify 首页不会出现。 |
| [顶栏风险详情](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2843)、SimpleDetect 结果 | yakitSE 的代码扫描页 | 顶栏没有直接打开代码扫描的入口。SimpleDetect 默认展示普通风险，审计风险表的查看全部指向 C06。 |
| IRify 代码审计菜单、IRify 首页、企业自定义系统功能、代码审计项目列表、[项目管理列表](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L2834) | irify、irifyEE 的本页 | 按各版已核实入口打开 `YakRunnerCodeScan`。 |

`send-to-tab` 可以接收本路由，当前发送方没有发出该类型。页内任务列表只在本页已经打开后恢复任务。C03 已确认简易版打不开代码审计页。C04 已确认简易版打不开项目历史页。C05 已确认简易版打不开规则管理页。C06 已确认简易版打不开审计漏洞页。C09 已确认简易版打不开 AI Agent。若后续发现简易版能打开对应上游页，须回查本项。

## 代码审计页

[DEV-01 C03](../../edition-split/records/review-c.md#c03-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.YakRunner_Audit_Code → YakRunnerAuditCode](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1062)。yakitSE 不可达。SCOPE-07 仅保留 irify、irifyEE 独立页。本页打开 SSA 编译产物并做代码审计。代码扫描 `YakRunner_Code_Scan`、项目历史 `YakRunner_ScanHistory`、审计漏洞 `YakRunner_Audit_Hole`、SSA 编译历史 `SSA_Compile_History` 是另外的页面。展开菜单的 [代码审计项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L365)只在一级菜单为「代码审计」时渲染。页内快捷键只在本页已打开后生效。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[启动时请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2968)、[简易版设置菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L798) | yakitSE 的代码审计页 | 确认简易菜单、手动打开的 SimpleDetect、标签栏和设置菜单仍打不开本页。简易菜单没有首页，IRify 首页不会出现。 |
| [顶栏风险详情](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2843)、数据库风险表详情 | yakitSE 的代码审计页 | 即使三个字段齐全，顶栏未传 [isShowExtra](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2990)，[内层详情](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L3014)也没有代码跳转回调。数据库风险表显示普通详情。 |
| IRify 代码审计菜单、IRify 首页、企业自定义系统功能、SSA 编译历史 | irify、irifyEE 的本页 | 按各版已核实入口打开 `YakRunnerAuditCode`。 |

`send-to-tab` 可以接收本路由，当前发送方没有发出该类型。AI 代码块引用只在本页已打开后定位文件。C02 已确认简易版当前操作打不开代码扫描页。C04 已确认简易版打不开项目历史页。C05 已确认简易版打不开规则管理页。C06 已确认简易版打不开审计漏洞页。C09 已确认简易版打不开 AI Agent。若 C07 的附加操作变为可见，复验代码定位能否打开本页。

## 项目历史页

[DEV-01 C04](../../edition-split/records/review-c.md#c04-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.YakRunner_ScanHistory → YakRunnerScanHistory](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1068)。yakitSE 不可达。SCOPE-07 仅保留 irify、irifyEE 独立页。本页按项目查看 SSA 扫描和编译历史。代码审计 `YakRunner_Audit_Code`、审计项目管理 `YakRunner_Project_Manager`、代码扫描 `YakRunner_Code_Scan`、SSA 编译历史 `SSA_Compile_History` 是另外的页面。六版菜单都没有本路由。[PrivateAllMenus](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1994) 也未登记本路由。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[启动时请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2968)、[简易版设置菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L798) | yakitSE 的项目历史页 | 确认简易菜单、手动打开的 SimpleDetect、标签栏和设置菜单仍打不开本页。简易菜单没有首页，IRify 首页不会出现。 |
| [审计项目列表](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L2642)、代码审计[文件树抽屉](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/RunnerFileTree/RunnerFileTree.tsx#L721)、[审计项目管理页](../../../app/renderer/src/main/src/pages/YakRunnerProjectManager/YakRunnerProjectManager.tsx#L43) | yakitSE 的项目历史页 | 确认简易版仍打不开项目管理和代码审计，因此到不了项目列表。 |
| [审计抽屉](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/RunnerFileTree/RunnerFileTree.tsx#L721)、[项目管理列表](../../../app/renderer/src/main/src/pages/YakRunnerProjectManager/YakRunnerProjectManager.tsx#L43) | C01、C03、C04 均仅两版 IRify | [项目行](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L2958)在 C03 打开历史，在 C01 切换展开。两版 IRify 回归扫描与历史图标。仅 C01 有[编译记录展开区](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L3084)，分别核对 C02、C03、C04。 |

`send-to-tab` 不接收本路由。本页打开后可以再跳到代码扫描、代码审计和报告页。C01、C03 已确认简易版当前操作打不开项目管理和代码审计。C05 已确认简易版打不开规则管理页。C06 已确认简易版打不开审计漏洞页。C09 已确认简易版打不开 AI Agent。若新增 C01 或 C03 入口，联查项目历史。

## 规则管理页

[DEV-01 C05](../../edition-split/records/review-c.md#c05-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.Rule_Management → RuleManagement](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1076)。yakitSE 在正常流程下不可达，见[历史风险复核](#c05-简易版历史风险)。SCOPE-07 仅保留 irify、irifyEE 独立页。本页管理 SyntaxFlow 规则。代码扫描 `YakRunner_Code_Scan`、代码审计 `YakRunner_Audit_Code`、审计漏洞 `YakRunner_Audit_Hole`、SSA 风险详情是另外的页面或弹窗。展开菜单的 [规则管理项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L392)只在一级菜单为「代码审计」时渲染。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[启动时请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2968)、[简易版设置菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L798) | yakitSE 的规则管理页 | 确认简易菜单、手动打开的 SimpleDetect、标签栏和设置菜单仍打不开本页。简易菜单没有首页，IRify 首页不会出现。 |
| 顶栏 [SSA 风险详情](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L3065)、数据库[风险表详情](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L1897)、SimpleDetect 的 [普通 risk 查看全部](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L591) | yakitSE 的规则管理页 | 确认风险表详情和 SimpleDetect 普通风险结果仍不跳本页。正常连接时旧记录不进通知。若通知中有符合条件的记录，扫描规则可跳到 C05。 |
| IRify 代码审计菜单、IRify 首页、企业自定义系统功能、SSA 风险详情扫描规则 | irify、irifyEE 的本页 | 按各版已核实入口打开 `RuleManagement`。从风险详情进入时需有带扫描规则的记录。 |

C05 没有直接绑定打开 C09 的按钮，详见[简易版 AI Agent](ai-resources.md#简易版-ai-agent)。

### C05 简易版历史风险

[DEV-01 深入复核](../../edition-split/records/review-c.md#c05-历史风险复核)沿用正常操作不可达。旧项目可能保存满足条件的普通风险。正常初始化后，顶栏只列出起始 ID 之后的记录。保留异常恢复与切库兼容路径。

1. **数据来源**　Yakit `3000410f7` 的[简易版连接流程](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1703)跳过项目选择。引擎按[工作目录](../../../app/main/filePath.js#L130)和[启动环境](../../../app/main/handlers/utils/engineSessionRuntime.js#L19)定位项目。未单独指定简易版数据库名，不能假定与其他版本共库或隔离。
2. **历史写入**　本机 Yaklang 源码 `9b5b45f7fe` 曾把 [ResultID、Variable、ProgramName](https://github.com/yaklang/yaklang/blob/9b5b45f7fe5aab6f1dcbf1dcf27a03484da9c7a5/common/yak/ssaapi/sf_result_risk.go#L70-L73) 写到[项目库普通 Risk](https://github.com/yaklang/yaklang/blob/9b5b45f7fe5aab6f1dcbf1dcf27a03484da9c7a5/common/yakgrpc/yakit/risk_exports.go#L558-L578)。[e38de835d0](https://github.com/yaklang/yaklang/commit/e38de835d0432112cf8f8524cae1a3fd219448e5) 改用 SSARisk。对照引擎 `b0aecae78a` 的 [SSA 通知](https://github.com/yaklang/yaklang/blob/b0aecae78a3f44b2e12ee0076bd6b1616f94f0be/common/yakgrpc/grpc_ssa_risk.go#L117-L139)和[普通风险通知](https://github.com/yaklang/yaklang/blob/b0aecae78a3f44b2e12ee0076bd6b1616f94f0be/common/yakgrpc/grpc_assets.go#L642-L662)分开查询。[简易版顶栏](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L376)使用后者。未发现 SimpleDetect 正常流程把 SSA 结果写回这三个普通风险字段。未核定用户实际安装的引擎版本。
3. **通知筛选**　[初查](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2742)按 ID 降序取 1 条，[普通风险查询](https://github.com/yaklang/yaklang/blob/b0aecae78a3f44b2e12ee0076bd6b1616f94f0be/common/yakgrpc/yakit/risk.go#L297-L325)默认排除待验证记录。[刷新](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2713)传入起始 ID，[引擎](https://github.com/yaklang/yaklang/blob/b0aecae78a3f44b2e12ee0076bd6b1616f94f0be/common/yakgrpc/yakit/risk.go#L388-L406)只取 ID 更大、通过过滤的最新 5 条。列表含已读记录，未读数另算。标为未读不会改变 ID。顶栏[查看全部](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2886)打开普通风险表，不能绕过通知列表进入 C05。
4. **点击详情**　[按 ID 重查](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2832)后，[字段映射](https://github.com/yaklang/yaklang/blob/b0aecae78a3f44b2e12ee0076bd6b1616f94f0be/common/schema/risk.go#L255-L257)把 Variable 转成 SyntaxFlowVariable。[判断函数](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/riskTableUtils.ts#L95)检查三个字段的 JavaScript 真值。[主进程](../../../app/main/ipc.js#L14)把 64 位整数转成字符串，`"0"` 也为真。另两个字符串为空仍不通过。详情的[扫描规则](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L3065)可[打开或复用规则管理](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1097)，顶栏未传 `isShowExtra`，不会显示直接进入 C03 的按钮。

**回归边界**　[首次查询失败](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2751)时，初始值 0 可能保留，后续查询成功可显示旧记录。[推送切库](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1084)若只重建[工作区](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L2063)并保留顶栏，刷新可能沿用前一项目的 ID。先核对是否切库、顶栏是否重挂载、起始 ID 与返回记录 ID，再核对详情字段。未确认简易版常规操作能触发这种切库。即使打开 C05，也要按[规则结果](../../../app/renderer/src/main/src/pages/ruleManagement/template.tsx#L1183)是否实际出现、是否有可选记录和[附加操作](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1559)分步复验。

## 审计漏洞页

[DEV-01 C06](../../edition-split/records/review-c.md#c06-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.YakRunner_Audit_Hole → YakRunnerAuditHole](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1082)。yakitSE 不可达。SCOPE-07 仅保留 irify、irifyEE 独立页。本页按运行 ID 或筛选条件查看 SSA 审计漏洞。代码扫描 `YakRunner_Code_Scan`、代码审计 `YakRunner_Audit_Code`、规则管理 `Rule_Management`、SSA 审计风险详情弹窗 `YakitAuditRiskDetails` 是另外的页面或弹窗。展开菜单的 [审计漏洞项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L401)只在一级菜单为「代码审计」时渲染。本页打开后可以再跳到代码审计和规则管理。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[启动时请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2968)、[简易版设置菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L798) | yakitSE 的审计漏洞页 | 确认简易菜单、手动打开的 SimpleDetect、标签栏和设置菜单仍打不开本页。简易菜单没有首页，IRify 首页不会出现。 |
| SimpleDetect 的 [普通 risk 查看全部](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L591)、简易版顶栏 [UIOpRisk 查看全部](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2886)、[ssa-risk 查看全部](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L654) | yakitSE 的审计漏洞页 | 确认 SimpleDetect 普通风险结果和简易版顶栏仍打开漏洞与风险。若结果出现 `ssa-risk` 标签，查看全部会打开本页。 |
| IRify 代码审计菜单、IRify 首页、IRify 顶栏查看全部、企业自定义系统功能、代码扫描或规则管理的 `ssa-risk` 查看全部 | irify、irifyEE 的本页 | 按各版已核实入口打开 `YakRunnerAuditHole`。从扫描结果进入时需先打开代码扫描或规则管理。 |

`send-to-tab` 可以接收本路由；当前发出该类型的只有 IRify 顶栏。C02、C05 已确认简易版当前操作打不开代码扫描和规则管理。C07 已确认简易版打不开 SSA 审计风险详情。C09 已确认简易版打不开 AI Agent。若 SimpleDetect 结果出现 `ssa-risk` 标签，须回查本项。

## AI 代码审计页

[DEV-01 C08](../../edition-split/records/review-c.md#c08-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.Irify_AI_Code_Audit → IrifyAiCodeAuditPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1064)。SCOPE-14 后仅 irify、irifyEE 保留。本页用 AI 做代码审计。代码审计 `YakRunner_Audit_Code`、AI Agent `AI_Agent`、审计项目管理、代码扫描是另外的页面。展开菜单的 [AI 代码审计项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L374)只在一级菜单为「代码审计」时渲染。页内快捷键只在本页已打开后生效。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [社区版经典菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1342)、[Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[普通首页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L932) | yakit、yakitSE、memfit 的本页 | 确认这三版菜单、标签栏搜索、首页和自定义菜单仍打不开本页。 |
| 代码审计页 [AI 按钮](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/YakRunnerAuditCode.tsx#L988) | 两版 IRify 的本页 | 确认 IRify 仍跳到本页。非 IRify 源码中的 `openAIForge` 走独立会话，相关上游已被排除。 |
| IRify 菜单与首页、[编译进度 AI 按钮](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/YakRunnerAuditCode.tsx#L988) | irify、irifyEE | C01、C02、C03、C10 共用编译进度。只有 IRify 分支在项目路径有效时从这里打开 C08。yakitEE 需限制旧菜单和消息打开 C08，独立 AI 会话另见 [C09](ai-resources.md#移除审计入口对-ai-会话的影响)。 |

`send-to-tab` 可以接收本路由，当前发送方没有发出该类型。AI 代码块引用、文件列表、报告完成卡片和操作栏只在本页已经打开后定位文件。C03 已确认简易版当前操作打不开代码审计页。C09 已确认简易版打不开 AI Agent。若后续发现简易版 AI 会话能打开本页，须回查本项。

## Java 反编译页

[DEV-01 C10](../../edition-split/records/review-c.md#c10-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.Yak_Java_Decompiler → YakJavaDecompiler](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1086)。SCOPE-14 后仅 irify、irifyEE 保留。本页反编译 Java 项目。审计项目管理 `YakRunner_Project_Manager`、代码审计 `YakRunner_Audit_Code`、Yak Runner `YakScript` 是另外的页面。展开菜单的 [Java 反编译项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L410)只在一级菜单为「代码审计」时渲染。本页编译完成后可跳到审计项目管理页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [社区版经典菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1342)、[Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[普通首页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L932) | yakit、yakitSE、memfit 的本页 | 确认这三版菜单、标签栏搜索、首页、设置菜单和自定义菜单仍打不开本页。Yak Runner 文件树仍不跳到本页。 |
| IRify 代码审计菜单、IRify 首页 | irify、irifyEE 的本页 | 按各版已核实入口打开 `YakJavaDecompiler`。 |
| 编译完成后的 [查看提示](../../../app/renderer/src/main/src/pages/yakJavaDecompiler/RunnerFileTree/RunnerFileTree.tsx#L326) | 已能打开本页的版本的审计项目管理页 | 确认编译完成后仍跳到 `YakRunner_Project_Manager`。yakitEE 按 SCOPE-14 同时排除来源页和目标页。 |

`send-to-tab` 不接收本路由。C01 结论保持不变。

## 端口资产页

[DEV-01 D01](../../edition-split/records/review-df.md#d01-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.DB_Ports → PortAssetTable](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1006)。irify、irifyEE 不可达。yakit、yakitEE、yakitSE、memfit 保持可达。本页查看已保存的端口资产。端口扫描 `Mod_ScanPort`、弱口令检测 `Mod_Brute`、旧端口表 `pages/portscan/PortTable` 是另外的页面或组件。展开菜单的端口项只在一级菜单为「数据库」且非 IRify 时渲染。[PortAssetTable](../../../app/renderer/src/main/src/pages/assetViewer/PortAssetPage.tsx#L34) 在基线中可跳到漏洞检测和弱口令检测。Memfit 按 [SCOPE-20](#弱口令检测页) 去掉这两项，保留端口表。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [IRify 社区数据库菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1299)、[展开菜单 IRify 分支](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L422)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2237) | irify、irifyEE 的端口资产页 | 确认数据库菜单仍只有报告，搜索和 IRify 首页仍打不开本页。 |
| 插件结果页的 [port 标签](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L134) 与 [端口资产管理按钮](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L331) | 能产生 `port` 结果的版本的本页 | 确认结果标签为 `port` 时仍可跳到本页。IRify 当前打不开 SimpleDetect、端口扫描和空间引擎。 |
| 社区/企业数据库菜单、简易版数据库菜单、Memfit 数据库菜单 | yakit、yakitEE、yakitSE、memfit 的本页 | 按各版已核实入口打开 `PortAssetTable`。 |

`send-to-tab` 可打开流量历史和漏洞风险，没有本路由。HTTP History 使用 [WebTree](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L30)。旧端口表当前界面未挂载。H08 已确认该路径排除。irifyEE 的[刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L946)和插件刷新后都可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。[PortTable](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L14) 从本页文件导入公共组件，移除本页路由前先分离这些导出。

## 端口扫描页

[DEV-01 D02](../../edition-split/records/review-df.md#d02-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.Mod_ScanPort → NewPortScan](../../../app/renderer/src/main/src/routes/newRoute.tsx#L959)。yakitSE、irify、irifyEE、memfit 不可达。yakit、yakitEE 保持可达。本页做端口和指纹扫描。简易检测 `SimpleDetect`、端口资产页 `DB_Ports`、弱口令检测 `Mod_Brute` 是另外的页面。展开菜单的 [端口扫描项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L133)只在一级菜单为「安全工具」时渲染。能跳到本页的右键菜单只在旧查看器 [WebsiteTreeViewer](../../../app/renderer/src/main/src/pages/yakitStore/viewers/WebsiteTree.tsx#L472)，它只挂在 [PluginResultUI](../../../app/renderer/src/main/src/pages/yakitStore/viewers/base.tsx#L618)。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2419)、[额外工具限制](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)、[启动时请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2968) | yakitSE 的端口扫描页 | 确认简易菜单、SimpleDetect 结果页和端口表仍打不开本页。SimpleDetect 复用扫描参数，不打开本页。 |
| [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1258)、[展开菜单按一级名渲染](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2217) | irify、irifyEE 的端口扫描页 | 确认没有「安全工具」一级菜单，搜索和 IRify 首页仍打不开本页。 |
| [Memfit 主菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1303)、[工具栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1716)、[Memfit 端口表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1334) | memfit 的端口扫描页 | 确认搜索、工具栏和端口表仍打不开本页。BAS 实验室和调试页若下发 `website-trees`，须回查本项。 |
| 社区/企业安全工具菜单、首页快捷操作 | yakit、yakitEE 的本页 | 按各版已核实入口打开 `NewPortScan`。 |

`send-to-tab` 不接收本路由。HTTP History 和插件结果页使用 [WebTree](../../../app/renderer/src/main/src/components/WebTree/WebTree.tsx#L21)。新流量处理遇到 `website-trees` 时只保存网站数据。基线端口表右键可跳到漏洞检测和弱口令检测，Memfit 按 SCOPE-20 去掉两项。H05 已确认旧网站树路径排除。irifyEE 的[刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L946)和插件刷新后都可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。[SimpleDetect](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L23) 从本页文件导入默认配置，简易版仍依赖该模块。

## 弱口令检测页

[DEV-01 D03](../../edition-split/records/review-df.md#d03-复核记录) 已确认。基线 `3000410f7`，静态核对。独立页是 [YakitRoute.Mod_Brute → NewBrute](../../../app/renderer/src/main/src/routes/newRoute.tsx#L966)。irify、irifyEE 不可达。yakit、yakitEE、yakitSE 保持可达。Memfit 按 SCOPE-09 排除本页。本页做弱口令检测。端口扫描 `Mod_ScanPort`、端口资产页 `DB_Ports`、域名资产页 `DB_Domain` 是另外的页面。展开菜单的 [弱口令检测项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L200)只在一级菜单为「安全工具」时渲染。简易版可从端口表右键「发送到爆破」进入，不依赖安全工具菜单。

**SCOPE-09 · 产品确认**　Memfit 不提供弱口令检测独立页。保留端口、域名资产页和共用表格。当前源码的端口表[行右键](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L407)和[批量菜单](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L531)、域名表[下拉菜单](../../../app/renderer/src/main/src/pages/assetViewer/DomainAssetPage.tsx#L358)仍有「发送到爆破」。拆版时需限制这些入口和[工作区跳转](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L970)，避免在 Memfit 打开该页。

**[SCOPE-20 · Q06 资产操作](../../edition-split/records/product-questions.md#q06-资产操作复核)**　2026-12-24 发起人转述产品决定并确认三处范围。Memfit 的端口行右键、端口批量、域名批量均去掉“发送到爆破”（弱口令检测）和“发送到漏洞检测”（漏洞扫描）。

- [端口行右键](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L407)和[批量发送](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L534)共用[两项菜单数据](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L398)。[域名批量发送](../../../app/renderer/src/main/src/pages/assetViewer/DomainAssetPage.tsx#L358)单独定义这两项。拆版后 Memfit 不显示空按钮或空右键菜单，保留两张表的查询、选择、刷新和导出功能。
- 弱口令检测页仍按 SCOPE-09 排除。保留[专项漏洞检测页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L961)。[HTTP History 流量右键](../../../app/renderer/src/main/src/components/HTTPFlowTable/useHTTPFlowTableContextMenu.tsx#L860)和 [Web Fuzzer](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3717) 的数据包扫描选中带关键词分组时仍会[打开 PoC](../../../app/renderer/src/main/src/pages/packetScanner/PacketScanner.tsx#L43)。Q06 限于资产表，不扩大到其他页面的批量操作。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1258)、[展开菜单按一级名渲染](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)、[IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2217) | irify、irifyEE 的弱口令检测页 | 确认没有「安全工具」一级菜单，搜索和 IRify 首页仍打不开本页。 |
| 端口表 [发送到爆破](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L434)、域名表 [发送到爆破](../../../app/renderer/src/main/src/pages/assetViewer/DomainAssetPage.tsx#L286) | Memfit 的端口与域名资产操作 | 检查三处均无两项发送操作，旧请求不能拉起弱口令检测页。资产查询、导出及其他操作不受影响。 |
| 结果标签为 [port](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L134) 时挂载的端口表 | yakit、yakitEE、yakitSE 的共用结果表 | 确认 `port` 标签出现后，端口表右键仍可跳到本页。当前会构造该标签的只有 SimpleDetect、端口扫描和空间引擎。 |
| 社区版、企业版的安全工具菜单和资产表，简易版端口表右键 | yakit、yakitEE、yakitSE 的本页 | 按各版原有入口确认仍能打开 `NewBrute`，简易版继续保留端口表右键。 |

`send-to-tab` 不接收本路由。普通插件执行使用[默认结果标签](../../../app/renderer/src/main/src/hook/useHoldGRPCStream/constant.ts#L7)，不含 `port`。H06、H09 已确认旧网站树和旧端口表路径排除。irifyEE 的[刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L946)和插件刷新后都可能读取已保存导航；当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现，需回查本项。若 IRify 插件结果实际出现 `port` 标签，也须回查本项。

## HTTPFuzzer 历史标签恢复

[DEV-01 H03](../../edition-split/records/review-h.md#h03-复核记录) 已确认。基线 `3000410f7`，静态核对。仅 yakit、yakitEE、memfit 计入 [HTTPFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。已有 Web Fuzzer 子标签时，右键会出现[恢复标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6000)。恢复读取引擎 [QueryFuzzerConfig](../../../app/main/handlers/httpFuzzer.js#L612)，有数据则按覆盖或新建重建标签。需要当前项目确有历史数据。发送请求、保存按钮和快捷键都会写入历史，没有版本开关。启动时读取 `FuzzerCache` 只覆盖 yakit、yakitEE，与本项分开。H04 的工作区交接恢复也另计。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [子标签右键恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6000)、[恢复弹窗](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/TabRenameModalContent.tsx#L92)、[onRestoreHTTPFuzzer](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3830) | 三版已打开的 Web Fuzzer | 先打开本页并留下历史，再右键子标签恢复。无历史时应提示没有数据。一级标签右键没有恢复项。 |
| [发送后自动保存](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L1769)、[保存按钮](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L7040)、[快捷键保存](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L1299)、[SaveFuzzerConfig](../../../app/main/handlers/httpFuzzer.js#L596) | 三版 Web Fuzzer 历史写入 | 分别用发送、保存按钮和快捷键写入后，再走右键恢复。 |
| [isWFCacheEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L50)、[启动缓存恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3185) | yakit、yakitEE 的启动自动恢复，三版的手动恢复 | 改缓存版判断时，分别检查启动自动恢复和右键历史恢复。不要把两者当成同一条路径。 |

## HTTPFuzzer 工作区交接恢复

[DEV-01 H04](../../edition-split/records/review-h.md#h04-复核记录) 发起人已确认 yakit、yakitEE 在引擎支持交接协议时有条件可达。基线 `3000410f7`，静态核对。yakit、yakitEE 进入工作区后会[订阅交接](../../../app/renderer/src/main/src/utils/duplex/duplex.tsx#L328)，收到同一项目与操作的 `finish` 帧后读取 [`web-fuzzer-workspace/snapshot`](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4139)，校验项目和快照版本后再[应用标签树](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4038)。其余四版不注册该路径。触发依赖已启动的 MCP 会话和引擎写出的快照。本机 Yaklang `main` 未找到该生产端。本机 `YAKIT_HOME/yak-engine/yak.exe` 含交接、确认和快照读取函数标识，实际连接的引擎版本未联调。H03 的右键历史恢复、启动缓存恢复和 [H25](../../edition-split/records/review-h.md#h25-复核记录) 的 `web_fuzzer_tab` 推送都另计。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| 工作区交接、项目和版本校验 | yakit、yakitEE 的 Web Fuzzer 标签 | 覆盖已有和缺失一级标签、项目不匹配、版本不匹配。区分[恢复标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4102)与[切换前台](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4106)。有焦点信息才请求切到前台，安全专家模式还要求序列焦点。 |
| [isWFCacheEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L50)、[工作区交接 effect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4115) | 其余四版不走该路径 | 非缓存版不应订阅交接。Memfit 保留其他 Web Fuzzer 入口。简易版与两版 IRify 按 SCOPE-03 排除独立页。 |
| [Yak MCP 开关](../../../app/renderer/src/main/src/pages/settings/settingsContent/yakMcp/YakMcpSettings.tsx#L529) | yakit、yakitEE 的交接触发前提 | 未启动 MCP 时，不应出现这条交接恢复。H25 的旧标签推送分开检查。 |

## MCP 调用历史

2026-12-24 产品确认便携版（简易版 `yakitSE`）去掉 [MCP 调用历史独立页](../../edition-split/tasks/DEV-01.md#scope-16-增量复核)和[整个 Yak MCP 设置面板](../../edition-split/tasks/DEV-01.md#scope-17-增量复核)。SCOPE-17 取代 SCOPE-16 中保留面板和开关的处理方式。通用设置、其余设置项和其他五版不变。

- **当前源码**　基线 `3000410f7`。简易版[顶栏设置菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L798)提前返回，没有[试验性功能中的查看历史](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L926)。但设置里仍有 [Yak MCP](../../../app/renderer/src/main/src/pages/settings/constants.tsx#L66)，[打开调用历史](../../../app/renderer/src/main/src/pages/settings/settingsContent/yakMcp/YakMcpSettings.tsx#L523)按钮不受版本或启停状态限制。点击会[发送菜单事件](../../../app/renderer/src/main/src/pages/settings/settingsContent/yakMcp/YakMcpSettings.tsx#L515)，由[工作区](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2766)打开或定位[历史页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1074)。
- **设置入口**　[侧栏及搜索](../../../app/renderer/src/main/src/pages/settings/settingsSide/SettingsSide.tsx#L22)共用菜单。首次打开按[传入参数](../../../app/renderer/src/main/src/pages/settings/Settings.tsx#L18)定位，已有标签接收 [onSettingsAnchor](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1403)。两者都能直接指定 `yak-mcp`。顶栏[试验性菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L798)和[状态浮层的 MCP 入口](../../../app/renderer/src/main/src/components/layout/GlobalState.tsx#L927)已排除便携版。[AI 侧栏的 MCP 设置](../../../app/renderer/src/main/src/pages/ai-agent/aiMCP/AIMCP.tsx#L380)由 [Memfit 工作台](../../../app/renderer/src/main/src/pages/MemfitWorkspace/MemfitWorkspace.tsx#L127)提供。
- **拆版回归**　便携版去掉侧栏项、搜索结果和[面板注册](../../../app/renderer/src/main/src/pages/settings/settingsContent/SettingsContent.tsx#L32)，包括启停开关、工具配置和历史按钮。初次打开、已有标签跳转均不能显示该面板或出现空白页。保留通用设置、模型设置和右键插件管理。检查[面板静态导入](../../../app/renderer/src/main/src/pages/settings/settingsContent/SettingsContent.tsx#L12)、[历史页懒加载](../../../app/renderer/src/main/src/routes/newRoute.tsx#L289)和实际产物。其余五版验证设置面板及两个历史入口。
- **旧配置**　[工作区](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L214)独立接入 [MCP 服务](../../../app/renderer/src/main/src/store/yakMcpStream.ts#L33)。连接引擎后，旧配置开启自启动且有可用地址、已启用工具、服务未运行时，[仍可能自动启动](../../../app/renderer/src/main/src/components/layout/hooks/useMcp/useMcp.ts#L193)。升级回归要检查用户看不到开关时的行为。此次确认限于界面，未决定停用后台服务或清理旧配置。

## 引擎事件打开 Web Fuzzer

[DEV-01 H25](../../edition-split/records/review-h.md#h25-复核记录) 目标页仅计 yakit、yakitEE、memfit。其他三版回归旧跳转限制。基线 `3000410f7`，静态核对，并对照本机 Yaklang `main` `b0aecae78a`。引擎已连接后，工作区会[启动双工](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1278)。启动 Yak MCP 并调用 `create_web_fuzzer_tabs` 后，引擎广播 `web_fuzzer_tab`。浏览器扩展打开捕获请求时也会广播同一事件。前端[接收](../../../app/renderer/src/main/src/utils/duplex/duplex.tsx#L221)后由 [onServerPushOpenWebFuzzerTab](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4174) 处理。create 解析非空 `data[].Config` 并补入缺失节点，必要时打开 [HTTPFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。每项需带非空 `request` 和 `isHttps`。update / delete 会先尝试初始化，更新逻辑也会合并本地缺失节点。H04 的工作区交接另计。[二次复核](../../edition-split/records/review-h.md#h24h25-二次复核)确认：缓存版首次推送时，`openFlag: false` 仍可能因初始化切页；创建失败或交接阻断后仍可能切页和聚焦。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [双工启动](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1278)、[web_fuzzer_tab 接收](../../../app/renderer/src/main/src/utils/duplex/duplex.tsx#L221)、[create 处理](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3900) | 三版 HTTPFuzzer 的引擎推送打开 | 启动 MCP 后调用 `create_web_fuzzer_tabs`，应出现新标签。未启动 MCP 时，仍要单独检查浏览器扩展是否会推送。 |
| [Yak MCP 开关](../../../app/renderer/src/main/src/pages/settings/settingsContent/yakMcp/YakMcpSettings.tsx#L529)、[设置菜单](../../../app/renderer/src/main/src/pages/settings/constants.tsx#L66) | 五版保留 Yak MCP 设置 | 便携版按 [SCOPE-17](#mcp-调用历史) 去掉面板，仍需验证旧推送不会打开受限页面。其余五版可打开设置，关闭内置工具或未启动服务时，创建工具不可用。 |
| [缓存初始化](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3185)、[fetchFuzzerList 默认 openFlag](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3250) | yakit、yakitEE 先恢复缓存；memfit 直接补页 | 非缓存版在尚未打开 Web Fuzzer 时，create 推送仍应补出该页。缓存版在设置页收到 `openFlag: false` 的首次推送时，当前仍可能切到 Web Fuzzer。 |
| [blockWorkspaceEdit](../../../app/renderer/src/main/src/store/webFuzzerHandoff.ts#L62)、[创建后切页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3935) | yakit、yakitEE 交接进行中的写入；三版失败后的聚焦 | 交接未结束或配置读取失败时，当前仍可能切页和聚焦。H04 仅在 yakit、yakitEE 且引擎支持交接协议时有条件可达，需单独验证前台切换。 |

## 报文编辑器发送到 Web Fuzzer

[DEV-01 H15](../../edition-split/records/review-h.md#h15-复核记录) 目标页仅计 yakit、yakitEE、memfit。其他三版回归旧跳转限制。基线 `3000410f7`，静态核对。未开 [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128)、且不是 WebSocket 的 HTTP 报文编辑器，右键会出现[发送到 Web Fuzzer](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L565)。空报文只提示，不跳转。响应编辑器会改用对应请求。随后走 [newWebFuzzerTab](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L892) 和 [send-to-tab](../../../app/main/handlers/communication.js#L14) 打开 [HTTPFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。需要宿主页已打开，且有非空 HTTP 报文。`noPacketModifier` 不关掉这项。流量表右键、H16、H19 另计。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [HTTP History 详情编辑器](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L716)、[请求/响应编辑器](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2013) | yakit、yakitEE、memfit 的 HTTP History | 选中非空 HTTP 记录，右键发送到 Web Fuzzer。WebSocket 记录应走 Websocket Fuzzer。 |
| [插件结果 HTTP 流量](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426) | 六版插件执行结果 | 跑出 HTTP 流量后，在详情编辑器右键发送。codec 插件没有 HTTP 标签。支持版应打开目标页，其他版本检查跳转限制。 |
| [风险详情报文编辑器](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2503) | 六版漏洞与风险 | 打开带报文的风险详情，右键发送。响应侧应带上对应请求。支持版应打开目标页，其他版本检查跳转限制。 |
| [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128) | 新窗口报文、历史分析页、序列预览等基础菜单宿主 | 这些宿主不应出现发送到 Web Fuzzer。 |
| [send-only 的 finally](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L636) | 六版报文编辑器仅发送 | 发送失败时当前仍会提示成功。修复后失败应提示错误，成功才提示成功。 |

## 报文编辑器发送到 Websocket Fuzzer

[DEV-01 H16](../../edition-split/records/review-h.md#h16-复核记录) 六版原始入口已核实。SCOPE-11 后仅 yakit、yakitEE、memfit 保留目标页面。以下为拆分前的调用关系。基线 `3000410f7`，静态核对。HTTP History 和插件结果里的 WebSocket 记录会改挂 [WebSocketEditor](../../../app/renderer/src/main/src/pages/websocket/HTTPFlowForWebsocketViewer.tsx#L159)，右键可[发送到 WS Fuzzer](../../../app/renderer/src/main/src/pages/websocket/HTTPFlowForWebsocketViewer.tsx#L173)。空握手包只提示。随后走 [newWebsocketFuzzerTab](../../../app/renderer/src/main/src/pages/websocket/WebsocketFuzzer.tsx#L623) 和 [send-to-tab](../../../app/main/handlers/communication.js#L14) 打开 [WebsocketFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L953)。需要宿主页已打开，且有非空握手包。MITM 劫持编辑器走 [isWebSocket](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L514) 分支，只作为已能打开 MITM 页的版本的附加宿主。流量表右键另计。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [HTTP History WebSocket 详情](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L1998)、[WebSocketEditor 右键](../../../app/renderer/src/main/src/pages/websocket/HTTPFlowForWebsocketViewer.tsx#L173) | yakit、yakitEE、memfit 的 HTTP History | 选中 WebSocket 记录，右键发送到 WS Fuzzer。空握手包应只提示。 |
| [插件结果 HTTP 流量](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426) | 六版插件执行结果 | 验证记录和详情可查看。仅三个支持版允许发送到 WS Fuzzer，其他版本检查右键、快捷键、批量和后台发送。 |
| [当前 MITM 劫持编辑器](../../../app/renderer/src/main/src/pages/mitm/MITMManual/MITMManual.tsx#L1694)、[旧版 MITM 劫持编辑器](../../../app/renderer/src/main/src/pages/mitm/MITMServerHijacking/MITMManual.tsx#L374) | 仅计 yakit、yakitEE 的 V2，V1 按 SCOPE-18 排除 | V2 劫持到 WebSocket 且不在等待状态时，右键应能发送。等待劫持或 hijacking 时不应出现这项。 |
| [newWebsocketFuzzerTab](../../../app/renderer/src/main/src/pages/websocket/WebsocketFuzzer.tsx#L617)、[详情右键发送](../../../app/renderer/src/main/src/pages/websocket/HTTPFlowForWebsocketViewer.tsx#L194) | 三个支持版的 WebSocket 详情编辑器 | 发送失败时当前没有错误提示。修复后失败应提示。 |

[共享流量表](../../../app/renderer/src/main/src/components/HTTPFlowTable/useHTTPFlowTableContextMenu.tsx#L217)、[快捷键](../../../app/renderer/src/main/src/components/HTTPFlowTable/useHTTPFlowTableShortcutKeys.ts#L189)和[分析器](../../../app/renderer/src/main/src/pages/hTTPHistoryAnalysis/HTTPHistory/HTTPHistoryFilter.tsx#L109)直接从页面模块导入发送函数。正式拆分时同时检查工作区消息分发、旧导航和构建产物。

## 报文编辑器发送到对比器

[DEV-01 H17](../../edition-split/records/review-h.md#h17-复核记录) 已核实六版。基线 `3000410f7`，静态核对。未开 [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128) 的 HTTP 报文编辑器，右键可发送到对比器左侧或右侧。随后走 [setCompareLeft](../../../app/renderer/src/main/src/store/httpFlow.tsx#L41) 和 [forward-main-container-add-compare](../../../app/main/handlers/dataCompare.js#L78) 打开 [DataCompare](../../../app/renderer/src/main/src/routes/newRoute.tsx#L957)。需要宿主页已打开，且有非空请求或响应。HTTP History 和插件结果详情关掉内置菜单后，改挂 [自定义对比项](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L262)。风险详情走内置 [sendToComparer](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L650)。流量表右键另计。标题栏对比按钮打开的是页内弹窗。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [HTTP History 详情自定义对比菜单](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2095)、[noSendToComparer](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2093) | yakit、yakitEE、memfit 的 HTTP History 详情（SCOPE-04） | 选中有请求或响应的记录，右键发送到左右侧。WebSocket 详情不应出现这项。 |
| [插件结果 HTTP 流量](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426) | 六版插件执行结果 | 跑出 HTTP 流量后，在详情编辑器右键发送。 |
| [风险详情报文编辑器](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2503)、[内置 sendToComparer](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L650) | 六版漏洞与风险 | 打开带报文的风险详情，右键发送。空内容应只提示。 |
| [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128) | 新窗口报文、历史分析页、序列预览等基础菜单宿主 | 这些宿主不应出现发送到对比器。 |
| [setAddComparePage](../../../app/renderer/src/main/src/store/httpFlow.tsx#L101) | 六版对比页打开方式 | 左侧发送应写入左侧内容。对比页尚未在前台时，左侧发送可以不切走当前页。 |

## 报文编辑器复制到笔记

[DEV-01 H18](../../edition-split/records/review-h.md#h18-复核记录) 已核实六版。基线 `3000410f7`，静态核对。未开 [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128) 的 HTTP 报文编辑器，复制子菜单有 [copy-to-notepad](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L172)。空报文只提示。非空则走 [goAddNotepad](../../../app/renderer/src/main/src/pages/notepadManage/hook/useGoEditNotepad.ts#L99) 新建打开 [Modify_Notepad](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1080)。需要宿主页已打开，且有非空报文。yakitEE 未登录时该项禁用。简易版顶栏不显示记事本图标，编辑器菜单仍有这项。AI 对话 Markdown 保存按钮另计。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [HTTP History 详情编辑器](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2013)、[copy-to-notepad](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L172) | yakit、yakitEE、memfit 的 HTTP History | 选中非空报文，右键复制到记事本或云文档，应新建打开编辑页。 |
| [插件结果 HTTP 流量](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426) | 六版插件执行结果 | 跑出 HTTP 流量后，在详情编辑器右键复制到笔记。 |
| [风险详情报文编辑器](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2503) | 六版漏洞与风险 | 打开带报文的风险详情，右键复制到笔记。空报文应只提示。 |
| [yakitEE 登录禁用](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L178)、[简易版顶栏隐藏](../../../app/renderer/src/main/src/pages/layout/NotepadMenu/NotepadMenu.tsx#L39) | yakitEE 未登录禁用；yakitSE 顶栏无图标但编辑器仍可复制 | yakitEE 未登录时应看到禁用项。简易版顶栏无记事本图标时，编辑器右键仍应能新建打开。 |
| [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128) | 新窗口报文、历史分析页、序列预览等基础菜单宿主 | 这些宿主不应出现复制到笔记。 |
| [copy-to-notepad 代码块拼接](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L251) | 六版复制到笔记 | 打开后的笔记应完整显示报文第一行，不应把第一行当成代码语言。 |

## 请求参数发送到 Web Fuzzer

[DEV-01 H19](../../edition-split/records/review-h.md#h19-复核记录) 目标页仅计 yakit、yakitEE、memfit。其他三版回归旧跳转限制。基线 `3000410f7`，静态核对。流量表[展开详情](../../../app/renderer/src/main/src/components/HTTPFlowTable/HTTPFlowTable.columns.tsx#L640)后，有 GET/POST/Cookie 参数才挂 [FuzzableParamList](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L423)。点 Fuzz 测试参数会把 [AutoTemplate](../../../app/renderer/src/main/src/components/FuzzableParamList.tsx#L97) 经 [send-to-tab](../../../app/main/handlers/communication.js#L14) 打开 [HTTPFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。需要宿主页已打开，且展开后的记录带参数。迷你流量表发送按钮已排除：当前唯一挂载方未传 `onSendToWebFuzzer`，旧网站树当前界面也未挂载。标题栏 FUZZ 按钮另计。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [HTTP History 流量表展开](../../../app/renderer/src/main/src/components/HTTPFlowTable/HTTPFlowTable.tsx#L1934)、[参数页](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L423) | yakit、yakitEE、memfit 的 HTTP History | 选中带参数的记录，展开详情，点 Fuzz 测试参数。无参数记录不应出现参数页。 |
| [插件结果 HTTP 流量](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426) | 六版插件执行结果 | 跑出带参数的 HTTP 流量后，展开详情并发送。支持版应打开目标页，其他版本检查跳转限制。 |
| [FuzzableParamList 发送](../../../app/renderer/src/main/src/components/FuzzableParamList.tsx#L93) | 三版的流量详情 | 确认后应打开 Web Fuzzer，并带上该参数的 AutoTemplate。 |
| [HTTPFlowMiniTable 发送按钮](../../../app/renderer/src/main/src/components/HTTPFlowMiniTable.tsx#L192)、[旧网站树挂载](../../../app/renderer/src/main/src/pages/yakitStore/viewers/WebsiteTree.tsx#L524) | 当前界面不应出现迷你表发送按钮 | 旧网站树即使被重新挂载，未传 `onSendToWebFuzzer` 时也不应出现发送按钮。 |
| [FuzzableParamList 发送与关闭](../../../app/renderer/src/main/src/components/FuzzableParamList.tsx#L92) | 三版已打开的流量详情 | 发送失败时当前仍会关闭详情。修复后失败应保留详情并提示。 |

## 编辑器插件打开单插件执行

[DEV-01 H20](../../edition-split/records/review-h.md#h20-复核记录) 已核实六版。基线 `3000410f7`，静态核对。未开 [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128)、也未开 [noPacketModifier](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L133) 的 HTTP 报文编辑器，右键会出现 [插件扩展](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/contextMenus.tsx#L248)。旧 codec 走 [onOpenFuzzerModal](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/contextMenus.tsx#L274)，按名称 [查本地插件 ID](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1344) 后打开 [Plugin_OP](../../../app/renderer/src/main/src/routes/newRoute.tsx#L963)。需要宿主页已打开，且本地插件能解析为有效 ID。有参数时先补齐。AI 插件还需有效 AI 配置。`context-menu` 类型走 H21。流量表右键另计。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [HTTP History 详情编辑器](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2013)、[插件扩展](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/contextMenus.tsx#L248) | yakit、yakitEE、memfit 的 HTTP History | 选中记录，右键执行旧 codec 插件，应打开单插件执行页。 |
| [插件结果 HTTP 流量](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426) | 六版插件执行结果 | 跑出 HTTP 流量后，在详情编辑器右键执行旧 codec 插件。 |
| [风险详情报文编辑器](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2503) | 六版漏洞与风险 | 打开带报文的风险详情，右键执行旧 codec 插件。本地找不到插件时应只提示。 |
| [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128)、[noPacketModifier](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L133) | 新窗口报文、历史分析页、MITM 劫持编辑器 | 这些宿主不应出现插件扩展。 |
| [context-menu 分流](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L778) | 六版编辑器右键插件 | 执行 context-menu 类型插件应走 H21，不应打开 Plugin_OP。 |

## 编辑器插件打开右键插件结果

[DEV-01 H21](../../edition-split/records/review-h.md#h21-复核记录) 已核实六版。基线 `3000410f7`，静态核对。未开 [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128)、也未开 [noPacketModifier](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L133) 的 HTTP 报文编辑器，右键会出现 [插件扩展](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/contextMenus.tsx#L248)。`context-menu` 类型走 [runEditorContextMenuAction](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L784) 和 [runContextMenuAction](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/runContextMenuAction.ts#L10)。Auto 或 Tab 会打开 [ContextMenuResult](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1119)。需要宿主页已打开，且本地有可用 context-menu 插件。有必填参数时先补齐。Dialog 和 Drawer 不打开该标签。旧 codec 走 H20。流量表右键另计。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [HTTP History 详情编辑器](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2013)、[contextMenuPacket](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2136) | yakit、yakitEE、memfit 的 HTTP History | 选中记录，右键执行 context-menu 插件。Auto 或 Tab 应打开结果标签。 |
| [插件结果 HTTP 流量](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426) | 六版插件执行结果 | 跑出 HTTP 流量后，在详情编辑器右键执行 context-menu 插件。 |
| [风险详情报文编辑器](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2503)、[contextMenuPacket](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2497) | 六版漏洞与风险 | 打开带报文的风险详情，右键执行 context-menu 插件。 |
| [结果模式](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/ContextMenuExecutionHost.tsx#L154) | 六版右键插件结果展示 | Dialog 或 Drawer 应在页内展示，不应打开 ContextMenuResult 标签。 |
| [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128)、[noPacketModifier](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L133) | 新窗口报文、历史分析页、MITM 劫持编辑器 | 这些宿主不应出现插件扩展。 |
| [菜单键使用插件名](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/hooks/usePluginSearch.ts#L73)、[点击查找](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L737) | 六版编辑器右键插件 | 同一插件有多个动作时，应执行点中的那一项。当前可能落到最后一个同名动作。 |
| [Auto 归一成 Tab](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/ContextMenuExecutionHost.tsx#L128) | 六版右键插件结果展示 | 默认 Auto 应打开结果标签，与 Tab 相同。 |

## 编辑器插件管理打开设置

[DEV-01 H22](../../edition-split/records/review-h.md#h22-复核记录) 已核实六版。基线 `3000410f7`，静态核对。未开 [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128)、也未开 [noPacketModifier](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L133) 的 HTTP 报文编辑器，右键会出现 [插件扩展](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/contextMenus.tsx#L248)。「管理右键插件」在 [YakitEditor.tsx:574](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L574) 组装。点击后先 [检查引擎版本](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/utils.ts#L24)，再打开设置页的 [右键插件面板](../../../app/renderer/src/main/src/pages/settings/settingsContent/SettingsContent.tsx#L33)，并定位到数据包右键分组。需要宿主页已打开，引擎已返回数据包右键动作，且本地引擎版本高于 `1.4.8-beta14`。引擎没有任何数据包右键动作或查询失败时，子菜单只剩获取插件。流量表右键管理入口、顶栏设置和 H23 另计。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [HTTP History 详情编辑器](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2013)、[管理右键插件](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L574) | yakit、yakitEE、memfit 的 HTTP History | 选中记录，右键打开管理入口，应进入设置页右键插件面板。 |
| [插件结果 HTTP 流量](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426) | 六版插件执行结果 | 跑出 HTTP 流量后，在详情编辑器右键打开管理入口。 |
| [风险详情报文编辑器](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2503) | 六版漏洞与风险 | 打开带报文的风险详情，右键打开管理入口。 |
| [getSceneTabActions](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/utils.ts#L59)、[checkContextMenuVersion](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/utils.ts#L24) | 六版编辑器插件管理入口 | 引擎无数据包右键动作时，子菜单应只剩获取插件。本地引擎版本不高于 `1.4.8-beta14` 时应拦截并提示。 |
| [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128)、[noPacketModifier](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L133) | 新窗口报文、历史分析页、MITM 劫持编辑器 | 这些宿主不应出现插件扩展。 |
| [checkContextMenuVersion](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/utils.ts#L24) | 六版编辑器插件管理入口 | 正式版 `1.4.8` 当前可能被误拦。带 `v` 或 `slim/` 前缀的低版本当前可能被放行。 |
| [查询完成前的管理项](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L583) | 六版编辑器插件扩展 | 动作查询完成前，管理入口可能短暂出现。查询结束后若没有动作，应只剩获取插件。 |

## AI 模型选择器打开设置

[DEV-01 H23](../../edition-split/records/review-h.md#h23-复核记录) 已确认。基线 `3000410f7`，静态核对。输入区默认底栏含 [AIModelSelect](../../../app/renderer/src/main/src/pages/ai-agent/template/type.ts#L74)。[isEnterpriseOrSimpleEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L170) 为真时走企业选择器，否则走社区选择器。有已配置模型时，下拉里的管理模型会打开设置页的 [AI 模型面板](../../../app/renderer/src/main/src/pages/settings/settingsContent/SettingsContent.tsx#L31)。irify、irifyEE、memfit 可从 AI Agent 进入，yakit、yakitEE 按 SCOPE-15 排除独立 AI 会话。Web Fuzzer AI 面板仅计 yakit、yakitEE、memfit。简易版保留独立设置入口。无模型时选择器不渲染。顶栏设置和 H22 另计。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [AI Agent 输入区](../../../app/renderer/src/main/src/pages/ai-agent/aiChatWelcome/AIChatWelcome.tsx#L159)、[社区选择器](../../../app/renderer/src/main/src/pages/ai-agent/aiModelList/aiModelSelect/AIModelSelect.tsx#L344) | irify、memfit 的 AI Agent | 打开会话，点管理模型，应进入设置页 AI 模型面板。 |
| [企业选择器](../../../app/renderer/src/main/src/pages/ai-agent/aiModelList/aiModelSelect/enterpriseAIModelSelect/EnterpriseAIModelSelect.tsx#L552) | irifyEE 的 AI Agent 和 yakitEE 的 Web Fuzzer AI 面板 | 有模型时点管理模型，应进入设置页 AI 模型面板。 |
| [Web Fuzzer AI 面板](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3629) | yakit、yakitEE、memfit 的 Web Fuzzer | 切到 AI 面板后点管理模型。简易版不计此路径，另测顶栏和 H22。 |
| [已有模型才渲染选择器](../../../app/renderer/src/main/src/pages/ai-agent/aiModelList/aiModelSelect/AIModelSelect.tsx#L360) | 各支持版本的模型选择器宿主 | 无模型时不应出现选择器和管理按钮。 |
| [isForcedSetAIModal](../../../app/renderer/src/main/src/pages/ai-agent/aiModelList/utils.ts#L309)、[Web Fuzzer isOpen: false](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3631) | 两个入口均已核实的 Memfit | 无模型时先打开 Web Fuzzer AI 面板，再进入 AI Agent，当前可能不再弹出配置提示。直接进入 AI Agent 仍应弹出。 |

## 聊天消息打开批量执行

[DEV-01 H24](../../edition-split/records/review-h.md#h24-复核记录) 已确认六版排除。基线 `3000410f7`，静态核对。旧 Yak Chat 的 [PluginRunStatus](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L1642) 仍会 `openPage` 到 [BatchExecutorPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L974)。[chatShow](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L318) 初始为假。`onChatCS` 只出现在已注释的 [悬浮入口](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L574)。[onRunChatcsAIByFuzzer](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L403) 也能打开聊天，但全仓没有发送方。默认是 [PluginAI](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L307)，切到 ChatCS 的按钮已注释。旧消息卡片可能仍挂载，弹层用 [CSS 隐藏](../../../app/renderer/src/main/src/components/yakChat/chatCS.module.scss#L12)。yakitSE  不挂载聊天组件。排除的是用户入口，不能据此认定旧聊天组件没有依赖或副作用。六版批量执行页本身仍可从菜单、首页或数据包扫描打开。[二次复核](../../edition-split/records/review-h.md#h24h25-二次复核)保留排除结论。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [YakChatCS 挂载](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L569)、[chatShow](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L318)、[注释掉的悬浮入口](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L574)、[onRunChatcsAIByFuzzer](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L403) | 六版旧聊天消息打开批量执行 | 确认当前界面仍打不开 Yak Chat。若悬浮入口、Fuzzer 事件发送方或其他打开调用恢复，回查 H24。五版挂载的旧聊天仍可能有副作用，拆组件时要单独核对。 |
| [默认 PluginAI](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L307)、[注释掉的模式切换](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L1152)、[CSS 隐藏](../../../app/renderer/src/main/src/components/yakChat/chatCS.module.scss#L12) | 六版旧 ChatCS 消息卡片 | 当前用户进不了 ChatCS 消息卡片。不要把隐藏理解成组件未挂载。 |
| [PluginRunStatus 查看详情](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L1697)、[addBatchExecutorPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1463) | 六版批量执行页接收聊天跳转 | 聊天未打开时不应出现这条跳转。菜单和数据包扫描打开批量执行页另计。 |
