# 六版拆分 · 产品确认清单

**2026-12-25 · Q01～Q07 全部确认，本轮无待答项。** [答复记录](#答复记录) · [PLAN-02](../tasks/PLAN-02.md) · [已确认范围](../README.md#公共决策记录) · [开发复核依据](#开发复核依据)

<a id="可直接转给产品"></a>

产品补充确认 Memfit 去掉[插件编辑器和 BAS 实验室](#scope-21-复核)，IRify 社区版保留 [DNSLog 独立页和现有入口](#scope-23-复核)。2026-12-28 发起人确认[工作树独立页仅两版 IRify 和 Memfit 保留](#scope-24-复核)。以下为本轮拆版目标，当前客户端尚未调整。

## 答复记录

下表只记录实际回复，部分答复请保留未决的版本和子项。协调 Agent 将明确变更写入[公共决策](../README.md#公共决策记录)，注明替代关系，按影响范围复验。未答复的建议不改变现行范围。

| 编号 | 版本、子项和答复 | 确认人、日期及依据 | 对应决定或待追问项 |
| --- | --- | --- | --- |
| Q01 | **已确认**　Yakit 企业版不需要 ① 审计项目管理 ② AI 代码审计 ③ Java 反编译。 | 2026-12-24 发起人转述产品答复，逐项明确三项均去掉 | [SCOPE-14](#scope-14-复核)。普通软件项目列表不受影响。独立 AI 会话另见 Q02。 |
| Q02 | **已确认**　Yakit 社区版、企业版和 Memfit 均去掉 SSA 项目编译历史、SSA 结果对比。Yakit 社区版和企业版另去掉独立 AIAgent 聊天页，保留各功能内嵌 AI。 | 2026-12-24 两个 SSA 页面由产品标注、发起人明确范围。独立会话与内嵌 AI 由发起人确认。 | [SCOPE-10](#scope-10-复核)、[SCOPE-15](#scope-15-复核)。两版 IRify 和 Memfit 保留独立会话。 |
| Q03 | **已确认**　简易版和两版 IRify 去掉 WebSocket Fuzzer，原已排除的 Web Fuzzer 继续排除。 | 2026-12-24 产品标注“去掉” | [SCOPE-11](#q03q05-复核)。其余三版保留两种工具。未指定替代跳转。 |
| Q04 | **已确认**　两版 IRify 保留 AI 发包统计卡片的“详情”，沿用目前打开独立流量分析器的方式。 | 2026-12-24 产品在现有入口旁标注“留着” | [SCOPE-12](#q03q05-复核)。不恢复 HTTP History 或两种发包工具。 |
| Q05 | **已确认**　升级后隐藏旧菜单中本版不再提供的功能，保留原始配置。 | 2026-12-24 产品圈选“隐藏” | [SCOPE-13](#q03q05-复核)。不显示灰色占位。未指定客户例外或过渡期。 |
| Q06 | **已确认**　Memfit 的端口行右键、端口批量、域名批量均去掉“发送到爆破”和“发送到漏洞检测”。 | 2026-12-24 发起人转述产品决定并逐项确认三处范围 | [SCOPE-20](#q06-资产操作复核)。保留资产表和专项漏洞检测的其他入口。 |
| Q07 | **已确认**　六版拒绝 MITM V1 分享。V2 分享仅 Yakit 社区版和企业版支持。遇到不支持的分享，提示后停止，不保存流量、不跳转。 | 2026-12-24 发起人转述产品下线 V1 的要求，并确认旧分享处理方式 | [页面范围 SCOPE-18](#scope-18-复核) · [导入规则 SCOPE-19](#scope-19-复核) |

**原问题清单外的补充确认**

- 2026-12-24 发起人转述产品决定，便携版（简易版 `yakitSE`）去掉 [MCP 调用历史独立页](#scope-16-复核)和[整个 Yak MCP 设置面板](#scope-17-复核)。
- 2026-12-25 发起人提供两张产品标注截图并确认，Memfit 去掉[插件编辑器和 BAS 实验室](#scope-21-复核)。其余五版不变。
- 2026-12-25 发起人提供产品标注截图，圈选 IRify 列的 [DNSLog 独立页](#scope-22-复核)并标注“去掉”。同日发起人转述产品最新要求，改为[保留](#scope-23-复核)。
- 2026-12-28 发起人确认[工作树仅两版 IRify 和 Memfit 保留](#scope-24-复核)。

## 开发复核依据

[六版清单](../inventory/pages.json)完整基线为 `3000410f7`，工作树按 `d1ad75637` 局部复核。这是静态复核，未运行客户端、验证真实旧数据或检查安装包。清单的“不可达”包含按范围排除的情况。原有 12 个独立路由、38 格，Q02 的 SSA 页面和独立会话分别增加 6 格和 2 格，Q03 和 Q01 各增加 3 格，SCOPE-16 补充 1 格，SCOPE-18 再排除两版 Yakit 的 V1 共 2 格。SCOPE-21 增加 Memfit 的 2 格。SCOPE-22 曾增加 IRify 社区版的 1 格，SCOPE-23 撤销该项排除。SCOPE-24 增加工作树的 3 格，现为 **23 个独立路由、60 格**。每个路由在一个版本算一格。只统计按决定排除的独立路由，不计入间接受影响的弹窗或待确认项。

### 已排除的页面

| 决定 | 路由 | 排除版本 | 格数 | 当前入口和后续检查 |
| --- | --- | --- | ---: | --- |
| SCOPE-18 | `HTTPHacker` | 六版 | 6 | V1 下线，覆盖 SCOPE-02、08 对 G01、H11、H12 的旧判定。回归首页、历史标签和分享跳转。 |
| SCOPE-02、08 | `MITMHacker` | 简易版、两版 IRify、Memfit | 4 | Q05、Q07。IRify 企业版旧菜单可能恢复 V2 项。两版 Yakit 保留 H13、H14 并回归数据定位。 |
| SCOPE-03 | `HTTPFuzzer` | 简易版、两版 IRify | 3 | Q03。流量表、编辑器、参数测试和引擎事件均要检查，限制新建和恢复标签。 |
| SCOPE-04 | `DB_HTTPHistory` | 简易版、两版 IRify | 3 | 原路径依赖 Web Fuzzer 或序列导入，不假设三版都有顶栏导入。与 [Q07](#scope-19-复核) 共用导入器，拒绝规则仅针对不支持的 MITM 分享。保留其他功能中的流量列表和报文详情。 |
| SCOPE-05 | `DB_HTTPHistoryAnalysis` | 简易版 | 1 | 原入口依赖 HTTP History 工具栏。两版 IRify 另有 Q04 的 AI 入口。 |
| SCOPE-06 | `PayloadManager` | 两版 IRify | 2 | 原入口依赖 Web Fuzzer 字典选择器。保留共用选择器，回归简易版菜单和 Memfit 的选择器齿轮。 |
| SCOPE-07 | `YakRunner_Code_Scan`、`YakRunner_Audit_Code`、`YakRunner_ScanHistory`、`Rule_Management`、`YakRunner_Audit_Hole` | Yakit 社区版、企业版、简易版、Memfit | 20 | Q01、Q02、Q05。简易版 5 格原已无正常入口，其余 3 版共 15 格曾有条件入口。详见[原始复核](review-c.md#scope-07-审计独立页范围确认)。 |
| SCOPE-09 | `Mod_Brute` | Memfit | 1 | Q06。回归端口表单条和批量、域名表批量、实际工作区跳转。 |
| SCOPE-10 | `SSA_Compile_History`、`Ssa_Result_Diff` | Yakit 社区版、企业版、Memfit | 6 | Q02。移除两个试验性菜单及独立页入口。简易版原无入口，两版 IRify 继续保留。 |
| SCOPE-11 | `WebsocketFuzzer` | 简易版、两版 IRify | 3 | Q03。保留 WebSocket 记录和详情，限制跳往已排除工具的操作及消息。 |
| SCOPE-14 | `YakRunner_Project_Manager`、`Irify_AI_Code_Audit`、`Yak_Java_Decompiler` | Yakit 企业版 | 3 | Q01。限制自定义菜单新增和旧入口打开，按 Q05 隐藏旧项并保留配置。 |
| SCOPE-15 | `AI_Agent` | Yakit 社区版、企业版 | 2 | Q02。去掉独立聊天标签页，保留各功能内嵌 AI 和共享依赖。 |
| SCOPE-16 | `MCP_History` | 简易版 | 1 | 去掉独立页，设置面板按 [SCOPE-17](#scope-17-复核) 一并去掉。其他五版保留。 |
| SCOPE-21 | `Beta_DebugMonacoEditor`、`DB_ChaosMaker` | Memfit | 2 | 去掉“试验性功能”中的两项入口和对应独立页，检查旧标签及共用编辑器。 |
| [SCOPE-24](#scope-24-复核) | `AI_Worktrees` | Yakit 社区版、企业版、简易企业版 | 3 | 前两版移除独立会话中的跳转和工作树路由。简易企业版维持无入口。 |

### SCOPE-10 复核

这次确认更新了 SCOPE-07 后两个关联页面的范围。五个审计独立页的原决定仍有效。当前[试验性菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1009)与[打开事件](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1393)仍在，正式拆分时再实施。

| 受影响功能 | 按新范围推演的结果 |
| --- | --- |
| [C07 SSA 审计风险详情](../../knowledge-base/edition-split/views.md#ssa-审计风险详情) | 三版失去最后一条已核实的正常入口，只有两版 IRify 保留。其他风险详情、报告及共用组件分别核对。 |
| [C09 独立 AI 会话](../../knowledge-base/edition-split/ai-resources.md#移除审计入口对-ai-会话的影响) | [现有入口](../../knowledge-base/edition-split/ai-resources.md#q02-独立-ai-会话的现有入口)包括结果对比的风险详情和编译历史进入代码审计后的“美化”。按 SCOPE-07、10 两条路径均失效。企业版的两条编译入口也已由 [SCOPE-14](#scope-14-复核) 排除。两版按 [SCOPE-15](#scope-15-复核) 排除独立会话。Memfit 保留默认 AI 工作台。 |
| [J05 旧 SSA 项目数据迁移](../../knowledge-base/edition-split/startup.md#项目数据迁移) | 社区版和 Memfit 失去已知的手动入口。企业版的审计项目管理入口也已由 SCOPE-14 排除。两版 IRify 的提示和手动入口不变。此次没有授权清理历史数据。 |

### Q03～Q05 复核

| 决定 | 实施时验证 |
| --- | --- |
| SCOPE-11 · 发包工具 | [H16 及流量表](../../knowledge-base/edition-split/entry-points.md#报文编辑器发送到-websocket-fuzzer)在简易版和两版 IRify 应保留记录查看，右键、快捷键、批量和后台操作均不能打开 WebSocket Fuzzer。Yakit 社区版、企业版、Memfit 按原条件可用。 |
| SCOPE-12 · 详情 | 两版 IRify 在 AI 主会话用有效运行记录打开[流量分析器](../../../app/renderer/src/main/src/pages/ai-agent/components/aiHttpFlowFuzzStatusCard/AIHttpFlowFuzzStatusCard.tsx#L87)，仍能查本次流量。检查[分析器过滤列表](../../../app/renderer/src/main/src/pages/hTTPHistoryAnalysis/HTTPHistory/HTTPHistoryFilter.tsx#L1589)不能再打开已排除工具。 |
| SCOPE-13 · 旧菜单 | Yakit 企业版升级、编辑保存和重启后都不显示不支持项。IRify 企业版刷新历史导航时也应隐藏。检查[客户配置](../../knowledge-base/edition-split/menu.md#企业菜单读写)中的分组、顺序、别名和插件仍在，旧记录不能重新启用受限页面。 |

### SCOPE-14 复核

Q01 仅改变 Yakit 企业版的三个独立页，替代 C01、C08、C10 原先依据自定义菜单判定的可达结论。按当前清单，三页仅两版 IRify 保留。普通[软件项目列表](../../../app/renderer/src/main/src/pages/softwareSettings/ProjectManage.tsx#L720)照常使用。

- **独立 AI 会话**　SCOPE-10 已排除 SSA 结果对比。审计项目管理和 Java 反编译去掉后，两处[编译进度按钮](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/YakRunnerAuditCode.tsx#L988)也不再提供首次入口。AI 代码审计和独立 AI 会话是两个页面。后者按 [SCOPE-15](#scope-15-复核) 单独排除。
- **旧 SSA 项目迁移**　企业版也失去[手动迁移入口](../../knowledge-base/edition-split/startup.md#项目数据迁移)。历史数据保留，两版 IRify 继续回归启动提示和手动操作。

### SCOPE-15 复核

发起人确认 Yakit 社区版和企业版去掉[独立 AIAgent 标签页](../../knowledge-base/edition-split/ai-resources.md#移除审计入口对-ai-会话的影响)，保留各功能内嵌 AI。拆版时回归 Web Fuzzer、HTTP History、Yak Runner 等已有面板及历史会话、模型设置。两版 IRify 和 Memfit 的独立入口不变，简易版原无正常入口。清单中两格从待核实转为按范围排除。

### SCOPE-16 复核

简易版没有顶栏试验性菜单，但源码中仍有“设置 → Yak MCP → 打开调用历史”。历史页按 SCOPE-16 排除。原先保留面板及开关的处理方式已由 SCOPE-17 替代。

### SCOPE-17 复核

产品确认便携版去掉整个 Yak MCP 设置项，包括启停开关、服务地址、工具配置和历史入口。其余设置和其他五版不变。该项是 `Settings` 的子面板，设置页仍可达，排除表不加一格。拆版时检查侧栏搜索、旧跳转和旧配置自启动，详见[入口和回归范围](../../knowledge-base/edition-split/entry-points.md#mcp-调用历史)。

### SCOPE-18 复核

2026-12-24 产品要求本轮六版全部下线 MITM V1。当前两版 Yakit 仍有首页旧版按钮，顶栏和 Web Fuzzer 也能按旧协议 `httpHacker` 请求打开 V1。拆版时三条入口和旧路由一起去掉。V2（`mitm-hijack`）的页面范围不变，保留两版 Yakit 的正常入口和共用导入功能。见[依赖和回归范围](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发)。

### SCOPE-19 复核

2026-12-24 发起人确认 Q07。顶栏资源导入和 Web Fuzzer / 序列导入使用相同规则。

| 收到的分享 | Yakit 社区版、企业版 | 简易版、两版 IRify、Memfit |
| --- | --- | --- |
| MITM V1（`httpHacker`） | 提示并停止 | 提示并停止 |
| MITM V2（`mitm-hijack`） | 保留正常导入 | 提示并停止 |

识别到不支持的类型后，提示“当前版本不支持导入此分享”并结束加载。不导入或保存流量，不转到 HTTP History、V2 或其他页面。保留已有数据。此规则不新增导入入口，也不改变其他分享类型的支持范围。

### Q06 资产操作复核

**SCOPE-20 · 已确认**　Memfit 的以下三处均去掉“发送到爆破”（弱口令检测）和“发送到漏洞检测”（漏洞扫描）。源码中每处只有这两项。拆版时一并去掉空的“发送到”按钮和右键菜单，保留两张表、查询和导出。

| Memfit 现有位置 | 源码复核结果 |
| --- | --- |
| 端口表行右键 | [行菜单](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L407)与工具栏共用同一份菜单数据。 |
| 端口表批量菜单 | [发送到](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L531)对简易版隐藏，Memfit 会显示，未选择记录时禁用。 |
| 域名表批量菜单 | [发送到](../../../app/renderer/src/main/src/pages/assetViewer/DomainAssetPage.tsx#L358)单独定义菜单。未选记录时禁用，全选时[提示不支持](../../../app/renderer/src/main/src/pages/assetViewer/DomainAssetPage.tsx#L278)。 |

**页面范围**　[SCOPE-09](../README.md#公共决策记录) 已排除 Memfit 的弱口令检测页。本次再排除[端口表](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L445)和[域名表](../../../app/renderer/src/main/src/pages/assetViewer/DomainAssetPage.tsx#L271)到 `PoC` 的跳转。专项漏洞检测页仍可由 HTTP History、Web Fuzzer 等功能的[数据包扫描](../../../app/renderer/src/main/src/pages/packetScanner/PacketScanner.tsx#L43)进入，页面归属不变。

**回归范围**　Memfit 检查三处都没有两项发送操作，没有空菜单。用带关键词的分组回归数据包扫描。核对[工作区](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L970)和[目标路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L970)不会重新打开已排除页。共用端口表还用于[结果标签](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L336)，当前未在 Memfit 找到另一条正常入口。两版 Yakit 和简易版沿用[原范围](../../knowledge-base/edition-split/entry-points.md#弱口令检测页)，尤其要保留简易版的端口行右键。

### 哪些选择会影响其他功能

- **Q01、Q05　菜单与项目操作。** [自定义菜单读取系统功能](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L151)。[候选项](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2098)包含代码扫描、代码审计、规则管理、审计漏洞，也有审计项目管理和 AI 代码审计，另有 [Java 反编译](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2182)。**项目历史不在这份候选列表**，要从[项目历史按钮](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L2642)等路径进入。有编译记录时还要查[扫描和打开项目](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L3147)。两版 IRify 回归[编译后查看项目](../../../app/renderer/src/main/src/pages/yakJavaDecompiler/RunnerFileTree/RunnerFileTree.tsx#L329)，Yakit 企业版检查三项均无法新增或通过旧配置重新打开。客户是否实际保存过这些选项未知，按[企业菜单读写](../../knowledge-base/edition-split/menu.md#企业菜单读写)回归专家、扫描两种模式的刷新、编辑、保存和重进，避免把过滤结果当成客户删除。
- **Q02　两种历史和 AI。** SSA 项目编译历史和项目历史是不同路由。[打开项目](../../../app/renderer/src/main/src/pages/ssaCompileHistory/SSACompileHistory.tsx#L284)需要编译记录。[结果对比的风险详情](../../../app/renderer/src/main/src/pages/ssaResDiff/SsaResDiff.tsx#L248)提供 [AI 操作和审计跳转](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1559)，分别受模板、参数和记录条件限制。回归两版 IRify 及三版旧入口限制，联查风险详情、规则链接、AI 会话和报告。
- **Q03　分开检查两种发包工具。** [快捷键](../../../app/renderer/src/main/src/components/HTTPFlowTable/useHTTPFlowTableShortcutKeys.ts#L189)根据记录类型分流，[WebSocket 单独发消息](../../../app/renderer/src/main/src/pages/websocket/WebsocketFuzzer.tsx#L624)，[工作区分别处理](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1651)。需有对应报文。简易版还依赖管理员能进入插件调试。检查[编辑器右键](../../knowledge-base/edition-split/entry-points.md#报文编辑器发送到-web-fuzzer)、[参数测试](../../knowledge-base/edition-split/entry-points.md#请求参数发送到-web-fuzzer)和[引擎推送](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4198)，包括后台打开。保留数据对比、插件操作和各版已有的数据包扫描能力。
- **Q04　分析器和历史页。** [AI 统计卡片](../../../app/renderer/src/main/src/pages/ai-agent/components/aiHttpFlowFuzzStatusCard/AIHttpFlowFuzzStatusCard.tsx#L70)需要主窗口、有运行 ID 且未就地展示。两版 IRify 保留从此处打开独立分析器的入口。另有[试验性流量分析](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1042)，不在本次答复内。[I01～I03 复核](review-gi.md#i01i03-范围联动复核)说明历史页、分析器和字典管理的依赖。
- **Q07　旧分享。** [导入器按类型分发](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L106)，[先提取流量再请求打开标签](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L142)。按 [SCOPE-19](#scope-19-复核) 在取得分享类型后、提取流量前判断。当前未证实仍有有效旧分享，先按[分享复核记录](review-gi.md#g01g02-二次复核)区分格式和版本，用模拟响应回归成功、失败和不支持提示。保留 Memfit 正常的插件、HAR、HTTP History 和 Web Fuzzer 导入。

### SCOPE-21 复核

**Memfit 去掉插件编辑器和 BAS 实验室两个独立页。** 此决定替代 SCOPE-01 中保留 Memfit 的 BAS 实验室这一项。六版范围不变，独立 BreachTrace 仍在本轮范围外。

截图中的“插件编辑器”对应试验性菜单里的“(DEV)调试Playground”。“新建插件”、插件仓库和共用编辑器不在去除范围内。两页的[现有入口与回归检查](../../knowledge-base/edition-split/startup.md#db_chaosmaker)已核对。在 [Memfit 拆版对照](../inventory/index.html#review-memfit) 搜 `SCOPE-21` 可查两条“待移除”记录。

### SCOPE-22 复核

**历史决定，已由 [SCOPE-23](#scope-23-复核) 替代。** 原截图要求去掉 IRify 社区版的 DNSLog 独立页。当时同步排除了菜单内通往该页的操作，未将菜单内工具本身和反连设置纳入移除范围。

### SCOPE-23 复核

**IRify 社区版保留 DNSLog 独立页和现有入口。** 2026-12-25 发起人转述产品最新要求。有记录时，从菜单工具点“详情”或窄屏下的“查看访问记录”仍可打开独立页。菜单工具和反连设置不变。

Yakit 社区版、Yakit 企业版和 Memfit 继续保留该页。简易版和 IRify 企业版原本无正常入口。见 [B07 入口复核](review-ab.md#b07-复核记录)。在 [IRify 社区版拆版对照](../inventory/index.html#review-irify) 选“全部记录”搜 `SCOPE-23` 可查看这条“回归验证”记录。

### SCOPE-24 复核

2026-12-28 发起人确认，工作树独立页仅两版 IRify 和 Memfit 保留。开启 Coding Agent 后，三版均可从独立会话进入，Memfit 另有 AI 菜单和标签搜索。Yakit 社区版、企业版按 SCOPE-15 去掉独立会话，工作树列为待移除。简易企业版无正常入口，列为不可达。原有内嵌 AI 和实验开关的范围不在本次调整内。

[入口依据](../../knowledge-base/edition-split/ai-resources.md#会话工作树) · [六版复验](../tasks/DEV-01.md#工作树入口复核)。在[拆版对照](../inventory/index.html#review)选“全部记录”搜 `SCOPE-24`，可查看 2 条待移除和 4 条回归验证。

### 已有结论，留给开发验证

- 按 [SCOPE-21](#scope-21-复核) 检查 Memfit 的试验性菜单和旧标签无法打开这两个独立页，其他插件功能正常。
- SCOPE-08 已记录[简易版首次打开项目未自动进入安全检测](../../knowledge-base/edition-split/startup.md#simpledetect-自动打开)，手动入口可用。原需求仍待实现，首次与再次进入分开验。H04 交接恢复、H11～H14 真实服务与数据定位按 [DEV-01](../tasks/DEV-01.md#交付检查)回归。
- [简易版历史风险](../../knowledge-base/edition-split/entry-points.md#c05-简易版历史风险)、[旧网站树和旧端口表](../../knowledge-base/edition-split/entry-points.md#旧网站树与旧端口表)仍缺正常操作路径。仅有接收代码、旧数据或共享导入，不能据此增加页面归属。正式拆分后再验证路由、共享功能和打包结果。
