# DEV-01 H 组 · 打开路径

> 本文保留原验收依据。2026-12-24 [SCOPE-10](../tasks/DEV-01.md#scope-10-增量复核) 和 [SCOPE-14](../tasks/DEV-01.md#scope-14-增量复核) 更新了审计页、SSA 风险详情、独立 AI 会话及旧项目迁移的范围。[SCOPE-15](../tasks/DEV-01.md#scope-15-增量复核) 已确认两版 Yakit 去掉独立 AI 会话，保留各功能内嵌 AI。

[返回任务卡](../tasks/DEV-01.md#逐项清单) · [页面清单](../inventory/index.html) · [公共决策](../README.md#公共决策记录)

24 条路径均已判定，H02 已移出范围。首屏和分享导入优先看 [SCOPE-08](#scope-08-首屏与分享导入)。其余按编号查找。

下文记录当时的判断和依据。最新结果看[交付检查](../tasks/DEV-01.md#交付检查)，范围以公共决策为准。当时查了多少处引用、还有多少项待查，见[历史统计](../archive/step-0.md#逐项复核时的统计)。

[SCOPE-08 首屏与分享导入](#scope-08-首屏与分享导入) · [H01](#h01-复核记录) · [H02](#h02-复核记录) · [H03](#h03-复核记录) · [H04](#h04-复核记录) · [H05～H10](#h05h10-复核记录) · [H11](#h11-复核记录) · [H12](#h12-复核记录) · [H13](#h13-复核记录) · [H14](#h14-复核记录) · [H11～H14 复查](#h11h14-二次复核) · [H15](#h15-复核记录) · [H16](#h16-复核记录) · [H17](#h17-复核记录) · [H18](#h18-复核记录) · [H19](#h19-复核记录) · [H20](#h20-复核记录) · [H21](#h21-复核记录) · [H22](#h22-复核记录) · [H23](#h23-复核记录) · [H15～H23 复查](#h15h23-二次复核) · [H24](#h24-复核记录) · [H25](#h25-复核记录) · [H24～H25 复查](#h24h25-二次复核)

### SCOPE-08 首屏与分享导入

2026-12-23 发起人确认。H01 按发起人首次打开项目的实测结果更正，H11～H14 按前端代码复核。2026-12-24 [SCOPE-18](product-questions.md#scope-18-复核) 更新 H11、H12 的目标范围，原始源码证据保留。页面归属 41/41，路径 24/24。

| 编号 | 适用版本 | 确认结果 | 仍需验收 |
| --- | --- | --- | --- |
| H01 | yakitSE | 首次打开项目未自动打开「安全检测」，简易菜单可手动打开 | [挂载时发出打开请求](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2968)后可能被[初始化重写](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3035)，尚未确认原因。原自动打开要求尚未满足 |
| H11 顶栏、H12 Web Fuzzer | 六版均排除 | 基线收到 `httpHacker` 且流量提取成功可打开 V1，拆版后禁止 | 按 [SCOPE-19](product-questions.md#scope-19-复核) 提示并停止，不提取流量、不打开 V1 |
| H13 顶栏、H14 Web Fuzzer | yakit、yakitEE | 返回 `mitm-hijack` 且流量提取成功时，可打开 MITM V2 | 真实分享来源、页面渲染和导入数据展示。其他四版按 SCOPE-19 提示并停止 |

[顶栏](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L56)和 [Web Fuzzer / 序列](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImportExportData/index.tsx#L188)共用 [ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L105)。工作区按[返回的模块](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1666)选择页面。V1 全部下线，V2 沿用 SCOPE-02 排除其余四版。共享导入须保留。

**验证**　基线 `3000410f7`。离线模拟提取结果和 IPC，分别验证两个 MITM 协议值的分发，以及[新建和选中已有标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2189)。普通 `fuzzer` 和 `db-http-request` 仍打开各自页面，模拟 V2 流量提取失败时未打开标签。当前分享生成端仅找到这两种普通格式。未启动客户端或访问真实服务，历史定位事件仍未找到渲染端接收方。见[首屏回归](../../knowledge-base/edition-split/startup.md#simpledetect-自动打开)和[分享导入回归](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发)。

### H01 复核记录

> 发起人实测，简易版首次打开项目时未自动打开「安全检测」。此前提出的自动打开要求与当前表现有差异。本次仅更正盘点记录，未改启动逻辑。

按 `3000410f7` 核对简易版首屏自动打开 [YakitRoute.SimpleDetect](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1032)。本项仅记录首次打开项目的表现，未推断重新打开项目时的行为。 简易版 `SimpleDetect` 页面本身保持可达，依据是已核实的简易菜单路径。本项不改页面矩阵。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | 首次打开项目，工作区挂载后[请求打开](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2968) | 发起人实测未自动打开 | [简易版](../../../app/renderer/src/main/src/utils/envfile.tsx#L63)默认标签[为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)，当前页初始为[空字符串](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L686)。挂载后先走 [extraOpenMenuPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2755)。`SimpleDetect` 不在 [SingletonPageRoute](../../../app/renderer/src/main/src/routes/newRoute.tsx#L521)，会走[多开分支](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2770)并[写入标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2298)。随后 [softMode 初始化](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3021)因 [isEnterpriseEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L79) 为真而 [clearAllData](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3028)，再用空列表[重写标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3035)。该顺序可能导致标签被覆盖，具体原因未确认。 | 首次进入不计自动入口 |

**已核实的打开方式（对照）**　简易菜单「安全检测」可打开本页。任务列表恢复也依赖本页已打开。这两条不是 H01 要判定的自动打开路径。

**初始化顺序**　自动打开 effect 依赖为空数组。初始化 effect 依赖 [softMode](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3128)。React 按声明顺序执行，自动打开在前，初始化在后。初始化还会把当前页设回 [getInitActiveTabKey](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3098) 的空字符串。后续若 `softMode` 变化，初始化会再跑一遍。本轮依据发起人反馈记录首屏结果，未通过运行跟踪验证原因。

**其他路径**　简易版跳过项目管理，连接引擎后直接进入工作区。菜单点击经 [openMenu](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L343) 和 [menuOpenPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L921) 打开本页。

**回归**　首次打开项目时，不点击菜单，等初始化结束再检查是否出现并选中安全检测标签。然后单独验证简易菜单入口。再次打开项目的结果分开记录。

**已同步**　[H01](#scope-08-首屏与分享导入) 已按首次打开项目的实测结果勾选。手动入口仍可达，页面归属不变。

### H02 复核记录

已移出当前范围，不再要求该独立版本的自动打开验证；Memfit 的手动入口仍保留。编号不复用。

### H03 复核记录

**当前 SCOPE-03 范围：** Web Fuzzer 仅 yakit、yakitEE、memfit 保留，此路径只计入这三版；其它版本的原源码记录仅作为后续版本限制回归证据。

按 `3000410f7` 核对 Web Fuzzer 子标签右键恢复 [YakitRoute.HTTPFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。本项只判断这条历史标签恢复路径。**本人已确认六版已核实。** 六版 `HTTPFuzzer` 页面本身已可达，本项不改页面矩阵。启动时读取 `FuzzerCache` 的自动恢复已另记为 yakit、yakitEE 已核实。H04 的工作区交接恢复另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、yakitSE、irify、irifyEE、memfit | 已有 Web Fuzzer 子标签 → [右键恢复标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6000) → 选择历史配置 | 能打开。需当前项目已有历史配置 | 子标签右键在路由为 HTTPFuzzer 时加入恢复项，没有版本开关。点击后走 [onRestoreHistory](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3806)，弹出[恢复框](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/TabRenameModalContent.tsx#L92)并 [QueryFuzzerConfig](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/utils.ts#L68)。有数据则 [fetchFuzzerList](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3841) 按覆盖或新建重建标签；无数据则[提示没有历史](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3855)。历史由发送请求时[自动保存当前页](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L1769)、子标签栏[保存按钮](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L7040)和[快捷键](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L1299)写入 [SaveFuzzerConfig](../../../app/main/handlers/httpFuzzer.js#L596)。这些写入同样没有版本开关。 | 已核实 |

**写入与读取**　发送请求后会保存当前页配置。保存按钮和快捷键会保存当前全部 Web Fuzzer 节点。恢复框按条数查询最近历史，不按被右键的那一个子标签过滤。主进程把 `SaveFuzzerConfig` / `QueryFuzzerConfig` 转给引擎，渲染端没有按发行版拦截。[openWebFuzzerProject](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4115) 只在缓存版绑定项目；非缓存版没有该绑定，[trackWorkspaceHistory](../../../app/renderer/src/main/src/store/webFuzzerHandoff.ts#L16) 仍会执行保存。序列历史是附加恢复，标签重建以 `QueryFuzzerConfig` 返回的配置为准。

**和其他恢复的区别**　[isWFCacheEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L50) 为假时，[onInitFuzzer](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3185) 直接返回，启动不会自动灌入缓存标签。这不影响本项的手动恢复。一级标签右键菜单没有恢复项，必须右键子标签。

**验证与后续**　已核对六版页面可达、子标签右键、恢复弹窗、三种写入入口和主进程转发。未启动客户端，也未核对引擎库里的实际历史记录。回归时先打开本页并留下历史，再右键子标签恢复。

**范围调整前**　路径已标已核实。H03 已勾选。

### H04 复核记录

**发起人已确认**　yakit、yakitEE 在使用支持工作区交接协议的引擎时有条件可达。其余四版不注册该路径。实际连接的引擎未联调。

按 `3000410f7` 核对工作区交接恢复 [YakitRoute.HTTPFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。本项只判断这条交接恢复路径。 yakit、yakitEE 的 `HTTPFuzzer` 页面本身已可达，本项不改页面矩阵。H03 的右键历史恢复已核实。H25 的 `web_fuzzer_tab` 推送另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE | MCP 改工作区 → 引擎发交接帧 → 前端读快照并应用标签树 | 前端接收和应用链路完整。本地 Yaklang main 缺少协议，另有实现该协议的分支 | 这两版属于 [isWFCacheEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L50)。工作区会订阅 [web_fuzzer_workspace](../../../app/renderer/src/main/src/utils/duplex/duplex.tsx#L328)，收到帧后走 [createWorkspaceHandoff](../../../app/renderer/src/main/src/store/webFuzzerHandoff.ts#L151)。`finish` 后读取 [`web-fuzzer-workspace/snapshot`](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4139)，再由 [applyWorkspaceSnapshot](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4038) 写入 HTTPFuzzer 标签。设置里可[启动 Yak MCP](../../../app/renderer/src/main/src/pages/settings/settingsContent/yakMcp/YakMcpSettings.tsx#L529)。对照本机 Yaklang `main` `b0aecae78a`，MCP 改标签走 `web_fuzzer_tab`，没有该快照键，双工处理也不接收 `web_fuzzer_workspace/subscribe`。对应生产端在未并入 main 的 `origin/codex/wf-workspace-sync`。本机 `yak.exe` 报 `Version: dev`、`GitHash: -`，不能据此认定已带上该分支。 | 已确认有条件可达 |
| yakitSE、irify、irifyEE、memfit | 本路径不注册 | 这条交接路径打不开 | [isWFCacheEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L50) 为假时，工作区 effect 直接返回。Memfit 另有常规入口。简易版和两版 IRify 按 SCOPE-03 排除独立页。 | 本路径不计入这四版 |

**前端链路**　缓存版进入工作区后会绑定项目并监听交接帧。`prepare` 时先落草稿，`finish` 后读快照并应用。没有 HTTPFuzzer 一级标签时，[应用有效快照会补上该页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4102)。[切到前台](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4106)还需要焦点信息，安全专家模式要求序列焦点。界面没有单独的交接恢复按钮。

**引擎对照**　本地 Yaklang `main`（`b0aecae78a`）只找到 H25 的标签推送。另一个分支 `origin/codex/wf-workspace-sync`（`ba4afc1401`）在 `common/mcp/web_fuzzer_handoff.go` 发起并结束交接，`common/yakgrpc/grpc_duplex_conn.go` 处理订阅与确认，`grpc_store.go` 提供项目快照。检查本机 `YAKIT_HOME/yak-engine/yak.exe` 找到对应的订阅、确认、快照键以及 `PrepareWebFuzzerWorkspace`、`WorkspaceHandoff.finish`、`AcknowledgeWorkspace`、`ReadWebFuzzerSnapshot` 函数标识。未确定该文件的构建提交，也未确认两版实际连接的是哪份引擎。

**验证范围**　交接、双工通信、工作区、交接遮罩和版本判断共 5 个 Vitest 文件，204 个测试通过。其中包含[快照替换](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/__test__/MainOperatorContent.test.tsx#L2612)与[跨项目保护](../../../app/renderer/src/main/src/store/__test__/webFuzzerHandoff.test.ts#L232)。未启动客户端或做真实引擎联调。

**已同步**　H04 已勾选，路径 24/24 已判定，页面归属不变。交接协议和前台切换条件见[知识条目](../../knowledge-base/edition-split/entry-points.md#httpfuzzer-工作区交接恢复)。

### H05～H10 复核记录

按 `3000410f7` 核对旧网站树和旧端口表跳转。本项只判断这 6 条打开方式。**本人已确认六版均排除。** 页面矩阵不变。`Mod_ScanPort`、`Mod_Brute`、`PoC`、`DB_Ports` 仍按 D 组和其他已核实入口判定。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、yakitSE、irify、irifyEE、memfit | 旧插件结果的 `website-trees` 查看器右键，或旧 `portscan/PortTable` 的记录操作 | 不能 | [WebsiteTreeViewer](../../../app/renderer/src/main/src/pages/yakitStore/viewers/WebsiteTree.tsx#L32) 只由 [PluginResultUI](../../../app/renderer/src/main/src/pages/yakitStore/viewers/base.tsx#L618) 挂载。当前插件执行、SimpleDetect、HTTP History 使用 [WebTree](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L343)。新流量处理遇到 `website-trees` 只[保存网站数据](../../../app/renderer/src/main/src/hook/useHoldGRPCStream/useHoldGRPCStream.ts#L226)。`PluginResultUI` 现存宿主是 Nuclei 导入弹窗、BAS 实验室、调试页空间引擎，以及未被引用的 `HackerPlugin`。导入脚本只写日志并更新库。BAS 只发日志和状态卡。空间引擎脚本只发状态卡和输出表。旧 [OpenPortTableViewer](../../../app/renderer/src/main/src/pages/portscan/PortTable.tsx#L32) 当前没有导入方。端口资产页使用 [assetViewer/PortTable](../../../app/renderer/src/main/src/pages/assetViewer/PortAssetPage.tsx#L235)。 | 排除 |

**旧网站树**　右键菜单仍写着发送到端口扫描、爆破和漏洞检测，接收端 `openPage` 也还在。当前界面没有挂载这个查看器，所以 H05、H06、H07 不能作为打开方式。

**旧端口表**　「查看完整数据」走 `open-route-page`，记录操作走 `openPage`。接收端仍在，但当前端口资产页挂的是新端口表。H08、H09、H10 不能作为打开方式。

**验证与后续**　已核对旧查看器挂载、当前结果页、导入脚本、BAS、空间引擎、旧端口表引用和新端口表。未启动客户端。若这些旧组件重新挂载，回查本项。

**范围调整前**　6 条路径已标排除。H05～H10 已勾选。

### H11 复核记录

> [SCOPE-18](product-questions.md#scope-18-复核) 已确认六版均下线 V1。收到 V1 分享按 [SCOPE-19](product-questions.md#scope-19-复核) 提示并停止，不提取流量、不跳转。下方为历史源码证据。

按 `3000410f7` 核对顶栏资源导入打开 [YakitRoute.HTTPHacker](../../../app/renderer/src/main/src/routes/newRoute.tsx#L933)。本项只判断这条资源导入路径。**本人已确认保持待核实。** yakit、yakitEE 的页面本身已可达，依据是首页旧版按钮。Memfit 的页面归属已按产品排除；原顶栏导入兼容风险保留。H12 的 Web Fuzzer 导入另计。G01 矩阵未改。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、memfit | 顶栏资源导入 → 导入分享数据 → 有效分享 ID，必要时提供密码 | 导入入口和接收分支都在。当前生成点不会产出本页所需格式。真实服务端是否仍返回该 `module` 待核实 | 这三版能看到[导入分享数据](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L138)。按钮条件是 [isYakit 或 Memfit](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L155)。点击后打开 [ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L37)，向 [`module/extract`](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L100) 提取。`res.module` 为协议值 [`httpHacker`](../../../app/renderer/src/main/src/enums/yakitRoute.ts#L6) 时走 [HTTPFlowsExtract](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L147)，再 `send-to-tab` 打开本页。当前生成分享的只有 `fuzzer` 和 `DB_HTTPHistory`。提交 `89db50198` 曾生成该格式，当时有效期最长 1 天。导入成功后还会发[历史页定位事件](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L157)，渲染端找不到接收方。 | 保持待核实 |
| yakitSE、irify、irifyEE | 顶栏资源导入不显示 | 这条路径打不开 | 简易版 [HeardMenu 不挂 ExtraMenu](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)。IRify 两版虽可能挂 ExtraMenu，但导入按钮条件不满足。这三版仍可通过 H12 走到同一接收分支。 | 本路径不计入这三版 |

**接收与生成**　导入对话框不按版本拦截。提取成功后，只有服务端返回 `httpHacker` 才会打开旧版页。测试不要用枚举名 `HTTPHacker` 当协议值。

**验证与后续**　已核对三版顶栏入口、提取、分发、工作区接收和当前生成点。未启动客户端，未访问分享服务。用离线、模拟响应的前端回归测试确认兼容分支，再由产品决定旧格式是否继续支持。真实服务端可达性仍标待核实。验收时同时检查导入后的数据展示。

**范围调整前**　路径仍标待核实，并写入生成点与服务端缺口。H11 未勾选。

### H12 复核记录

> [SCOPE-18](product-questions.md#scope-18-复核) 已确认六版均下线 V1。收到 V1 分享按 [SCOPE-19](product-questions.md#scope-19-复核) 提示并停止，不提取流量、不跳转。下方为历史源码证据。

按 `3000410f7` 核对 Web Fuzzer 或序列导入打开 [YakitRoute.HTTPHacker](../../../app/renderer/src/main/src/routes/newRoute.tsx#L933)。本项只判断这条导入路径。**本人已确认保持待核实。** 六版 `HTTPFuzzer` 页面本身已可达。yakit、yakitEE 的 `HTTPHacker` 仍可由首页旧版按钮打开。yakitSE、irify、irifyEE、memfit 的页面格已按产品排除；原导入兼容风险保留。H11 的顶栏资源导入另计。G01 矩阵未改。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、yakitSE、irify、irifyEE、memfit | 已打开 Web Fuzzer 或序列 → 导入 → 导入数据包 ID → 有效分享 ID，必要时提供密码 | 导入入口和接收分支都在。当前生成点不会产出本页所需格式。真实服务端是否仍返回该 `module` 待核实 | 六版都能打开 [`HTTPFuzzer`](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。页面在 [getFuzzerRequestParams](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L1697) 存在时挂载 [ShareImportExportData](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3897)，没有版本开关。导入按钮默认显示，点开后可选[导入数据包 ID](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImportExportData/index.tsx#L182)，再进入与 H11 相同的 [ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L37)。序列在非并发模式下也挂同一导入组件。提取后若 `module` 为协议值 [`httpHacker`](../../../app/renderer/src/main/src/enums/yakitRoute.ts#L6)，走 [HTTPFlowsExtract](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L147) 并 `send-to-tab` 打开本页。当前生成分享的只有 `fuzzer` 和 `DB_HTTPHistory`。提交 `89db50198` 曾生成该格式，当时有效期最长 1 天。导入成功后还会发[历史页定位事件](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L157)，渲染端找不到接收方。 | 保持待核实 |

**本项范围**　H12 只判定 Web Fuzzer / 序列导入。YAML 导入只改当前 Web Fuzzer 请求，不打开旧版页。序列并发模式会隐藏导入按钮，普通序列模式和 Web Fuzzer 配置页仍可导入。

**接收与生成**　导入对话框不按版本拦截。提取成功后，只有服务端返回 `httpHacker` 才会打开旧版页。测试不要用枚举名 `HTTPHacker` 当协议值。

**验证与后续**　已核对六版 Web Fuzzer 可达、导入按钮、数据包 ID 入口、提取、分发、工作区接收和当前生成点。未启动客户端，未访问分享服务。用离线、模拟响应的前端回归测试确认兼容分支，再由产品决定旧格式是否继续支持。真实服务端可达性仍标待核实。验收时同时检查导入后的数据展示。

**范围调整前**　路径仍标待核实，并写入生成点与服务端缺口。H12 未勾选。

### H13 复核记录

> [SCOPE-08](#scope-08-首屏与分享导入) 确认仅 yakit、yakitEE 支持 V2 分享。其他四版按 [SCOPE-19](product-questions.md#scope-19-复核) 提示并停止，不提取流量、不跳转。下方为历史源码证据。

按 `3000410f7` 核对顶栏资源导入打开 [YakitRoute.MITMHacker](../../../app/renderer/src/main/src/routes/newRoute.tsx#L939)。本项只判断这条资源导入路径。**本人已确认保持待核实。** yakit、yakitEE 的页面本身已可达，依据是菜单。Memfit 的页面归属已按产品排除；原顶栏导入兼容风险保留。H14 的 Web Fuzzer 导入另计。G02 矩阵未改。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、memfit | 顶栏资源导入 → 导入分享数据 → 有效分享 ID，必要时提供密码 | 导入入口和接收分支都在。当前生成点不会产出本页所需格式。真实服务端是否仍返回该 `module` 待核实 | 这三版能看到[导入分享数据](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L138)。按钮条件是 [isYakit 或 Memfit](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L155)。点击后打开 [ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L37)，向 [`module/extract`](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L100) 提取。`res.module` 为协议值 [`mitm-hijack`](../../../app/renderer/src/main/src/enums/yakitRoute.ts#L8) 时走 [HTTPFlowsExtract](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L147)，再 `send-to-tab` 打开本页。[openMenuPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2143) 用全局页面信息取标签名，不按当前菜单过滤。当前生成分享的只有 `fuzzer` 和 `DB_HTTPHistory`。提交 `0d2165cb3` 只新增了 V2 接收分支，当前分支历史未找到对应生成点。导入成功后还会发[历史页定位事件](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L157)，渲染端找不到接收方。 | 保持待核实 |
| yakitSE、irify、irifyEE | 顶栏资源导入不显示 | 这条路径打不开 | 简易版 [HeardMenu 不挂 ExtraMenu](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)。IRify 两版虽可能挂 ExtraMenu，但导入按钮条件不满足。这三版仍可通过 H14 走到同一接收分支。 | 本路径不计入这三版 |

**接收与生成**　导入对话框不按版本拦截。提取成功后，只有服务端返回 `mitm-hijack` 才会打开当前 MITM 页。测试不要用枚举名 `MITMHacker` 当协议值。

**验证与后续**　已核对三版顶栏入口、提取、分发、工作区接收和当前生成点。未启动客户端，未访问分享服务。用离线、模拟响应的前端回归测试确认兼容分支，再由产品决定旧格式是否继续支持。真实服务端可达性仍标待核实。验收时同时检查导入后的数据展示。

**范围调整前**　路径仍标待核实，并写入生成点与服务端缺口。H13 未勾选。

### H14 复核记录

> [SCOPE-08](#scope-08-首屏与分享导入) 确认仅 yakit、yakitEE 支持 V2 分享。其他四版按 [SCOPE-19](product-questions.md#scope-19-复核) 提示并停止，不提取流量、不跳转。下方为历史源码证据。

按 `3000410f7` 核对 Web Fuzzer 或序列导入打开 [YakitRoute.MITMHacker](../../../app/renderer/src/main/src/routes/newRoute.tsx#L939)。本项只判断这条导入路径。**本人已确认保持待核实。** 六版 `HTTPFuzzer` 页面本身已可达。yakit、yakitEE 的 `MITMHacker` 仍可由菜单打开。yakitSE、irify、irifyEE、memfit 的页面格已按产品排除；原导入兼容风险保留。H13 的顶栏资源导入另计。G02 矩阵未改。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、yakitSE、irify、irifyEE、memfit | 已打开 Web Fuzzer 或序列 → 导入 → 导入数据包 ID → 有效分享 ID，必要时提供密码 | 导入入口和接收分支都在。当前生成点不会产出本页所需格式。真实服务端是否仍返回该 `module` 待核实 | 六版都能打开 [`HTTPFuzzer`](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。页面在 [getFuzzerRequestParams](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L1697) 存在时挂载 [ShareImportExportData](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3897)，没有版本开关。导入按钮默认显示，点开后可选[导入数据包 ID](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImportExportData/index.tsx#L182)，再进入与 H13 相同的 [ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L37)。序列在非并发模式下也挂同一导入组件。提取后若 `module` 为协议值 [`mitm-hijack`](../../../app/renderer/src/main/src/enums/yakitRoute.ts#L8)，走 [HTTPFlowsExtract](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L147) 并 `send-to-tab` 打开本页。[openMenuPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2143) 用全局页面信息取标签名，不按当前菜单过滤。当前生成分享的只有 `fuzzer` 和 `DB_HTTPHistory`。提交 `0d2165cb3` 只新增了 V2 接收分支，当前分支历史未找到对应生成点。导入成功后还会发[历史页定位事件](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L157)，渲染端找不到接收方。 | 保持待核实 |

**本项范围**　H14 只判定 Web Fuzzer / 序列导入。YAML 导入只改当前 Web Fuzzer 请求，不打开当前 MITM 页。序列并发模式会隐藏导入按钮，普通序列模式和 Web Fuzzer 配置页仍可导入。

**接收与生成**　导入对话框不按版本拦截。提取成功后，只有服务端返回 `mitm-hijack` 才会打开当前 MITM 页。测试不要用枚举名 `MITMHacker` 当协议值。

**验证与后续**　已核对六版 Web Fuzzer 可达、导入按钮、数据包 ID 入口、提取、分发、工作区接收和当前生成点。未启动客户端，未访问分享服务。用离线、模拟响应的前端回归测试确认兼容分支，再由产品决定旧格式是否继续支持。真实服务端可达性仍标待核实。验收时同时检查导入后的数据展示。

**范围调整前**　路径仍标待核实，并写入生成点与服务端缺口。H14 未勾选。

### H11～H14 二次复核

> 四条路径均已判定。按 [SCOPE-18](product-questions.md#scope-18-复核) 和 [SCOPE-19](product-questions.md#scope-19-复核)，六版拒绝 V1 分享，V2 分享仅 yakit、yakitEE 支持。不支持时提示并停止，不提取流量、不跳转。下文“待核实”是当时的记录，真实分享服务仍待联调。

基线 `3000410f7`。**本人已确认保留 H11～H14 的现有判定。** 四条路径继续保持待核实，均未勾选。页面矩阵不变。G01、G02 的原静态兼容风险保留；产品确认后矩阵已收敛。未启动客户端，未访问真实分享服务。

| 编号 | 前端入口存在的版本 | 结果 |
| --- | --- | --- |
| H11 顶栏导入 → 旧 MITM | yakit、yakitEE、memfit | 条件可达。服务端仍待核实 |
| H12 Web Fuzzer 导入 → 旧 MITM | 六版 | 条件可达。服务端仍待核实 |
| H13 顶栏导入 → 当前 MITM | yakit、yakitEE、memfit | 条件可达。服务端仍待核实 |
| H14 Web Fuzzer 导入 → 当前 MITM | 六版 | 条件可达。服务端仍待核实 |

| 项目 | 结论 | 依据 | 对现有判定的影响 |
| --- | --- | --- | --- |
| 前端兼容 | 两种历史格式的前端接收与路由分发已离线验证通过。 | 本人提取当前 [ShareImport 分发](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L105)和[工作区接收](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1666)做离线模拟。`httpHacker` 打开旧版页，`mitm-hijack` 打开当前 MITM 页。 | 新增「前端兼容逻辑已验证」。四项仍保持待核实。 |
| 服务端 | 真实服务端是否还提供对应格式仍待核实。 | 当前生成点仍只有 `fuzzer` 和 `DB_HTTPHistory`。离线模拟不能代替真实服务端。 | 不建议现在删除兼容分支。 |
| P1 未知格式 | 未知分享格式会卡在 loading。 | [onShareExtract](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L94) 的 [default 分支](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L114)直接退出，没有提示，也不清除 [loading](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L193)。本人隔离测试已复现。对照：提取失败能提示并解除 loading。 | 共用导入组件问题，覆盖 H11～H14，也影响 `fuzzer` 和 `DB_HTTPHistory` 导入。 |
| P1 跳转失败 | 导入成功后，打开页面的异步失败没有被捕获。 | [handleHttpHistoryShare](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L145) 在 [HTTPFlowsExtract](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L147) 成功后立刻 [onClose](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L162)，不等 [send-to-tab](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L151) 完成。内层跳转和[历史定位](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L157)都没有 catch。本人模拟确认：数据提取成功，目标页没有打开，弹窗关闭且没有错误提示。 | 与上次 H03 的异常挂起类似，适合单独作为前端修复任务。修一次即可覆盖 H11～H14，不依赖后端。 |

**验证与限制**　本人完成离线模拟。对照结果：正常兼容分支通过，数据提取失败能正常提示并解除 loading；未知格式、跳转失败、定位失败三种异常均复现问题。静态核对与上述源码一致。未启动客户端，未访问真实分享服务。分析阶段不改业务代码。

**范围调整前**　四条路径仍标待核实，并写入前端兼容已验证、服务端缺口和两个前端缺陷。H11～H14 未勾选。建议另开前端修复任务，本次未建卡。

### H15 复核记录

**当前 SCOPE-03 范围：** Web Fuzzer 仅 yakit、yakitEE、memfit 保留，此路径只计入这三版；其它版本的原源码记录仅作为后续版本限制回归证据。

按 `3000410f7` 核对报文编辑器右键打开 [YakitRoute.HTTPFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。本项只判断这条编辑器右键路径。**本人已确认六版已核实。** 条件是宿主编辑器未关菜单，且有非空 HTTP 报文。六版 `HTTPFuzzer` 页面本身已可达，本项不改页面矩阵。流量表右键、H16 的 Websocket Fuzzer、H19 的请求参数另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、memfit | HTTP History 选中一条 HTTP 记录 → 请求/响应编辑器右键 → 发送到 Web Fuzzer | 能打开。需当前项目有非空 HTTP 记录 | 三版都能从菜单打开 HTTP History。[HTTPFlowDetailMini](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L716) 挂[请求/响应编辑器](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2013)，未关菜单。未开 [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128) 且不是 [WebSocket](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L514) 时，会出现[发送到 Web Fuzzer](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L565)。空报文只[提示](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L614)。随后走 [newWebFuzzerTab](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L892)、[send-to-tab](../../../app/main/handlers/communication.js#L14) 和 [addFuzzer](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1651)。 | 已核实 |
| yakitSE、irify、irifyEE | 插件执行结果里的 HTTP 流量详情，或漏洞与风险打开带报文的风险详情 → 编辑器右键 | 能打开。需插件跑出 HTTP 流量，或有带报文的风险 | 三版都能打开 [AddYakitScript](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L136) 和 [DB_Risk](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2503)。插件结果复用 [HTTPFlowRealTimeTableAndEditor](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426)。风险详情编辑器未关菜单，响应侧会改用[对应请求](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2491)。 | 已核实 |

**菜单开关**　`onlyBasicMenu` 会整表关掉这项，包括新窗口报文、历史分析页、序列预览、详情里的 JSON/域名页。`noPacketModifier` 只关掉自定义插件菜单，不关掉这项。MITM 劫持编辑器设了 `noPacketModifier`，这项仍在；yakit、yakitEE 可从 MITM 页走到。其余四版 MITM 页仍待核实，不作为这四版的依据。

> 上段为原始复核记录。[SCOPE-18](product-questions.md#scope-18-复核) 已明确六版下线 MITM V1，V2 仅 yakit、yakitEE 保留。

**其他宿主**　Web Fuzzer 请求/响应编辑器、AI 对话里的 `http-request` 块，菜单都开着。这些是已打开页面后的再次发送，不作为首次进入依据。流量表标题栏的发送按钮是另一条入口，本项只判右键。

**验证与后续**　已核对菜单开关、空报文、WebSocket 分流、HTTP History、插件结果、风险详情和 `send-to-tab` 接收。未启动客户端。回归时分别在历史详情、插件 HTTP 结果和风险详情右键发送，并确认 `onlyBasicMenu` 宿主没有这项。

**范围调整前**　路径已标已核实。H15 已勾选。

### H16 复核记录

> 2026-12-24 [范围更新](../tasks/DEV-01.md#q03q05-增量复核)。H16 拆版目标仅保留 Yakit 社区版、企业版和 Memfit。下文保留原始源码复核记录。

按 `3000410f7` 核对报文编辑器右键打开 [YakitRoute.WebsocketFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L953)。本项只判断这条编辑器右键路径。**本人已确认六版已核实。** 条件是有非空 WebSocket 握手包。六版 `WebsocketFuzzer` 页面本身已可达，本项不改页面矩阵。流量表右键和快捷键另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、memfit | HTTP History 选中 WebSocket 记录 → 详情编辑器右键 → 发送到 WS Fuzzer | 能打开。需有非空握手包 | 三版都能从菜单打开 HTTP History。WebSocket 记录改挂 [WebSocketEditor](../../../app/renderer/src/main/src/pages/websocket/HTTPFlowForWebsocketViewer.tsx#L120)，右键走 [sendWebSocketMenuItem](../../../app/renderer/src/main/src/pages/websocket/HTTPFlowForWebsocketViewer.tsx#L173)。空握手包只[提示](../../../app/renderer/src/main/src/pages/websocket/HTTPFlowForWebsocketViewer.tsx#L196)。随后走 [newWebsocketFuzzerTab](../../../app/renderer/src/main/src/pages/websocket/WebsocketFuzzer.tsx#L623)、[send-to-tab](../../../app/main/handlers/communication.js#L14) 和 [addWebsocketFuzzer](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1941)。 | 已核实 |
| yakitSE、irify、irifyEE | 插件执行结果里的 WebSocket 流量详情 → 编辑器右键 | 能打开。需插件跑出 WebSocket 记录 | 三版都能打开插件 HTTP 结果。[PluginExecuteHttpFlow](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L136) 复用同一套详情编辑器。 | 已核实 |

**MITM 附加宿主**　[HTTPPacketYakitEditor](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L514) 的 WebSocket 菜单只在 MITM 劫持编辑器传入 `isWebSocket` 时出现。SCOPE-18 后，仅保留 yakit、yakitEE 的 V2 宿主，排除旧版。等待劫持或仍在 hijacking 时不出现这项。

**范围**　H16 只判编辑器右键。流量表右键、快捷键、历史分析页发送已经另记为 `WebsocketFuzzer` 的已核实路径。详情标题栏的 FUZZ 按钮也不是本项。

**验证与后续**　已核对 WebSocket 详情编辑器、插件结果、MITM 开关、空握手包和 `send-to-tab` 接收。未启动客户端。回归时分别在历史详情、插件结果和可达的 MITM 劫持编辑器右键发送。

**范围调整前**　路径已标已核实。H16 已勾选。

### H17 复核记录

> [SCOPE-04](../README.md#公共决策记录) 后，HTTP History 独立页仅 yakit、yakitEE、memfit 保留。六版仍可从插件结果和风险详情发送到对比器。下文为原始源码记录。

按 `3000410f7` 核对报文编辑器右键打开 [YakitRoute.DataCompare](../../../app/renderer/src/main/src/routes/newRoute.tsx#L957)。本项只判断这条编辑器右键路径。**本人已确认六版已核实。** 条件是有非空请求或响应。六版 `DataCompare` 页面本身已可达，本项不改页面矩阵。流量表右键另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、yakitSE、irify、irifyEE、memfit | HTTP History 或插件结果选中记录 → 详情编辑器右键 → 发送到对比器左侧或右侧 | 能打开。需对应请求或响应非空 | 六版都能打开 HTTP History 或插件 HTTP 结果。详情编辑器设了 [noSendToComparer](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2093)，同时挂 [自定义对比菜单](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L262)。请求侧用 `flow.Request`，响应侧用 `flow.Response`。随后走 [setCompareLeft](../../../app/renderer/src/main/src/store/httpFlow.tsx#L41)、[forward-main-container-add-compare](../../../app/main/handlers/dataCompare.js#L78) 和 [main-container-add-compare](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3790)。 | 已核实 |
| 同上 | 漏洞与风险打开带报文的风险详情 → 编辑器右键 | 能打开。需编辑器内容非空 | 六版都能打开漏洞与风险。[YakitRiskTable 编辑器](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2503) 未关菜单，走内置 [sendToComparer](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L650)。空内容只[提示](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L670)。 | 已核实 |

**菜单开关**　`onlyBasicMenu` 会整表关掉这项。`noSendToComparer` 只关掉内置项，历史详情用自定义菜单补回。WebSocket 详情编辑器没有这项。`noPacketModifier` 不关掉这项。左侧发送时 `openFlag` 为假，右侧为真。

**其他宿主**　Web Fuzzer 请求/响应编辑器、MITM 劫持编辑器、AI 对话里的 `http-request` 块，内置菜单都开着。这些是已打开页面后的再次发送。误报详情也可走内置菜单，但简易版打不开误报页。流量表右键另计。标题栏的对比按钮打开的是页内对比弹窗，不是本页。

**验证与后续**　已核对历史详情自定义菜单、插件结果、风险详情内置菜单、空内容和对比页接收。未启动客户端。回归时分别在历史详情、插件结果和风险详情右键发送到左右侧。

**范围调整前**　路径已标已核实。H17 已勾选。

### H18 复核记录

按 `3000410f7` 核对报文编辑器右键打开 [YakitRoute.Modify_Notepad](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1080)。本项只判断这条复制到笔记并新建的路径。**本人已确认六版已核实。** 条件是有非空报文；yakitEE 还需已登录。六版 `Modify_Notepad` 页面本身已可达，本项不改页面矩阵。AI 对话 Markdown 保存按钮另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、memfit、irify | HTTP History 或插件结果选中记录 → 详情编辑器右键 → 复制到记事本 | 能打开。需编辑器内容非空 | 这些版本顶栏有记事本入口。未开 [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128) 时，复制子菜单有 [copy-to-notepad](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L172)。空报文只[提示](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L247)。随后走 [goAddNotepad](../../../app/renderer/src/main/src/pages/notepadManage/hook/useGoEditNotepad.ts#L99)、[openPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L947) 和 [addModifyNotepad](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1430)。 | 已核实 |
| yakitEE | 同上，菜单文案为云文档 | 能打开。需已登录，且报文非空 | 未登录时该项[禁用并提示请登录](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L174)。判断只针对 [EnpriTrace](../../../app/renderer/src/main/src/utils/envfile.tsx#L13)。 | 已核实 |
| irifyEE | 同上，菜单文案为云文档 | 能打开。需报文非空 | 登录禁用判断不含 IRify 企业版。顶栏云文档入口已可达。 | 已核实 |
| yakitSE | 插件结果或风险详情编辑器右键 → 复制到记事本 | 能打开。需报文非空 | 简易版顶栏[不显示记事本图标](../../../app/renderer/src/main/src/pages/layout/NotepadMenu/NotepadMenu.tsx#L39)，编辑器菜单仍有这项。页面本身可由文档通知打开。 | 已核实 |

**菜单开关**　`onlyBasicMenu` 会整表关掉这项。`noPacketModifier` 不关掉这项。WebSocket 详情走 `WebSocketEditor`，没有这项。企业版和 IRify 企业版菜单文案为云文档。

**其他宿主**　Web Fuzzer 请求/响应编辑器、风险详情、MITM 劫持编辑器、AI 对话里的 `http-request` 块，菜单都开着。这些可作为已打开页面后的再次复制。

**验证与后续**　已核对复制菜单、空报文、yakitEE 登录禁用、简易版顶栏隐藏和新建打开。未启动客户端。回归时分别在历史详情、插件结果和风险详情右键复制到笔记。yakitEE 未登录时应看到禁用项。

**范围调整前**　路径已标已核实。H18 已勾选。

### H19 复核记录

**当前 SCOPE-03 范围：** Web Fuzzer 仅 yakit、yakitEE、memfit 保留，此路径只计入这三版；其它版本的原源码记录仅作为后续版本限制回归证据。

按 `3000410f7` 核对请求参数页打开 [YakitRoute.HTTPFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。本项只判断这条展开详情后的参数发送路径。**本人已确认六版已核实。** 条件是展开详情后有 GET/POST/Cookie 参数。迷你流量表发送按钮已确认排除。六版 `HTTPFuzzer` 页面本身已可达，本项不改页面矩阵。报文编辑器右键、流量表右键、标题栏 FUZZ 按钮、H16、H25 另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、memfit | HTTP History 或插件 HTTP 结果 → 展开详情 → 参数页 → Fuzz 测试参数 | 能打开。需记录带 GET/POST/Cookie 参数 | 三版都能从菜单打开 HTTP History。表格行[展开](../../../app/renderer/src/main/src/components/HTTPFlowTable/HTTPFlowTable.columns.tsx#L640)走 [onExpandHTTPFlow](../../../app/renderer/src/main/src/components/HTTPFlowTable/components/onExpandHTTPFlow.tsx#L20)。详情 [GetHTTPFlowById](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L230) 后，有参数才挂 [FuzzableParamList](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L423)。确认后把 [AutoTemplate](../../../app/renderer/src/main/src/components/FuzzableParamList.tsx#L97) 经 [send-to-tab](../../../app/main/handlers/communication.js#L14) 交给 [addFuzzer](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1731)。`openFlag` [缺省为 true](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1737)。 | 已核实 |
| yakitSE、irify、irifyEE | 插件执行结果里的 HTTP 流量 → 展开详情 → 参数页 | 能打开。需插件跑出带参数的 HTTP 流量 | 三版都能打开插件代码页。HTTP 结果复用 [HTTPFlowRealTimeTableAndEditor](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426)。这三版 HTTP History 依赖分享导入，不作为首次进入依据。 | 已核实 |

**迷你流量表**　[HTTPFlowMiniTable](../../../app/renderer/src/main/src/components/HTTPFlowMiniTable.tsx#L192) 的发送按钮只在传入 `onSendToWebFuzzer` 时出现。当前唯一挂载方是旧 [WebsiteTreeViewer](../../../app/renderer/src/main/src/pages/yakitStore/viewers/WebsiteTree.tsx#L524)，而且没有传入该回调。H05～H10 已确认旧网站树当前界面未挂载。这条发送按钮当前界面走不到，已标排除。

**附加宿主**　清单原先还列了编辑器标题栏 [FUZZ](../../../app/renderer/src/main/src/utils/editors.tsx#L1235)。HTTP History、插件结果、流量分析详情在 `sendToWebFuzzer` 打开时会显示。这是标题栏发送，不是参数页。列表流式数据会把参数数组[置空](../../../app/renderer/src/main/src/components/HTTPFlowTable/HTTPFlowTable.stream.ts#L69)，展开后才取完整记录。

**验证与后续**　已核对展开详情、参数页显示条件、AutoTemplate 发送、迷你表挂载和旧网站树。未启动客户端。回归时分别在历史和插件 HTTP 结果展开带参数的记录，点 Fuzz 测试参数。无参数记录不应出现参数页。旧网站树迷你表不应出现发送按钮。

**范围调整前**　请求参数路径已标已核实，迷你流量表路径已标排除。H19 已勾选。

### H20 复核记录

按 `3000410f7` 核对编辑器右键旧 codec 插件打开 [YakitRoute.Plugin_OP](../../../app/renderer/src/main/src/routes/newRoute.tsx#L963)。本项只判断这条编辑器插件扩展路径。**本人已确认六版已核实。** 条件是宿主编辑器未关插件扩展，且本地旧 codec 插件能解析为有效 ID。六版 `Plugin_OP` 页面本身已可达，本项不改页面矩阵。流量表右键、H21 的 context-menu 新链路、H22 的插件管理另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、memfit | HTTP History 选中记录 → 请求/响应编辑器右键 → 插件扩展 → 旧 codec 插件 | 能打开。需本地有可用旧 codec 右键插件，且名称能解析为有效 ID | 三版都能从菜单打开 HTTP History。[详情编辑器](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2013)未关插件扩展。未开 [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128)、也未开 [noPacketModifier](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L133) 时，会出现 [插件扩展](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/contextMenus.tsx#L248)。旧 codec 走 [onOpenFuzzerModal](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/contextMenus.tsx#L274)，按名称 [查本地插件 ID](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1344)，再 [openPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L947) 和 [addPluginOp](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1381)。没有有效 ID 会[提示本地未找到](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1346)。 | 已核实 |
| yakitSE、irify、irifyEE | 插件 HTTP 结果或风险详情编辑器右键 → 插件扩展 → 旧 codec 插件 | 能打开。需插件跑出 HTTP 流量或有带报文的风险，且本地插件 ID 有效 | 三版都能打开插件代码页和漏洞与风险。插件结果复用 [HTTPFlowRealTimeTableAndEditor](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426)。风险详情编辑器未关菜单。这三版 HTTP History 依赖分享导入，不作为首次进入依据。 | 已核实 |

**菜单开关**　`onlyBasicMenu` 会整表关掉这项。`noPacketModifier` 也会关掉，当前 MITM 劫持编辑器和新窗口报文走这条。没有可用插件时，子菜单只剩获取插件或管理入口，不会打开 `Plugin_OP`。`context-menu` 类型走 [新流式执行](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L778)，不进本页。

**其他宿主**　Web Fuzzer 请求/响应编辑器、AI 对话里的 `http-request` 块，菜单都开着。这些可作为已打开页面后的再次执行。选区浮层里的 AI 插件也会发 [onOpenFuzzerModal](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/fizzMenu/editerMenuFun.tsx#L118)。有参数时要先[补齐](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1454)。AI 插件还需[有效 AI 配置](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1381)。

**验证与后续**　已核对菜单开关、旧 codec 与 context-menu 分流、本地 ID 校验、HTTP History、插件结果和风险详情。未启动客户端。回归时分别在历史详情、插件 HTTP 结果和风险详情右键执行旧 codec 插件。MITM 劫持编辑器不应出现插件扩展。

**范围调整前**　路径已标已核实。H20 已勾选。

### H21 复核记录

按 `3000410f7` 核对编辑器右键 context-menu 插件打开 [YakitRoute.ContextMenuResult](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1119)。本项只判断这条编辑器插件扩展路径。**本人已确认六版已核实。** 条件是宿主编辑器未关插件扩展，本地有可用 context-menu 插件，且结果模式为 Auto 或 Tab。六版 `ContextMenuResult` 页面本身已可达，本项不改页面矩阵。流量表右键、H20 的旧 codec、H22 的插件管理另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、memfit | HTTP History 选中记录 → 请求/响应编辑器右键 → 插件扩展 → context-menu 插件 | 能打开。需本地有可用 context-menu 插件，且结果模式为 Auto 或 Tab | 三版都能从菜单打开 HTTP History。[详情编辑器](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2013)未关插件扩展，并传入 [contextMenuPacket](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2136)。context-menu 类型走 [runEditorContextMenuAction](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L784) 和 [runContextMenuAction](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/runContextMenuAction.ts#L10)。宿主首次加载后 [重放](../../../app/renderer/src/main/src/components/layout/useContextMenuBoot.ts#L28)，再 [注册 executionID](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/ContextMenuExecutionHost.tsx#L125)。Auto 或 Tab 会 [openPage](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/ContextMenuExecutionHost.tsx#L182) 打开本页。没有 executionID 时[页面不渲染](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1121)。 | 已核实 |
| yakitSE、irify、irifyEE | 插件 HTTP 结果或风险详情编辑器右键 → 插件扩展 → context-menu 插件 | 能打开。需插件跑出 HTTP 流量或有带报文的风险，且结果模式为 Auto 或 Tab | 三版都能打开插件代码页和漏洞与风险。插件结果复用 [HTTPFlowRealTimeTableAndEditor](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426)。风险详情也传入 [contextMenuPacket](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2497)。这三版 HTTP History 依赖分享导入，不作为首次进入依据。 | 已核实 |

**菜单开关**　`onlyBasicMenu` 会整表关掉这项。`noPacketModifier` 也会关掉，当前 MITM 劫持编辑器和新窗口报文走这条。没有可用插件时，子菜单只剩获取插件或管理入口。旧 codec 走 H20，不进本页。

**结果模式**　默认结果模式是 [Tab](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/types.ts#L18)。`Dialog` 和 `Drawer` 会在页内弹窗或抽屉展示同一执行组件，不打开 `ContextMenuResult` 标签。有必填参数时要先[补齐](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/ContextMenuExecutionHost.tsx#L224)。

**其他宿主**　Web Fuzzer 请求/响应编辑器、AI 对话里的 `http-request` 块，菜单都开着。这些可作为已打开页面后的再次执行。

**验证与后续**　已核对菜单开关、context-menu 分流、参数补齐、结果模式、HTTP History、插件结果和风险详情。未启动客户端。回归时分别在历史详情、插件 HTTP 结果和风险详情右键执行 context-menu 插件。Auto 或 Tab 应打开结果标签。Dialog 或 Drawer 不应打开该标签。MITM 劫持编辑器不应出现插件扩展。

**范围调整前**　路径已标已核实。H21 已勾选。

### H22 复核记录

按 `3000410f7` 核对编辑器右键「管理右键插件」打开 [YakitRoute.Settings](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1129)。本项只判断这条编辑器插件管理路径。**本人已确认六版已核实。** 条件是宿主编辑器未关插件扩展，引擎已返回数据包右键动作，且本地引擎版本高于 `1.4.8-beta14`。六版 `Settings` 页面本身已可达，本项不改页面矩阵。流量表右键管理入口、顶栏设置、H23 的 AI 模型选择器另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、memfit | HTTP History 选中记录 → 请求/响应编辑器右键 → 插件扩展 → 管理右键插件 | 能打开。需宿主未关插件扩展，引擎已返回数据包右键动作，且本地引擎版本高于 `1.4.8-beta14` | 三版都能从菜单打开 HTTP History。[详情编辑器](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L2013)未关插件扩展。未开 [onlyBasicMenu](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L128)、也未开 [noPacketModifier](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L133) 时，会出现 [插件扩展](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/contextMenus.tsx#L248)。管理项在 [YakitEditor.tsx:574](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L574) 组装。点击后先 [检查引擎版本](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L741)，再 [openPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1056) 到设置页的 [右键插件面板](../../../app/renderer/src/main/src/pages/settings/settingsContent/SettingsContent.tsx#L33)，并定位到数据包右键分组。 | 已核实 |
| yakitSE、irify、irifyEE | 插件 HTTP 结果或风险详情编辑器右键 → 插件扩展 → 管理右键插件 | 能打开。需插件跑出 HTTP 流量或有带报文的风险，且满足同样的菜单、动作和版本条件 | 三版都能打开插件代码页和漏洞与风险。插件结果复用 [HTTPFlowRealTimeTableAndEditor](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L426)。风险详情编辑器未关菜单。这三版 HTTP History 依赖分享导入，不作为首次进入依据。 | 已核实 |

**菜单开关**　`onlyBasicMenu` 会整表关掉这项。`noPacketModifier` 也会关掉，当前 MITM 劫持编辑器和新窗口报文走这条。WebSocket 详情走 `WebSocketEditor`，默认 `menuType` 为空，没有插件扩展。

**管理项显示**　[getSceneTabActions](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/utils.ts#L59) 在引擎没有任何数据包右键动作、或查询失败时返回 `noData`。这时子菜单只剩「获取插件」，管理项不出现。动作都存在但全部禁用时，子菜单只剩管理项。本项不要求本地已有可执行插件。

**版本检查**　[checkContextMenuVersion](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/utils.ts#L24) 只在本地模式、版本不含 `dev`、且版本不高于 `1.4.8-beta14` 时拦截并提示。远程模式或版本查询失败时放行。

**其他宿主**　Web Fuzzer 请求/响应编辑器、AI 对话里的 `http-request` 块，菜单都开着。这些可作为已打开页面后的再次进入。旧 `ManageRightClickPlugins` 路由仍保留打开分支，当前入口走设置页。

**验证与后续**　已核对菜单开关、管理项显示条件、引擎版本检查、HTTP History、插件结果和风险详情。未启动客户端。回归时分别在历史详情、插件 HTTP 结果和风险详情右键打开管理入口。引擎无数据包右键动作时，子菜单应只剩获取插件。MITM 劫持编辑器不应出现插件扩展。

**范围调整前**　路径已按宿主拆成三条并标已核实。H22 已勾选。

### H23 复核记录

> [H23 当前范围](../../knowledge-base/edition-split/entry-points.md#ai-模型选择器打开设置)　按 [SCOPE-15](product-questions.md#scope-15-复核)，独立 AI 会话只保留两版 IRify 和 Memfit。Web Fuzzer AI 面板仅计 yakit、yakitEE、memfit。下文“五版”和“六版”均为历史记录。

**SCOPE-03 调整时的记录**　 Web Fuzzer AI 面板仅计 yakit、yakitEE、memfit。AI Agent 保留五版入口。简易版不计两条选择器路径，独立设置页仍可达。下方保留调整前的源码记录。

按 `3000410f7` 核对 AI 模型选择器打开 [YakitRoute.Settings](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1129)。本项判断这条选择器路径。**本人已确认：五版从 AI Agent 已核实；简易版 AI Agent 不可达；六版均可从 Web Fuzzer AI 面板打开。** 条件是已有模型配置。六版 `Settings` 页面本身已可达，本项不改页面矩阵。顶栏设置和 H22 另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、irify、memfit | 打开 AI Agent → 输入区模型选择器 → 管理模型 | 能打开。需已有模型配置 | 三版都能打开 AI Agent。Memfit 默认标签就是会话页。输入区默认底栏含 [AIModelSelect](../../../app/renderer/src/main/src/pages/ai-agent/template/type.ts#L74)。这三版走 [社区选择器](../../../app/renderer/src/main/src/pages/ai-agent/aiModelList/aiModelSelect/AIModelSelect.tsx#L84)。有模型时才渲染选择器，管理按钮走 [openModelTab](../../../app/renderer/src/main/src/pages/ai-agent/aiModelList/aiModelSelect/AIModelSelect.tsx#L344)，再 [openPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1056) 到设置页的 [AI 模型面板](../../../app/renderer/src/main/src/pages/settings/settingsContent/SettingsContent.tsx#L31)。 | 已核实 |
| yakitEE、irifyEE | 同上 | 能打开。需已有模型配置 | 两版都能从代码审计等入口打开 AI Agent。选择器走 [企业分支](../../../app/renderer/src/main/src/pages/ai-agent/aiModelList/aiModelSelect/enterpriseAIModelSelect/EnterpriseAIModelSelect.tsx#L552)。管理按钮同样打开设置页 `ai-model`。 | 已核实 |
| yakitSE | AI Agent 会话 | 不能从 AI Agent 打开 | [C09](review-c.md#c09-复核记录) 已确认简易版打不开 AI Agent。 | AI Agent 路径不可达 |
| yakit、yakitEE、yakitSE、irify、irifyEE、memfit | 打开 Web Fuzzer → 切到 AI 面板 → 模型选择器 → 管理模型 | 能打开。需已有模型配置 | 六版都能打开 Web Fuzzer。AI 面板复用同一套 [AIChatTextarea](../../../app/renderer/src/main/src/pages/ai-re-act/aiReActChat/aiReactChatTextarea/AIReactChatTextarea.tsx#L17)，默认底栏含模型选择器，没有版本开关。简易版走企业选择器。本条作为简易版首次进入依据。 | 已核实 |

**选择器分支**　[isEnterpriseOrSimpleEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L170) 只看发行版。`yakitEE`、`yakitSE`、`irifyEE` 用企业选择器，其余四版用社区选择器。

**显示条件**　社区和企业选择器都要求 [已有模型](../../../app/renderer/src/main/src/pages/ai-agent/aiModelList/aiModelSelect/AIModelSelect.tsx#L360)。无模型时会走配置提示弹窗，那是另一条入口，不打开本页。

**其他宿主**　HTTP History 左侧 AI 页、流量分析 AI 页、代码审计规则生成对话、IRify AI 代码审计侧栏、Yak Runner AI 侧栏，以及 AI Agent 里的 Forge/Tool 表单，都挂了同一选择器。这些可作为已打开页面后的再次进入。简易版打不开 Yak Runner、代码审计和 AI 代码审计；HTTP History 依赖分享导入。

**验证与后续**　已核对选择器分支、显示条件、AI Agent、Web Fuzzer AI 面板和设置页接收。未启动客户端。回归时分别在五版 AI Agent 和六版 Web Fuzzer AI 面板打开管理模型。无模型时不应出现选择器。简易版不应从 AI Agent 进入。

**范围调整前**　AI Agent 路径已标五版已核实，Web Fuzzer 路径已标六版已核实。H23 已勾选。

### H15～H23 二次复核

基线 `3000410f7`。H15～H23 均已结项。下表保留当时的交互问题与版本数。未启动客户端。分析阶段不改业务代码。下列前端问题单独列入修复清单，不据此取消勾选。

> **当前范围**　按 SCOPE-03 和 [SCOPE-11](product-questions.md#q03q05-复核)，H15、H16、H19 及 H23 的发包工具路径仅计 yakit、yakitEE、memfit。H23 的独立 AI 会话路径按 [SCOPE-15](product-questions.md#scope-15-复核) 仅计 irify、irifyEE、memfit。

| 编号 | 二次复核时的结论（历史记录） |
| --- | --- |
| H15 报文 → Web Fuzzer | 六版可达。仅发送失败仍提示成功 |
| H16 报文 → WS Fuzzer | 六版条件可达。异步失败没有提示 |
| H17 报文 → 对比器 | 六版可达。左侧发送不一定切到前台 |
| H18 报文 → 笔记 | 六版条件可达。代码块首行会被当成语言标记 |
| H19 参数 → Web Fuzzer | 六版可达。发送失败仍关闭详情。迷你表路径维持排除 |
| H20 旧 codec → 插件执行 | 六版条件可达 |
| H21 右键插件 → 结果页 | 六版条件可达。同插件多个动作可能选错 |
| H22 插件管理 → 设置 | 六版条件可达。版本比较不准确 |
| H23 模型选择器 → 设置 | AI Agent 五版，Web Fuzzer 六版。无模型提示可能被吞 |

| 项目 | 结论 | 依据 | 对现有判定的影响 |
| --- | --- | --- | --- |
| H15 仅发送 | 发送失败仍提示成功，并执行回调。 | [send-only](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L629) 在 [finally](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L636) 里提示成功。[newWebFuzzerTab](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L858) 返回 Promise，外层 [try/catch](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L613) 接不住 rejection。离线模拟：失败时仍出现成功提示和回调。发送并跳转的 finally 只跑回调，成功提示在 `openFlag` 为真时由 `newWebFuzzerTab` 自己发出。 | 不改变六版可达。适合与 H16、H19 一起按异步发送失败处理。 |
| H16 发送失败 | 发送失败没有提示。 | [HTTPFlowForWebsocketViewer](../../../app/renderer/src/main/src/pages/websocket/HTTPFlowForWebsocketViewer.tsx#L194) 和 [extraYakitEditor 的 WebSocket 分支](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L534) 都只用同步 try/catch 包住 [newWebsocketFuzzerTab](../../../app/renderer/src/main/src/pages/websocket/WebsocketFuzzer.tsx#L617)。该函数返回 Promise。离线模拟：失败时没有成功提示，也没有错误提示。 | 不改变六版条件可达。 |
| H17 左侧发送 | 左侧发送会写入对比内容并打开对比页，但不一定切到前台。 | 对比页尚未创建时，[setAddComparePage](../../../app/renderer/src/main/src/store/httpFlow.tsx#L101) 对左侧传入 `openFlag: false`。[openMenuPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2179) 只在 `openFlag` 为真时切换当前标签。对比页已存在时，左侧只 [forward-data-compare](../../../app/renderer/src/main/src/store/httpFlow.tsx#L76)，右侧才 [switch-compare-page](../../../app/renderer/src/main/src/store/httpFlow.tsx#L87)。原记录已写明左侧 `openFlag` 为假。 | 不改变六版可达。页面仍会创建或更新。 |
| H18 首行展示 | 复制到笔记时，报文第一行会被当成代码语言。 | [copy-to-notepad](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/extraYakitEditor.tsx#L251) 拼成 `` ``` `` 后直接接报文。用项目依赖 `marked` 解析 ` ```GET / HTTP/1.1\nHost: a\n\n``` `，第一行成为 `lang`，正文从第二行开始。补上首个换行后，第一行回到正文。 | 不改变六版条件可达。页面仍会新建打开。 |
| H19 关闭详情 | 发送失败仍关闭详情。 | [FuzzableParamList](../../../app/renderer/src/main/src/components/FuzzableParamList.tsx#L92) 调用 [send-to-tab](../../../app/renderer/src/main/src/components/FuzzableParamList.tsx#L93) 后立刻执行 [sendToWebFuzzer](../../../app/renderer/src/main/src/components/FuzzableParamList.tsx#L100)。详情页该回调会 [onClose](../../../app/renderer/src/main/src/components/HTTPFlowDetail.tsx#L429)。离线模拟：失败时详情仍被关闭，并出现未处理 rejection。 | 不改变六版可达。 |
| H19 迷你表 | 排除结论正确。 | [HTTPFlowMiniTable](../../../app/renderer/src/main/src/components/HTTPFlowMiniTable.tsx#L192) 只在传入 `onSendToWebFuzzer` 时显示发送按钮。当前唯一挂载方 [WebsiteTreeViewer](../../../app/renderer/src/main/src/pages/yakitStore/viewers/WebsiteTree.tsx#L524) 没有传入该回调。 | 迷你表路径继续排除。 |
| H20 | 未发现足以改判的新问题。 | 仍按宿主未关插件扩展、本地插件能解析为有效 ID 判定。 | 六版条件可达保持不变。 |
| H21 动作键 | 同一插件的多个动作会共用菜单键，执行时可能落到最后一个匹配项。 | [usePluginSearch](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/hooks/usePluginSearch.ts#L71) 用 `PluginName` 作为 `key` 和 `value`。[菜单组装](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L533) 再拼成 `pluginExtension_` 加插件名。点击处理用 [map](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L724) 查找，`return` 不会中断遍历。离线模拟：两个同键项最终选中后一项。动作本身已有 [PluginUUID 和 ActionID](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/types.ts#L39)。 | 不改变六版条件可达。单动作插件不受影响。 |
| H21 结果模式 | 默认存的是 Auto，执行时按 Tab 打开结果页。 | [ContextMenuResultMode.Auto](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/types.ts#L18) 注释为默认新开 tab。[ContextMenuExecutionHost](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/ContextMenuExecutionHost.tsx#L128) 把 Auto 归一成 Tab，再走打开结果页的 default 分支。原记录写成默认 Tab，应按 Auto 理解。 | 不改变六版条件可达。Auto 或 Tab 仍打开结果标签。 |
| H22 版本比较 | 字符串排序会误判部分版本。 | [compare](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/utils.ts#L17) 使用 `localeCompare`。离线模拟：正式版 `1.4.8` 被判为不高于 `1.4.8-beta14`；`v1.4.8-beta13` 和 `slim/1.4.8-beta13` 被放行。`1.4.8-beta14` 本身也会被拦截，因为比较要求严格大于。远程模式和查询失败仍放行。 | 不改变六版条件可达。当前常见正式版仍可能被误拦。 |
| H22 管理入口 | 动作查询完成前，管理入口可能短暂出现。 | [isGetPlugin](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/hooks/usePluginSearch.ts#L66) 初始为假，[contextMenuPlugin](../../../app/renderer/src/main/src/store/editorState.ts#L17) 初始为空。查询返回前，[子菜单](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L583) 会先放入管理项。查询结束后若 `noData`，才改成获取插件。 | 不改变六版条件可达。 |
| H23 无模型提示 | 先进入 Web Fuzzer AI 面板时，无模型配置弹窗可能被提前记为已提示。 | Web Fuzzer 传入 [isOpen: false](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3631)。[isForcedSetAIModal](../../../app/renderer/src/main/src/pages/ai-agent/aiModelList/utils.ts#L309) 在判断是否真正弹窗之前，就把 `ai-agent` 记为已消费。选择器把该 `isOpen` 传下去。离线模拟：无模型时先走 `isOpen: false` 再走 `isOpen: true`，弹窗次数为 0；直接进入 AI Agent 为 1。HTTP History 等侧栏 AI 也传 `isOpen: false`，共用同一 `pageKey`。 | 不改变 H23 的打开判定。有模型时管理模型仍可打开设置。 |

**修复清单**　H15、H16、H19 可统一按异步发送失败处理。H18、H21、H22、H23 分别处理。H17 左侧不切前台与原记录一致，暂不单独立项。建议另开前端修复任务，本次未建卡。

**验证与限制**　已静态核对上述源码，并用 Node 复现版本比较、`marked` 代码块解析、H15 finally、H16/H19 未处理 rejection、H21 同键覆盖和 H23 提示标记。未启动客户端。H22 带前缀版本是否会出现在真实引擎返回值中未实测。

**范围调整前**　九项原判定和勾选保持不变。二次复核记录已写入任务卡和知识库。页面矩阵未改。

### H24 复核记录

按 `3000410f7` 核对聊天消息打开 [YakitRoute.BatchExecutorPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L974)。本项只判断这条聊天消息路径。**本人已确认六版均排除。** 页面矩阵不变。六版 `BatchExecutorPage` 仍可从菜单、首页或数据包扫描打开，那些入口另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、irify、memfit、yakitEE、irifyEE | 旧 Yak Chat 插件执行消息 → 查看详情或查看日志 | 不能 | 这五版会挂载 [YakChatCS](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L569)，但 [chatShow 初始为假](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L318)。把它设为真的只有 [onChatCS](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L320)。全库检索后，`onChatCS` 只出现在已注释的 [悬浮入口](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L574)。聊天未打开时，[结果卡片不渲染](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L3156)。 | 排除 |
| yakitSE | 同上 | 不能 | 简易版不满足 [isCommunityEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L71) 或 [isEnpriTrace](../../../app/renderer/src/main/src/utils/envfile.tsx#L56)，聊天组件本身不挂载。 | 排除 |

**跳转代码仍在**　[PluginRunStatus](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L1642) 会按消息状态打开批量执行页：风险进漏洞与风险，成功进 HTTP 流量，失败进 Console。接收端 [addBatchExecutorPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1463) 也还在。当前界面打不开聊天，所以点不到这些按钮。

**消息生产**　聊天里的插件执行走 [chatCSPlugin](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L611)。没有打开聊天，就不会产生这条消息。

**验证与后续**　已核对聊天挂载、打开开关、结果卡片跳转和批量执行页接收。未启动客户端。若悬浮入口或其他打开聊天的调用恢复，回查本项。

**范围调整前**　聊天消息路径已标排除。H24 已勾选。

### H25 复核记录

[产品补充确认 SCOPE-17](product-questions.md#scope-17-复核) 后，便携版去掉整个 Yak MCP 面板。下文六版均能从设置启动 MCP 的描述只反映基线源码。旧配置和引擎推送仍需回归。

**当前 SCOPE-03 范围：** Web Fuzzer 仅 yakit、yakitEE、memfit 保留，此路径只计入这三版；其它版本的原源码记录仅作为后续版本限制回归证据。

按 `3000410f7` 核对引擎事件打开 [YakitRoute.HTTPFuzzer](../../../app/renderer/src/main/src/routes/newRoute.tsx#L945)。本项只判断这条 `web_fuzzer_tab` 推送路径。**本人已确认六版已核实。** 条件是引擎已连接、Yak MCP 已启动，并调用 `create_web_fuzzer_tabs`，且每项带非空 `request` 和 `isHttps`。六版 `HTTPFuzzer` 页面本身已可达，本项不改页面矩阵。H03 的右键历史恢复、H04 的工作区交接另计。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit、yakitEE、yakitSE、irify、irifyEE、memfit | 引擎已连接 → 启动 Yak MCP → 调用 `create_web_fuzzer_tabs` → 引擎推送 `web_fuzzer_tab` | 能打开。需 MCP 已启动，且每项带非空 `request` 和 `isHttps` | 六版进入工作区后都会[启动双工](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1278)。[web_fuzzer_tab](../../../app/renderer/src/main/src/utils/duplex/duplex.tsx#L221) 没有版本开关。工作区会[接收并处理](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4199)。create 会解析 `data[].Config`，补入缺失节点，必要时[新建 HTTPFuzzer 页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3932)。设置页六版可达，[Yak MCP](../../../app/renderer/src/main/src/pages/settings/constants.tsx#L66) 没有版本过滤。对照本机 Yaklang `main` `b0aecae78a`，默认工具集含 `http_fuzzer`。`create_web_fuzzer_tabs` 会广播带 `id`、`groupId`、`pageParams.request` 的 Config。 | 已核实 |

**首次打开**　只有 create 能补入新节点。update / delete 只改已有节点，不能作为首次进入依据。`openFlag` 为假时仍会写入标签，只是不切到前台。

**版本差异**　yakit、yakitEE 会先走[缓存初始化](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3185)。其余四版该初始化直接返回，create 仍会用 [fetchFuzzerList](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3250) 补页。社区版安全专家模式可能不自动切顶栏，标签仍会写入。缓存版工作区交接进行中时，[blockWorkspaceEdit](../../../app/renderer/src/main/src/store/webFuzzerHandoff.ts#L62) 会拦住写入。

**其他生产端**　浏览器扩展打开捕获请求时也会广播同一事件。本项以 MCP 创建标签为主路径。H04 的 `web_fuzzer_workspace` 交接是另一条路径。

**验证与后续**　已静态核对前端接收、MCP 启动、工具集和引擎广播。未启动客户端，也未实际调用 MCP。本机 `yak.exe` 的 GitHash 未核，对照的是 Yaklang 源码。回归时先启动 MCP，再调用 `create_web_fuzzer_tabs`，检查 HTTPFuzzer 是否出现新标签。

**范围调整前**　引擎推送路径已标六版已核实。H25 已勾选。

### H24～H25 二次复核

基线 `3000410f7`。H24、H25 均已结项。H24 排除旧聊天入口。按 SCOPE-03，[H25 引擎事件](../../knowledge-base/edition-split/entry-points.md#引擎事件打开-web-fuzzer)仅计 yakit、yakitEE、memfit，其他三版验证跳转限制。未启动客户端。分析阶段不改业务代码。下列约束和前端问题单独记录，不据此取消勾选。

| 编号 | 二次复核时的结论（历史记录） |
| --- | --- |
| H24 聊天消息 → 批量执行 | 六版排除。排除依据需按打开开关、默认模式和 CSS 隐藏修正 |
| H25 引擎事件 → Web Fuzzer | 六版条件可达。`openFlag: false` 仍可能切页；创建失败后仍聚焦 |

| 项目 | 结论 | 依据 | 对现有判定的影响 |
| --- | --- | --- | --- |
| H24 打开开关 | 能把聊天设为可见的不只 `onChatCS`。 | [onFuzzerRunChatcsAI](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L392) 监听 [onRunChatcsAIByFuzzer](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L403)，收到后 [setVisible(true)](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L395)。全仓未找到发送方。悬浮入口仍注释。 | 不改变六版排除。用户入口仍打不开。 |
| H24 默认模式 | 默认是 PluginAI，不能切到 ChatCS。 | [chatcsType 初始为 PluginAI](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L307)。切换按钮已[注释](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L1152)。`onRunChatcsAIByFuzzer` 打开后也停在 PluginAI。 | 不改变六版排除。即使聊天被打开，也进不了带「查看详情」的 ChatCS 消息卡片。 |
| H24 隐藏方式 | 旧消息卡片并非一定不渲染，而是被 CSS 隐藏。 | 弹层在 `visible` 为假时加 [hidden-yak-chat-modal](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L1117)，样式为 [display: none](../../../app/renderer/src/main/src/components/yakChat/chatCS.module.scss#L12)。ChatCS 主体在非 ChatCS 模式再加 [layout-body-footer-hidden](../../../app/renderer/src/main/src/components/yakChat/chatCS.tsx#L1257)。 | 不改变六版排除。不能仅凭入口不可达，就认定旧聊天组件没有依赖或副作用。 |
| H25 `openFlag: false` | 缓存版首次收到推送且存在缓存时，仍可能切到 Web Fuzzer。 | create / update / delete 都会先 [ensureHTTPFuzzerPageInitialized](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3905)。缓存版 [onInitFuzzer](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3185) 调用 [fetchFuzzerList(cache, false)](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3194)，默认 `openFlag` 为真，随后 [setCurrentTabKey](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3458)。隔离模拟：原本停在设置页，最终仍切到 Web Fuzzer。 | 不改变六版条件可达。页面仍会创建或恢复。 |
| H25 失败后聚焦 | 标签创建失败或交接阻断后，仍尝试切页和聚焦。 | [fetchFuzzerList](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3261) 在交接阻断时直接返回，读取失败走 [catch](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3466)。create 处理在 [fetchFuzzerList 之后](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3932)仍按 `openFlag` [切页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3935)和[聚焦](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3941)。隔离模拟：配置读取失败和工作区交接中，都没有创建标签，但仍触发顶栏切换和子标签聚焦。 | 不改变六版条件可达。建议后续让创建函数返回成功结果，成功后再聚焦。 |
| H25 update/delete | 不只修改现有节点。 | 更新和删除也会先 [ensureHTTPFuzzerPageInitialized](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3958)。[rebuildWebFuzzerTabTree](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/webFuzzerTabPush.ts#L130) 会把本地缺失节点合并进去。 | 不改变六版条件可达。首次打开仍以 create 为主。 |
| H25 生产端 | MCP 不是唯一来源。 | 对照本机 Yaklang `main` `b0aecae78a`，浏览器扩展打开捕获请求时也会 `BroadcastWebFuzzerTab`。未启动 MCP 不等于绝对收不到该事件。 | 不改变六版条件可达。MCP 仍是本项主路径。 |

**修复清单**　H25 的两个 P2 分别处理：缓存初始化不要覆盖推送里的 `openFlag`；创建失败或被阻断后不要切页和聚焦。H24 排除依据已按二次复核修正。建议另开前端修复任务，本次未建卡。

**验证与限制**　已静态核对上述源码。二次复核用实际 TS 函数做了隔离模拟，覆盖缓存版 / 非缓存版正常创建，以及 `openFlag: false`、配置读取失败和工作区交接阻断。未启动客户端，未实际调用 MCP。

**范围调整前**　两项原判定和勾选保持不变。二次复核记录已写入任务卡和知识库。页面矩阵未改。
