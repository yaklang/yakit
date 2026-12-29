# DEV-01 步骤 0.1～0.6 的盘点依据

[返回任务卡](../tasks/00-前期准备/DEV-01-六版页面盘点.md) · [查看 0.7 交付检查](../tasks/00-前期准备/DEV-01-六版页面盘点.md#交付检查)

以下统计对应各次复核时的范围。查当前结果请使用[六版清单](../inventory/index.html)。

[0.1 结果与验收](#01-结果与验收) · [0.2 六版证据复核](#02-六版证据复核) · [0.3 范围调整确认](#03-范围调整确认) · [0.4 补查非菜单和动态入口](#04-补查非菜单和动态入口) · [0.5 补齐页面实现、弹窗与窗口](#05-补齐页面实现弹窗与窗口) · [0.1–0.5 复核](#0105-复核) · [0.6 合并结果，复核争议项](#06-合并结果复核争议项)

## 0.1 结果与验收

> 0.1、0.2、0.4～0.6 记录原阶段历史数据；旧范围及数字仅供追溯，以 0.7 当前六版统计为准。

[pages.json](../inventory/pages.json) 提取自原清单（源码基线 `dd047cd1b`），盘点项目基线为 `3000410f7`。静态解析 HTML 内的数据字面量，未执行页面脚本。

2026-12-24 已将原件备份到仓库外，校验一致后移除仓库内副本。历史描述可查 `original` 字段，当前归属查[六版清单](../inventory/index.html)。日常维护和重新生成清单均不依赖备份。

| 分区 | 对账结果 |
| --- | --- |
| editions | 原六版资料完整；当前按六版范围 |
| routes | 75 个路由键，原有 271 条版本对应记录。yakit 56、yakitEE 56、yakitSE 26、irify 40、irifyEE 41、memfit 52 |
| startup | 20 条启动及工作区记录，含 69 条版本描述 |
| extras | Link、Aux、Child、打印、账号和路由核对说明共 6 组，最后一组保留 6 个例外枚举 |
| sources | 176 个原始索引均已解析成路径和原行号，随对应记录保存 |

**读法**：在 `routes` 中按 `route` 找到页面，查看 `editions` 下的各版本。`original` 保存旧清单的名称、说明与来源。没有该字段只表示旧清单未收录。`status` 是当前基线的判定，0.1 全部设为待核实。启动项也按此区分。

**验证**：将来源路径反查为原索引，还原六版数据后逐项比对，五部分均一致。未复核源码行号、触发条件或运行时可达性。最终验收按 PLAN-01 的 0.7 执行。

## 0.2 六版证据复核

本人已确认 0.1。按 `3000410f7` 静态复核[底稿](../inventory/pages.json)中已登记的六版记录。未新增第六版或其他空白组合，未启动应用。

| 原版 | 沿用 | 修正 | 待核实 | 合计 |
| --- | ---: | ---: | ---: | ---: |
| yakit | 40 | 13 | 3 | 56 |
| yakitEE | 41 | 12 | 3 | 56 |
| yakitSE | 14 | 5 | 7 | 26 |
| irify | 12 | 18 | 10 | 40 |
| irifyEE | 20 | 11 | 10 | 41 |
| memfit | 24 | 20 | 8 | 52 |
| **路由合计** | **151** | **79** | **41** | **271** |
| 启动与工作区（另计） | 43 | 26 | 0 | 69 |

### 读法和核对依据

- 原始依据仍在 `original`。当前依据看 `review.sources`，判定见 `review.result`。修正包括定位变更和说明更正，后者以 `review.description` 为准。补充的限制见 `condition`。待核实优先于行号修正，具体缺口见 `gap`。
- 路由的“可达”表示当前静态证据支持至少一个有条件的入口，不保证旧描述列出的全部打开方式。按主工作区的菜单选择、顶栏分支、事件转发、用户平台与角色过滤和渲染分支核对。启动项的“行为已核实”指有对应逻辑，包括跳过项目选择等行为。窗口及例外说明仅核对引用位置。
- 45 条全部引用文件变化的记录均已更新。43 条部分变化的记录中 33 条修正、10 条待核实。183 条引用文件未变的记录中 151 条沿用、1 条修正、31 条待核实。文件不变不能单独证明上游入口可用。
- 对照旧提交逐行核对 176 个来源。138 处行号不变，37 处通过差异重新定位并匹配原行文本，1 处文件已删除。已校验全部 587 个不同的当前引用均指向非空源码行，去除复核信息后与 0.1 数据一致。

### 建议本人抽查

1. **Memfit 更新说明**。旧 `AIHorizontalScrollCard.tsx` 已删除。当前 `MainOperator.tsx:663` 挂载弹窗，`MemfitWhatsNewModal.tsx:19–37` 按版本和确认状态自动提示。未找到原手动入口，旧描述只作历史参考。
2. **Yakit 旧版 MITM**。`Home.tsx:362,955,1158,1178` 显示旧版按钮位于非扫描布局，社区版可从经典模式进入。不能从存在首页推断所有模式都显示该按钮。后续 [SCOPE-18](../records/product-questions.md#scope-18-复核) 已确认六版下线 V1，此处只记录基线源码。
3. **简易版插件菜单**。`HeardMenu.tsx:144–151` 过滤非管理员的插件分组。插件消息是独立入口，不能用菜单权限替代消息条件。

### 未决项（41 条，12 个路由键）

| 版本范围 | 路由 | 缺少的证据 |
| --- | --- | --- |
| yakitSE、irify、irifyEE、memfit | HTTPFuzzer、WebsocketFuzzer、DataCompare、Plugin_OP | 该版能打开对应编辑器、流量表并满足发送或插件条件 |
| irify、irifyEE | PoC、DB_Risk | 扫描分组、风险结果表的上游入口 |
| irify、irifyEE、memfit | BatchExecutorPage | 对应报文可使用批量执行分组 |
| yakitSE、irify、irifyEE | DB_HTTPHistory、DB_HTTPHistoryAnalysis | Web Fuzzer 及导入、分析链路的真实起点 |
| yakit、yakitEE、memfit | Rule_Management、YakRunner_Audit_Hole | SSA 风险记录到详情或列表的上游路径 |
| 原六版 | ContextMenuResult | 插件执行宿主在该版能产生标签结果及有效 executionID |

这批记录不判不可达，留给 0.4 和 0.6 继续追查。0.2 的完成条件是每条旧记录都有复核结果或具体缺口。

## 0.3 范围调整确认

2026-12-23 产品确认独立 BreachTrace 发行版退出当前范围。保留 Memfit 手动打开 BAS 实验室的源码事实，不裁剪共用组件。本步骤不再要求独立版本补证。

## 0.4 补查非菜单和动态入口

本人已确认 0.1～0.3。按 `3000410f7` 静态补查，不启动应用、不改业务源码。结果写入 [pages.json](../inventory/pages.json)：`routes[].paths` 记录路由页入口，`otherPaths` 记录无路由键的页内视图；`baseline.stage` 更新为 `0.4`。原有 `editions` 判定与 0.1～0.3 字段保持不变。

### 读法

- `kind`：`菜单`、`业务操作`、`标签通信`、`默认标签`、`历史恢复`、`恢复回退`、`自动打开`、`服务端推送`、`弹窗`。
- `from`：起点（`工作区`、路由键、`NewHome`、`编辑器`、`消息中心` 等组件标识）。
- `action`：可见入口或触发条件（含模式、角色等限制）；`via` 是实际接收机制：`menuOpenPage`、`openPage`、`send-to-tab`、`open-route-page`、`forward-main-container-add-compare`、`getInitPageCache`、`extraOpenMenuPage`、`workspace`、`direct`。
- `editions`：该路径适用的六个发行版；`status` 为 `已核实` / `待核实`，`待核实` 的 `gap` 写明缺口。`sources` 保存起点、接收机制和目标渲染分支所在的文件与行号。

### 汇总

| 项 | 结果 |
| --- | --- |
| 路由路径 | 75 个路由共 568 条（全部路由均有）；另有 1 条 `otherPaths`：`HTTPHistoryAnalysis（页内）` |
| 判定 | 路由路径已核实 533、待核实 35；含 otherPath 共已核实 534、待核实 35 |
| 分类 | 菜单 336、业务操作 172、标签通信 41、默认标签 9、历史恢复 4、恢复回退 3、自动打开 2、服务端推送 1（otherPaths 弹窗 1） |
| 0.3 可达格 | 279 个 `status=可达` 的版本格均有至少 1 条已核实路径 |
| 0.3 待核实格（246） | 55 个已有已核实路径：其中 46 个原 `review.result=待核实`；9 个原清单无该版本记录（`Mod_ScanPort` 的 yakitSE/irify/irifyEE/memfit、`Mod_Brute` 的 irify/irifyEE、`Irify_AI_Code_Audit`/yakitEE、`YakRunner_Project_Manager`/yakitEE、`Yak_Java_Decompiler`/yakitEE）。另有 36 个仅有待核实路径，155 个暂无路径；状态与 `review` 留待 0.6 合并复核，本轮未改 |
| 校验 | 全部 1419 个不同 `sources` 引用均指向存在的文件和非空行；条目字段、`via`、`editions`、状态与 `gap` 约束通过；无重复路径。去除 `paths`/`otherPaths` 并还原阶段标记后与 0.3 的 pages.json 逐字节一致。未做运行验证 |

### 待核实路径（35 条，23 个路由）

| 路由（条数） | 缺少的证据 |
| --- | --- |
| HTTPHacker、MITMHacker（各 2） | 分享导入的兼容分支：当前生成点使用 fuzzer 或 DB_HTTPHistory，需有效旧格式样本及服务端返回的 `module` |
| HTTPFuzzer（5） | 历史恢复的写入条件与快照生产端；引擎服务端推送的有效配置样本；编辑器右键与请求参数宿主的菜单开关/有效请求 |
| WebsocketFuzzer、DataCompare（各 1） | 报文编辑器右键菜单按宿主、协议、选区与禁用项显示，未逐个宿主确认 |
| PoC、Mod_Brute（各 1） | 旧 `portscan/PortTable` 当前是否仍挂载（未找到现有界面接入证据） |
| Plugin_OP、Plugin_Hub、ContextMenuResult、Settings（各 1） | 编辑器/插件详情/在线列表/本地列表/调试抽屉/右键菜单的宿主可见条件与账号、插件归属权限 |
| AddYakitScript（4） | 插件详情→编辑、在线列表→编辑、我的插件→编辑、Web Fuzzer 调试抽屉→编辑的入口与权限 |
| BatchExecutorPage（1） | `chatCS` 在当前版本的入口与消息生产方 |
| DB_Ports、PayloadManager（各 1） | 旧端口表/字典组件 `open-route-page-callback` 的父页面挂载与触发条件 |
| SimpleDetect、DB_ChaosMaker（各 1） | 自动打开后初始化/`softMode` 重写标签是否会清除该标签，需运行确认 |
| Modify_Notepad（2） | 各宿主 `copy-to-notepad` 菜单显示；AI 对话 Markdown 保存按钮的显示 |
| AI_Agent（1）、AddAIForge/ModifyAIForge/AddAITool/ModifyAITool（各 1）、Settings（2） | AI 会话内复用编辑入口的真实调用方与权限；工作区导航调用方；模型选择器与 AI MCP 设置的可见性 |

### 建议本人抽查

1. **首页快捷操作的布局与版本**。[Home.tsx:361–362](../../../app/renderer/src/main/src/pages/home/Home.tsx#L361) 的 `isScanMode` 仅在 `isCommunityYakit()`（仅 yakit）且 `softMode` 为 Scan 时为真；扫描布局中的 `PoC`/`BatchExecutorPage`/`Mod_Brute` 仅 yakit，非扫描布局的同类组件为 yakit+yakitEE。`Mod_Brute` 的扫描/非扫描两条路径已分别登记且无重复。
2. **数据包扫描的分流**。[PacketScanner.tsx:39–64](../../../app/renderer/src/main/src/pages/packetScanner/PacketScanner.tsx#L39) 按 `keyword` 是否为空分别打开 `PoC`（`type=2`）或 `BatchExecutorPage`；HTTP 流量表、Web Fuzzer 结果表等起点共用该分流，参数包含记录 ID 与 HTTPS 标记。
3. **页内分析视图与独立分析路由**。Web Fuzzer 结果表查看全部/流量分析可通过自定义回调在当前页打开分析层，记在 `otherPaths` 的 `HTTPHistoryAnalysis（页内）`；独立 `DB_HTTPHistoryAnalysis` 路由的入口另行记录，两者不应合并计数。
4. **旧端口表与字典组件**。旧 `portscan/PortTable` 与字典的 `open-route-page-callback` 只确认了接收端，未找到当前界面挂载，保留为待核实，不作为首次进入依据。

## 0.5 补齐页面实现、弹窗与窗口

本人已确认 0.4，本轮执行 0.5。按 `3000410f7` 静态核对，不启动应用、不改业务源码。结果写入 [pages.json](../inventory/pages.json)（`baseline.stage` 更新为 `0.5`）：
- `routes[]` 增加 `name`、`component`、`path`、`source`（多实现/包装组件加 `related`），并拆分 `NewHome` 为 `Home` 与 `IRifyHome` 两行实现；
- 新增 `implementationAudit`：`routeEnums`（枚举/渲染分支差异）、`directViews`（直接加载业务视图）、`exclusions`（注明理由的排除项）、`coveredByExisting`（已由既有 `startup`/`extras` 行覆盖的候选）、`windows` 与 `otherWindowCreators`（窗口配对）。

### 路由实现与枚举差异

| 项 | 结果 |
| --- | --- |
| 枚举 / 渲染分支 | `YakitRoute` 81 个枚举值，`RouteToPage` 78 个 `case`，盘点前 75 个路由键；拆 `NewHome` 后 76 行实现 |
| 无渲染分支（3） | `PlugInAdminPage`（头像菜单插件管理实际打开 `Plugin_Audit`）、`BatchExecutorRecover`（未找到标签渲染分支）、`PacketScanPage`（数据包扫描按条件打开 `PoC` 或 `BatchExecutorPage`）；理由与 0.1 的「路由核对说明」一致，逐项记入 `routeEnums.noRenderCase` |
| 有渲染分支但无独立行（3） | `ShortcutKey`（渲染 `Settings` 的 `shortcut-key` 面板，与设置页合并计数）、`ManageRightClickPlugins`（保留独立渲染分支，从设置进入）、`Beta_WebShellOpt`（保留标签渲染分支，网站管理列表当前用抽屉）；记入 `routeEnums.renderCaseWithoutOwnRow` |
| 同键不同实现 | 仅 `NewHome`：`isIRify()` 为真时渲染 `IRifyHome`（`irify`/`irifyEE`），否则渲染 `Home`（`yakit`/`yakitEE`，其余非 IRify 版本沿用待核实）。两行分别标记非适用版本的 `不可达` 及依据（`newRoute.tsx:932`），原 0.4 路径按实现归属拆分（`Home` 2 条默认标签，`IRifyHome` 1 条） |
| 实现字段 | 76 行均填 `name`/`component`/`path`/`source`；`HTTPFuzzer` 主实现 `WebFuzzerPage` + `related: HTTPFuzzerPage`，`Plugin_Audit` 主实现 `OnlineJudgment` + `related: PluginManage`，其余为单一组件；启动首屏仍是 `startup[2]` 的 `ProjectManage`，与项目内首页 `NewHome` 分行 |

### 直接加载的业务视图

`implementationAudit.directViews` 记录 13 个由公共壳直接加载、且未被 `routes`/`startup`/`extras` 单独登记的视图。每条含入口（`entries`）和原范围历史判定（`editions`，91 格：可达 54 / 待核实 32 / 不可达 5）：

| 视图（组件） | 入口摘要 | 可达 / 待核实 / 不可达 |
| --- | --- | --- |
| `BaseConsoleDrawer` | 顶栏引擎 Console 图标 → 左/右/底停靠 | 7 / 0 / 0 |
| `CeApiKeysListModal` | AI 额度耗尽通知 → 更换 API Key；用量统计 → 查看全部 API Key | 3 / 4 / 0 |
| `NewThirdPartyApplicationConfig` | 执行 AI 插件且配置校验失败 | 0 / 7 / 0 |
| `PluginHasParamsModal` | 旧 codec/插件 `onOpenFuzzerModal` 带参；右键插件执行需要参数 | 0 / 7 / 0 |
| `YakitGetOnlinePlugin` | 全局状态 → 本地插件为空 → 一键下载；旧 codec `isGetPlugin` | 5 / 2 / 0 |
| `ScrecorderModal` | 顶栏设置 → 截屏/录屏 → 录屏 | 7 / 0 / 0 |
| `YakitRiskDetails` | 非 IRify 顶栏最新风险项 → 详情；子窗口 `openRiskNewWindow` | 5 / 2 / 0 |
| `YakitCodeScanRiskDetails` | 非 IRify 顶栏最新风险项 → 代码扫描风险详情 | 5 / 2 / 0 |
| `YakitAuditRiskDetails` | IRify 顶栏最新 SSA 审计风险项 → 详情 | 2 / 5 / 0 |
| `DatabaseUpdateModal` | 顶栏设置 → CVE 数据库 → 全量/增量更新 | 6 / 1 / 0 |
| `NewProjectAndFolder` | 顶栏设置 → 项目 → 加密导出 / 保存为新项目 | 6 / 1 / 0 |
| `TransferProject` | 顶栏设置 → 项目 → 明文导出 | 6 / 1 / 0 |
| `IRifyApplySyntaxFlowRuleUpdate` | IRify 全局状态浮层 → 规则库缺失/需更新 | 2 / 0 / 5 |

- `coveredByExisting` 登记 18 项已由既有行覆盖的候选：`SoftwareSettings`/`ProjectManage`（`startup[2]`）、`EnterpriseJudgeLogin`（`startup[0]/[1]`）、`Login`/`SetPassword`/`SelectUpload`/`RobotControl`/`DynamicControl` 子视图/`CeUsageStatisticsModal`（`startup[5,16,17,15,18,19]`）、`MessageCenterModal`（`startup[7]`）、`IRifyUpdateProjectManagerModal`（`startup[13]`）、`DownloadAllPlugin`（`startup[8]`）、`ImportLocalPlugin`（`startup[12]`）、`CustomizeMenu`（`startup[6]`）、`MemfitWhatsNewModal`（`startup[14]`）、`MemfitWorkspace`（`startup[9]`）、`OpenPacketNewWindow`/`RightBugAuditResult`（`extras` Child 行）。
- `exclusions` 登记 19 项并写明理由：顶栏状态控件（`PerformanceDisplay`）、更新弹窗（`DownloadYakit`/`DownloadYaklang`）、无独立界面的执行宿主（`ContextMenuExecutionHost`）、被页面/弹窗内嵌的复用视图（`PluginExecuteResult`/`PluginExecuteProgress`/`ExecuteEnterNodeByPluginParams`/`TaskNotification`/`TaskErrNotification`/`ControlOperation`）、通用标签/编辑器/进度控件（`BatchAddNewGroup`/`BatchEditGroup`/`TabRenameModalContent`/`PageItem`/`ImportExportProgress`/`YakitEditor`）、HTTPFuzzer 页内序列子视图（`FuzzerSequenceWrapper`/`FuzzerSequence`）。`YakChatCS` 当前无可达入口：`chatShow` 仅由 `onChatCS` 设置，而 `onChatCS` 无调用方（旧悬浮入口已在 JSX 中注释），列为排除项。

### 弹窗与窗口配对

`implementationAudit.windows` 将主进程 `BrowserWindow` 创建点与入口、占位和最终视图配对：

| 窗口 | 创建/加载 | 入口与占位 → 最终视图 |
| --- | --- | --- |
| 主窗口 | `app/main/index.js:312`（`loadURL`/`loadFile` 294–295） | `index.html` → `src/index.tsx:90` → `NewApp`/`MainOperator`；`window=child`、`window=markdown-pdf-print` 分别走下方子窗口/打印条目 |
| Link | `app/main/index.js:200,226–227` | `engine-link.html` → `engineLinkStartup` App；同一启动页内切换视图，无独立占位 |
| Aux | `AuxWindowManager.js:139`，加载目标 58–86 | `yakit-aux.html` → `aux-bootstrap.ts` → `aux-entry.tsx` → `AuxWindowApp`（EngineConsole / AiChatLog / AiConcurrentStream） |
| Child | `openNewChildWindow/index.js:96,123–131` | 先加载 `yakit-aux.html?mode=child-loading`（`aux-bootstrap.ts:2–8` 只显示加载提示并发送 `ready-to-load-child`）→ `index.html?window=child` → `ChildNewApp`（`openPacketNewWindow` / `openRiskNewWindow` / `openSSARiskNewWindow`） |
| Markdown PDF | `assets.js:1045,1061,1073–1077` | 隐藏窗口加载 `index.html?window=markdown-pdf-print` → `MarkdownPdfPrintPage`（`src/index.tsx:87–88`） |
| 报告模板 PDF | `assets.js:820–864` | 隐藏窗口解压 `report/template.zip`（`getHtmlTemplateDir()`）并注入 `initData` 后 `loadFile(入口 HTML)`，无可见占位 |
| 报告导出资源 | `reportExport/service.js:53–75` | 隐藏窗口加载 `dist/electron/resources/report-export/index.html`，内部渲染资源（非业务页面） |

另在 `otherWindowCreators` 记录微信 OAuth 授权窗（`userInfo.js:108–128`，外部登录 URL）与截图选区浮层（`screenshots/index.js:191`），说明其不属业务页面归属。

### 校验

- 76 个路由实现行的 `path` 均存在，`source` 指向 `newRoute.tsx` 的对应 `case`；多组件仅上述 3 处（含 `NewHome` 拆分）。
- `directViews` 的 13 个实现文件均存在，所有 `entries`/`editions`/`exclusions`/`coveredByExisting`/`windows` 的 `sources` 均通过 `文件#L行号` 的存在性校验（本轮涉及 1660 个不同引用均指向非空源码行），当时版本列齐全且待核实项有 `gap`。
- 0.4 路径总数与状态计数保持不变（568 条路由路径、533 已核实 / 35 待核实，`otherPaths` 1 条）；`NewHome` 拆分为两行后仍为 75 个路由键 / 76 个实现行。未做运行验证。

### 建议本人抽查

1. `NewHome` 两行实现与非适用版本的 `不可达` 依据（`newRoute.tsx:932`）；启动首屏 `startup[2] ProjectManage` 与项目内首页已分开。
2. `CeApiKeysListModal` 的两个入口与社区版限定：`AIReActChat.tsx:353` 的 `isCommunityEdition()` 条件、`UserMenuModals.tsx:129–160` 的事件监听/渲染。
3. `YakChatCS` 排除依据：`MainOperator.tsx:318–322,571–575` 中 `chatShow` 仅由无调用方的 `onChatCS` 设置。
4. Child 窗口的占位到最终视图切换：`aux-bootstrap.ts:2–8` 只显示 loading 并发送 `ready-to-load-child`，随后才加载 `index.html?window=child`。

## 0.1–0.5 复核

按 PLAN-01 步骤 0 的验收条件，对照 `pages.json`、原 HTML 和 `3000410f7` 源码做了静态复核。未启动应用，未改业务代码。本次复核当时 0.5 待本人确认，后已由本人确认并勾选。

| 步骤 | 复核结论 | 主要证据 |
| --- | --- | --- |
| 0.1 | 通过 | 原 HTML 为 6 版、75 路由键、271 条版本记录、20 条启动、69 条版本描述、6 组 extras、176 处源码索引。JSON 原记录与名称、说明、来源一致；176 个索引均被引用；6 个例外枚举仍在 extras。 |
| 0.2 | 通过 | 271 条路由复核为沿用 151、修正 79、待核实 41；启动 69 条为沿用 43、修正 26。对照 `dd047cd1b`→`3000410f7`：45 条引用文件全变且均修正，43 条部分变化中 33 修正 / 10 待核实，183 条未变中 151 沿用 / 1 修正 / 31 待核实。176 处旧来源为 138 行号不变、37 处重定位、1 处文件删除。Memfit 更新说明只保留自动弹出证据。 |
| 0.3 | 范围调整完成 | 独立版本退出本轮验收；历史统计不再用于当前清单。 |
| 0.4 | 通过，卡片计数已更正 | 75 路由共 568 条路径，全部路由均有路径；已核实 533、待核实 35。原卡片写成 534/535，与 568=533+35 不符，已按 JSON 改正。279 个当时可达格均有已核实路径；55 个原待核实格已有已核实路径，状态留给 0.6。 |
| 0.5 | 数据与抽查通过，本人已确认 | 81 枚举、78 渲染分支；`NewHome` 拆成 `Home`/`IRifyHome` 后 76 行。3 个无渲染分支、3 个有分支但无独立行均已解释。13 个直接视图 91 格为可达 54 / 待核实 32 / 不可达 5。主进程 9 处 `BrowserWindow` 均已配对。当前引用除历史删除文件外均指向非空行。 |

### 复核中记下、不阻塞 0.5 确认的事项

1. **0.4 卡片计数笔误**：已把“已核实 534 / 含 otherPath 535”改为 533 / 534。
2. **`ManageRightClickPlugins`、`Beta_WebShellOpt`**：0.5 已说明它们有独立渲染分支但未单列实现行。`MainOperatorContent.tsx` 仍保留对应打开分支。是否补行留给 0.6，按“一行对应一个页面实现”再定。
3. **运行时未验证项保持待核实**：`SimpleDetect` 自动打开后，初始化可能清空并重写标签，未运行确认。
4. **0.2 当时的 587 个当前引用**：现文件已叠加 0.3–0.5，无法从当前 JSON 还原该历史计数。当前非 `original` 引用均可定位。

## 0.6 合并结果，复核争议项

本人已确认 0.5，本轮执行 0.6。按 `3000410f7` 静态合并 0.2～0.5 结果并复核争议项，不启动应用、不改业务源码。结果写入 [pages.json](../inventory/pages.json)（`baseline.stage` 更新为 `0.6`，新增 `implementationAudit.reconciliation`）。

### 合并与回填

- 以 0.3 的可达格为起点，对 0.4 的 `status=已核实` 路径做传递闭包（起点为 `工作区`/`引擎`，或起点路由在该版本已可达）。55 个 `status=待核实` 的版本格可回填为 `可达`（其中 46 个原 `review.result=待核实`，9 个原清单无该版本记录）；每格在 `review.sources` 合并原证据与新路径证据，保留 `previousResult`/`previousGap`。
- 76 行实现共 532 个版本格：**可达 334、待核实 143、不可达 55**（`review.result`：沿用 151、修正 79、补录 104、待核实 13、排除 48）。0.2/0.3 原 67 个 `review.result=待核实`：46 个回填可达，8 个 AI 资源/编辑项复核为不可达，13 个保留待核实。
- 0.4 的 568 条路由路径与 `otherPaths` 1 条保持，未改业务代码。
- `reconciliation.mergedDuplicates` 记录同实现重复项处理：`AddAIForge`/`ModifyAIForge` 共用 `ForgeEditor.tsx`、`AddAITool`/`ModifyAITool` 共用 `AIToolEditor.tsx`，因路由参数与页面入口不同保留两行实现；`YakitRiskDetails` 弹窗/子窗口复用同组件，在 `directViews` 内合为一条实现记录并保留两个入口；`ShortcutKey`、`ManageRightClickPlugins`、`Beta_WebShellOpt` 为兼容/复用路由，不新增独立实现行。

### 五项争议复核

| 疑点 | 结论 | 已查范围、证据与下一步 |
| --- | --- | --- |
| YakitSE 审计入口 | 保留待核实 | `SimpleDetect` 结果使用 `PluginExecuteResult`（`SimpleDetect.tsx:796`）；`ssa-risk` 标签会渲染 `AuditHoleTableOnTab`，其「查看全部」打开 `YakRunner_Audit_Hole`（`PluginExecuteResult.tsx:173-174,650-654`）。但前端显式构造 `ssa-risk` 标签的只有 `YakRunnerCodeScan.tsx:1976` 与 `ruleManagement/template.tsx:937`，均不在 yakitSE 内置入口；未确认引擎流是否会为 SimpleDetect 下发 `ssa-risk`。下一步：在 yakitSE 用能产生风险的 SimpleDetect 插件运行，核对结果 `tabsState` 是否含 `ssa-risk`，确认「查看全部」跳转；验证前审计相关路由保持待核实。 |
| 两个 IRify 版本的端口与弱口令检测 | 已在 0.7 更正 | HTTP History 与旧插件结果使用不同的网站树。原回填依据失效，`Mod_ScanPort`、`Mod_Brute` 与 `DB_Ports` 均保留待核实。 |
| MITM 分享导入 | 保留待核实（旧格式兼容） | 导入端接收 `res.module=HTTPHacker/MITMHacker`（`ShareImport/index.tsx:105-110`），`send-to-tab` 打开对应路由（`MainOperatorContent.tsx:1666-1671`）；但当前生成点只有 `module=fuzzer`（`HTTPFuzzerPage.tsx:3898`、`FuzzerSequence.tsx:2758`）与 `module=DB_HTTPHistory`（`HTTPFlowTable.tsx:2905`），未找到生成 HTTPHacker/MITMHacker 分享的当前入口。4 条兼容路径的 `gap` 已更新并保留待核实。下一步：取得 module=HTTPHacker/MITMHacker 的有效旧格式分享样本，验证导入、extract 与打开；无样本前不据此扩大版本范围。 |
| AI 会话与资源编辑 | 已判定 | `AI_REPOSITORY`/`AI_Memory`/`AI_Tool`/`AI_Forge` 仅由 Memfit 的 AI 菜单、默认标签和顶栏试验性入口提供（`newRoute.tsx:1303,1311-1314,669`；`FuncDomain.tsx:779-786,935`；`MenuMode.tsx:499`）；`AddAIForge`/`ModifyAIForge`/`AddAITool`/`ModifyAITool` 只由 `AI_Forge`/`AI_Tool` 列表页调用（`AIForge.tsx:135,360`、`AITool.tsx:140,359`；`ForgeName.tsx:73,92`、`AIToolList.tsx:81,102`），AI 会话未调用对应 handle。原范围非 Memfit 6 版 × 8 路由共 48 格，当前六版为 40 格标记 `不可达`（附理由与证据，保留旧记录于 `previousResult`/`previousGap`），Memfit 保持可达；4 条 AI_Agent 猜测路径标记 `resolution.conclusion=排除`。不再从“会话可达”推断资源/编辑页可达。 |
| 兼容路由及旧入口 | 已判定（保留兼容分支） | `ShortcutKey` 渲染 `Settings(anchor=shortcut-key)`（`newRoute.tsx:1090-1093`，设置入口 `SettingsContent.tsx:27`），不补行；`ManageRightClickPlugins` 有独立组件但当前 UI 使用设置内嵌 `RightClickPluginsSettings`（`SettingsContent.tsx:33`），仅保留旧 `openPage` 与缓存恢复分支（`MainOperatorContent.tsx:1050,1389,2349,2565`），不补行；`Beta_WebShellOpt` 的 `WebShellDetailOpt` 已被网站管理列表抽屉直接复用（`WebShellTable.tsx:248-249,552`），旧 `addToTab` 已注释，不补行；`PlugInAdminPage`/`BatchExecutorRecover`/`PacketScanPage` 无渲染分支，维持 0.5 解释。 |

### 未决项清单

完整明细在 `implementationAudit.reconciliation.unresolved`（47 条路由条目 + 10 条直接视图条目，均含 `editions`、`checked`、`missing`、`nextStep`）。摘要：

| 类别 | 数量与说明 |
| --- | --- |
| 路由版本格 | 143 个 `待核实`，分布在 47 个路由；其中 42 个路由仅无路径、4 个路由仅待核实路径、1 个路由兼有（见下表与 JSON） |
| 路由待核实路径 | 31 条，分布在 19 个路由；另有 4 条 AI_Agent 猜测路径已标 `resolution=排除`，不再计入未决 |
| 直接视图版本格 | 32 个待核实，涉及 10 个视图：`CeApiKeysListModal`(4)、`NewThirdPartyApplicationConfig`(7)、`PluginHasParamsModal`(7)、`YakitGetOnlinePlugin`(2)、`YakitRiskDetails`(2)、`YakitCodeScanRiskDetails`(2)、`YakitAuditRiskDetails`(5)、`DatabaseUpdateModal`(1)、`NewProjectAndFolder`(1)、`TransferProject`(1) |
| 0.2/0.3 旧待核实剩余 | 范围调整前历史统计，不列入当前任务 |

保留待核实的路由路径（按目标路由）：`HTTPHacker`、`MITMHacker`（分享导入旧格式，各 2）、`HTTPFuzzer`（历史恢复/引擎推送/编辑器/请求参数，5）、`WebsocketFuzzer`、`DataCompare`（报文编辑器右键，各 1）、`PoC`、`Mod_Brute`（旧端口表，各 1）、`Plugin_OP`（编辑器旧插件，1）、`Plugin_Hub`（检测页插件入口，1）、`BatchExecutorPage`（chatCS，1）、`DB_Ports`（旧端口表回调，1）、`PayloadManager`（字典组件，1）、`AddYakitScript`（插件入口/调试抽屉，4）、`SimpleDetect`（自动打开后标签保持，1）、`Modify_Notepad`（复制到笔记/保存按钮，2）、`AI_Agent`（工作区导航调用方，1）、`ContextMenuResult`（编辑器右键宿主，1）、`Settings`（编辑器/AI 设置入口，3）。

核实前保留相关路由、路径、渲染分支和兼容入口，不据此删除注册。

### 校验

- 本轮新增/更新的 `reconciliation`、`review`、`paths` 与 `resolution.sources` 引用均通过 `文件#L行号` 存在且非空校验（无错误）。
- 0.4 的 568 条路由路径与 1 条 `otherPaths` 保持；76 行实现、532 个版本格（334 可达 / 143 待核实 / 55 不可达）计数一致；未做运行验证。

### 建议本人抽查

1. 0.6 当时回填了 55 格。0.7 复查后撤回其中 6 格，不能再从 HTTP History 推断旧网站树可达。
2. AI 资源/编辑 48 格 `不可达` 的依据（`newRoute.tsx:1303,1311-1314`、`AIForge.tsx:135,360`、`AITool.tsx:140,359`）及 4 条 AI_Agent 猜测路径的 `resolution`。
3. 兼容路由决议（`ShortcutKey`、`ManageRightClickPlugins`、`Beta_WebShellOpt` 不补行）。
4. `MITM 分享导入` 的 4 条待核实路径已更新 `gap` 与来源，确认旧格式兼容是否继续按待核实保留。

## 0.7 分组依据

分组时的数量和核查方向保留如下。当前结果见[逐项清单](../tasks/00-前期准备/DEV-01-六版页面盘点.md#逐项清单)。

| 顺序 | 范围 | 初始数量 | 这一组要查什么 |
| --- | --- | --- | --- |
| A | 简易版弹窗 | 3 项 / 3 格 | 先看简易版设置菜单，再查其他按钮、事件是否也能打开同一弹窗。 |
| B | 菜单与工具 | 12 项 / 40 格 | 依次查内置菜单、自定义菜单、标签栏搜索和页面内跳转。相同菜单只查一次，逐项判断版本条件。 |
| C | 审计与 AI | 10 项 / 16 格 | 先确认项目和结果页，再查依赖它们的历史、漏洞和详情。上游未证实时，继续找独立入口。 |
| D | 端口与网站树 | 3 项 / 8 格 | 区分两种网站树和两种端口表，核对实际挂载的位置。这里只查页面跳转，不执行检测。 |
| E | 已移出范围 | 0 项 | 原 E01 不再纳入本轮验收。 |
| F | 账号菜单 | 8 项 / 21 格 | 先核对平台和角色条件，再按已有测试账号验证。同名的两个用户管理页按路由键分别确认。 |
| G | MITM 页面归属 | 2 项 / 8 格 | 逐个核对旧格式和当前接收逻辑。需要真实旧分享时记录样本要求，缺样本就保留兼容分支。 |
| H | 待查路径 | 24 条 | 只查指定打开方式。前面已核实的路径直接引用证据，避免重复查。 |
| I | Web Fuzzer 范围联动 | 3 项 / 6 格 | 核对失去已确认上游入口的页面是否仍需并有独立入口。 |

## 逐项复核时的统计

这份附录保留了步骤 0.7 每次复核时记录的数字。要查现在还需处理什么，直接看[交付检查](../tasks/00-前期准备/DEV-01-六版页面盘点.md#交付检查)和[拆版对照](../inventory/index.html#review)。

每行对应一次记录，按原文顺序排列。列出数量的源码引用检查当时均通过。A01～A03 用 jsdom 核对按钮和路径，其余功能按当时待核实的数量记录。

| 功能记录 | 检查的源码引用数 | 当时的待查项 |
| --- | ---: | --- |
| [A01](../records/review-ab.md#a01-复核记录) | 2,004 | 100 个待核实版本按钮，24 条待查路径 |
| [A02](../records/review-ab.md#a02-复核记录) | 2,029 | 99 个待核实版本按钮，24 条待查路径 |
| [A03](../records/review-ab.md#a03-复核记录) | 2,042 | 98 个待核实版本按钮，24 条待查路径 |
| [B01](../records/review-ab.md#b01-复核记录) | 2,058 | 35 个待核实功能 |
| [B03](../records/review-ab.md#b03-复核记录) | 2,075 | 32 个待核实功能 |
| [B04](../records/review-ab.md#b04-复核记录) | 2,077 | 31 个待核实功能 |
| [B05](../records/review-ab.md#b05-复核记录) | 2,079 | 30 个待核实功能 |
| [B06](../records/review-ab.md#b06-复核记录) | 2,079 | 29 个待核实功能 |
| [B07](../records/review-ab.md#b07-复核记录) | 2,079 | 28 个待核实功能 |
| [B08](../records/review-ab.md#b08-复核记录) | 2,088 | 27 个待核实功能 |
| [B09](../records/review-ab.md#b09-复核记录) | 2,089 | 26 个待核实功能 |
| [B10](../records/review-ab.md#b10-复核记录) | 2,092 | 25 个待核实功能 |
| [B11](../records/review-ab.md#b11-复核记录) | 2,093 | 24 个待核实功能 |
| [B12](../records/review-ab.md#b12-复核记录) | 2,074 | 33 个待核实功能 |
| [C01](../records/review-c.md#c01-复核记录) | 2,095 | 23 个待核实功能 |
| [C02](../records/review-c.md#c02-复核记录) | 2,097 | 22 个待核实功能 |
| [C03](../records/review-c.md#c03-复核记录) | 2,097 | 21 个待核实功能 |
| [C04](../records/review-c.md#c04-复核记录) | 2,099 | 20 个待核实功能 |
| [C05](../records/review-c.md#c05-复核记录) | 2,099 | 19 个待核实功能 |
| [C06](../records/review-c.md#c06-复核记录) | 2,100 | 18 个待核实功能 |
| [C07](../records/review-c.md#c07-复核记录) | 2,100 | 17 个待核实功能 |
| [C08](../records/review-c.md#c08-复核记录) | 2,102 | 16 个待核实功能 |
| [C09](../records/review-c.md#c09-复核记录) | 2,105 | 15 个待核实功能 |
| [C10](../records/review-c.md#c10-复核记录) | 2,106 | 14 个待核实功能 |
| [D01](../records/review-df.md#d01-复核记录) | 2,148 | 13 个待核实功能 |
| [D02](../records/review-df.md#d02-复核记录) | 2,157 | 12 个待核实功能 |
| [D03](../records/review-df.md#d03-复核记录) | 2,159 | 11 个待核实功能 |
| [F01](../records/review-df.md#f01-复核记录) | 2,207 | 10 个待核实功能 |
| [F02](../records/review-df.md#f02-复核记录) | 2,211 | 9 个待核实功能 |
| [F03](../records/review-df.md#f03-复核记录) | 2,218 | 8 个待核实功能 |
| [F04](../records/review-df.md#f04-复核记录) | 2,231 | 7 个待核实功能 |
| [F05](../records/review-df.md#f05-复核记录) | 2,234 | 6 个待核实功能 |
| [F06](../records/review-df.md#f06-复核记录) | 2,240 | 5 个待核实功能 |
| [F07](../records/review-df.md#f07-复核记录) | 2,247 | 4 个待核实功能 |
| [F08](../records/review-df.md#f08-复核记录) | 2,253 | 3 个待核实功能 |
| [G01](../records/review-gi.md#g01-复核记录) | 2,185 | 11 个待核实功能 |
| [G02](../records/review-gi.md#g02-复核记录) | 2,186 | 11 个待核实功能 |

下列路径复核时，功能进度均为 36/38。路径总数在历史记录中从 25 变为 24，[H02 已移出范围](../records/review-h.md#h02-复核记录)。

| 路径记录 | 检查的源码引用数 | 当时的路径进度 |
| --- | ---: | --- |
| [H03](../records/review-h.md#h03-复核记录) | 2,293 | 1/25 |
| [H05～H10](../records/review-h.md#h05h10-复核记录) | 2,319 | 7/25 |
| [H11](../records/review-h.md#h11-复核记录) | 2,303 | 1/25 |
| [H12](../records/review-h.md#h12-复核记录) | 2,306 | 1/25 |
| [H13](../records/review-h.md#h13-复核记录) | 2,307 | 1/25 |
| [H14](../records/review-h.md#h14-复核记录) | 2,307 | 1/25 |
| [H11～H14 二次复核](../records/review-h.md#h11h14-二次复核) | 2,325 | 7/25 |
| [H15](../records/review-h.md#h15-复核记录) | 2,337 | 8/25 |
| [H16](../records/review-h.md#h16-复核记录) | 2,352 | 9/25 |
| [H17](../records/review-h.md#h17-复核记录) | 2,362 | 10/25 |
| [H18](../records/review-h.md#h18-复核记录) | 2,365 | 11/25 |
| [H19](../records/review-h.md#h19-复核记录) | 2,375 | 12/25 |
| [H20](../records/review-h.md#h20-复核记录) | 2,385 | 13/25 |
| [H21](../records/review-h.md#h21-复核记录) | 2,390 | 14/25 |
| [H22](../records/review-h.md#h22-复核记录) | 2,396 | 15/25 |
| [H23](../records/review-h.md#h23-复核记录) | 2,413 | 16/25 |
| [H15～H23 二次复核](../records/review-h.md#h15h23-二次复核) | 未单列 | 16/25 |
| [H24](../records/review-h.md#h24-复核记录) | 2,422 | 17/25 |
| [H25](../records/review-h.md#h25-复核记录) | 2,430 | 18/24 |
| [H24～H25 二次复核](../records/review-h.md#h24h25-二次复核) | 2,443 | 18/24 |
