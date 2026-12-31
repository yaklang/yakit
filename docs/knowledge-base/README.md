# 项目知识库

本库面向整个项目，目前主要覆盖拆版盘点。每次开发需求、修复问题或重构时，Agent 主动查影响，完成后按功能补充知识，无需用户提醒。只维护本次涉及的内容。

## 开发前查影响

1. 用需求里的功能名、路由、组件、事件或文件名查下表。也可以在仓库根目录运行 `rg -n 'NewHome|IRifyHome' docs/knowledge-base`，替换为本次关键词。
2. 对照最新源码和本地改动，查谁调用它、它依赖谁、哪些版本共用。没有记录或证据过期时，继续沿调用链查直接和间接影响。查不到条目不能推断没有影响。
3. 给出简短结论，写清改动点、受影响的已有功能和版本、判断依据、回归范围和待验证项。没有找到影响时说明查过的范围。只读相关主题即可。

例如，改 `NewHome` 的分发逻辑时，要同时检查普通首页和 IRify 首页。只改 `Home` 内部展示时，先确认是否改到了共用组件或分发逻辑，再决定 IRify 的回归范围。
涉及跨版本入口、共享模块或历史配置时，按[基线与增量复核](../edition-split/README.md#基线与增量复核)查对应场景。日常业务无需重新盘点六版。

## 主题索引

| 改动点或搜索词 | 可能受影响的已有功能 | 主题与来源 |
| --- | --- | --- |
| `YakitSpin`、`AutoSpin`、`YakitDropdownMenu`、`YakitTree`、`DirectoryTree` | 加载遮罩、项目与列表菜单、网站树、文件树和笔记目录 | [共享 UI 组件](shared-ui.md) · 组件库迁移 |
| `AutoCard`、`YakitSelect`、`YakitAutoComplete`、`onSetRemoteValuesBase`、`YakitSwitch`、`YakitInputNumber`、`DropdownMenu` | 卡片样式、历史选项读写与失败重试、键盘切换、数字解析和菜单关闭 | [共享 UI 组件](shared-ui.md#表单与菜单回归) |
| `pages.json`、`build.mjs`、`build.test.mjs`、`.prettierignore`、`original`、`implementationAudit`、`caseLine` | 六版清单、启动与工作区、按版本筛选、后续导入审计 | [页面归属与证据](edition-split/inventory.md) · [格式化与生成清单](edition-split/inventory.md#清单更新) · [清单自动化测试](edition-split/inventory.md#清单自动化测试) · [0.7 交付字段](edition-split/inventory.md#07-交付字段) · DEV-01 0.1、0.2、[0.7 验收与回归范围](../edition-split/tasks/DEV-01.md#交付检查) |
| `splitReview`、`entryGroups`、产品要求、待处理合计、待移除、拆版处理 | 核对页面和页内操作的调整，按版本搜索详情里的入口和按钮名称 | [拆版对照](edition-split/inventory.md#拆版对照) · [PLAN-03](../edition-split/tasks/PLAN-03.md#验收) |
| 总表状态、单版清单、清单搜索、入口摘要、两版对比、详情版本切换 | 核对三种状态的展示、计数、筛选、不可达原因和各版首次打开方式 | [页面、实现和入口](edition-split/inventory.md#页面实现和入口) · [PLAN-03 清单复验](../edition-split/tasks/PLAN-03.md#清单复验) |
| `baseline.projectCommit`、开工增量复核、合并前后 | 新入口、多人修改同一功能、局部结论与完整基线 | [PLAN-01 第 5 项](../edition-split/tasks/PLAN-01.md#验收) · [复核分工](../edition-split/README.md#基线与增量复核) · [PLAN-04 走查](../edition-split/tasks/PLAN-04.md#走查结果) |
| `刷新菜单`、`GetAllNavigationItem`、`PrivateAllMenus`、`PortAssetPage`、`defPortScanExecuteExtraFormValue`、`GeneralSettings`、`DynamicControl`、`OnlineJudgment` | 拆分实施约束、历史导航、共享模块、登录平台与角色 | [拆分实施约束](edition-split/inventory.md#拆分实施约束) · DEV-01 D/F 二次复核 |
| `NewHome`、`IRifyHome`、`getDefaultFixedTabs`、`getInitPageCache`、`softMode` | 正式构建首屏、项目首页、固定标签 | [启动与首页](edition-split/startup.md) · DEV-01 0.5 |
| `DB_ChaosMaker`、`Beta_DebugMonacoEditor`、BAS 实验室、插件编辑器 | Memfit 去掉两个试验性独立页，新建插件和共用编辑器不变 | [试验性菜单](edition-split/startup.md#db_chaosmaker) · SCOPE-21 |
| `SimpleDetect`、`extraOpenMenuPage`、简易版首屏 | 简易版首次打开项目未自动打开安全检测，手动入口可用 | [SimpleDetect 自动打开](edition-split/startup.md#simpledetect-自动打开) · DEV-01 H01 |
| `HTTPHistory`、`WebTree`、`WebsiteTreeViewer`、`ShareImport`、`send-to-tab` | 历史流量、旧插件结果、分享兼容、页面跳转 | [非菜单入口](edition-split/entry-points.md) · DEV-01 0.4、0.6，含 0.7 更正 |
| `WebsiteTreeViewer`、`portscan/PortTable`、旧网站树、旧端口表 | 旧插件结果跳转、旧端口表跳转 | [旧网站树与旧端口表](edition-split/entry-points.md#旧网站树与旧端口表) · DEV-01 H05～H10 |
| `HTTPFuzzer`、`DB_HTTPHistory`、`DB_HTTPHistoryAnalysis`、`PayloadManager` | 独立页面、共享流量组件及字典选择器 | [Web Fuzzer 范围与联动](edition-split/entry-points.md#web-fuzzer-产品范围与联动scope-03) · SCOPE-03～06，I01～I03 |
| `AIChatWorkspace`、`PluginExecuteHttpFlow`、`HTTPFlowRealTimeTableAndEditor` | 会话和插件的流量表、报文详情、各版独立流量分析器入口、Web Fuzzer 页内分析与内嵌 AI 卡片跳转 | [AI 工作区与 HTTP 流量](edition-split/entry-points.md#ai-工作区与-http-流量) · SCOPE-04、12、15 |
| `WebsocketFuzzer`、AI 发包统计、字典选择器 | SCOPE-11、12 下的间接入口与原路径回归 | [只有一条已知上游路径时](edition-split/entry-points.md#只有一条已知上游路径时) · PLAN-02 |
| `SSA_Compile_History`、`Ssa_Result_Diff`、审计项目管理、AI 代码审计、Java 反编译 | [SCOPE-10](../edition-split/records/product-questions.md#scope-10-复核) 和 [SCOPE-14](../edition-split/records/product-questions.md#scope-14-复核) 后五页仅两版 IRify 保留，[SCOPE-15](../edition-split/records/product-questions.md#scope-15-复核) 排除 Yakit 社区版和企业版独立 AI 会话，保留内嵌 AI | [审计入口对 AI 会话的影响](edition-split/ai-resources.md#移除审计入口对-ai-会话的影响) · PLAN-02 |
| `YakRunner_Code_Scan`、`YakRunner_Audit_Code`、`Rule_Management`、SSA | 审计独立页、历史记录与共享详情 | [审计独立页范围](edition-split/entry-points.md#审计独立页产品范围scope-07) · SCOPE-07，C02～C06 |
| `HTTPFuzzer`、`restoreTab`、`QueryFuzzerConfig`、`SaveFuzzerConfig`、历史标签恢复 | Web Fuzzer 右键恢复标签、历史写入 | [HTTPFuzzer 历史标签恢复](edition-split/entry-points.md#httpfuzzer-历史标签恢复) · DEV-01 H03 |
| `HTTPFuzzer`、`web_fuzzer_workspace`、`web-fuzzer-workspace/snapshot`、工作区交接 | Web Fuzzer 工作区交接恢复，仅社区版和企业版有条件可达，前台切换另有条件 | [HTTPFuzzer 工作区交接恢复](edition-split/entry-points.md#httpfuzzer-工作区交接恢复) · DEV-01 H04 |
| `HTTPFuzzer`、`web_fuzzer_tab`、`create_web_fuzzer_tabs`、`onServerPushOpenWebFuzzerTab` | 引擎推送打开 Web Fuzzer、MCP 创建标签 | [引擎事件打开 Web Fuzzer](edition-split/entry-points.md#引擎事件打开-web-fuzzer) · DEV-01 H25 |
| `MCP_History`、`YakMcpSettings`、`yak-mcp`、`YakMCPStartConfig` | 便携版去掉 Yak MCP 设置和调用历史，复查旧配置自启动 | [MCP 调用历史](edition-split/entry-points.md#mcp-调用历史) · SCOPE-16、17 |
| `HTTPPacketYakitEditor`、`NewHTTPPacketEditor`、`onlyBasicMenu`、发送到 Web Fuzzer | 报文编辑器右键打开 Web Fuzzer | [报文编辑器发送到 Web Fuzzer](edition-split/entry-points.md#报文编辑器发送到-web-fuzzer) · DEV-01 H15 |
| `WebSocketEditor`、`isWebSocket`、发送到 WS Fuzzer、`WebsocketFuzzer` | WebSocket Fuzzer 仅 Yakit 社区版、企业版和 Memfit 保留 | [报文编辑器发送到 Websocket Fuzzer](edition-split/entry-points.md#报文编辑器发送到-websocket-fuzzer) · DEV-01 H16 |
| `sendToComparer`、`noSendToComparer`、`sendCodeCompareMenuItem`、`DataCompare` | 报文编辑器右键打开数据对比 | [报文编辑器发送到对比器](edition-split/entry-points.md#报文编辑器发送到对比器) · DEV-01 H17 |
| `copy-to-notepad`、`goAddNotepad`、`Modify_Notepad`、云文档 | 报文编辑器右键复制到笔记并新建 | [报文编辑器复制到笔记](edition-split/entry-points.md#报文编辑器复制到笔记) · DEV-01 H18 |
| `FuzzableParamList`、`AutoTemplate`、展开详情、`HTTPFlowMiniTable` | 请求参数页发送到 Web Fuzzer | [请求参数发送到 Web Fuzzer](edition-split/entry-points.md#请求参数发送到-web-fuzzer) · DEV-01 H19 |
| `customcontextmenu`、`onOpenFuzzerModal`、旧 codec、`Plugin_OP` | 编辑器右键旧 codec 插件打开单插件执行 | [编辑器插件打开单插件执行](edition-split/entry-points.md#编辑器插件打开单插件执行) · DEV-01 H20 |
| `runContextMenuAction`、`ContextMenuExecutionHost`、`ContextMenuResult`、Auto、Tab | 编辑器右键 context-menu 插件打开右键插件结果 | [编辑器插件打开右键插件结果](edition-split/entry-points.md#编辑器插件打开右键插件结果) · DEV-01 H21 |
| `manageRightClickPlugins`、`right-click-plugins`、`checkContextMenuVersion`、`RightClickPluginsSettings` | 编辑器右键管理插件打开设置 | [编辑器插件管理打开设置](edition-split/entry-points.md#编辑器插件管理打开设置) · DEV-01 H22 |
| `AIModelSelect`、`EnterpriseAIModelSelect`、`ai-model`、`manageModels` | AI 模型选择器打开设置 | [AI 模型选择器打开设置](edition-split/entry-points.md#ai-模型选择器打开设置) · DEV-01 H23 |
| `YakChatCS`、`chatCS`、`chatShow`、`onChatCS`、`PluginRunStatus` | 旧聊天消息打开批量执行 | [聊天消息打开批量执行](edition-split/entry-points.md#聊天消息打开批量执行) · DEV-01 H24 |
| H15～H23 二次复核、发送失败提示、动作键冲突、版本比较 | 报文发送、右键插件、插件管理和模型选择器的前端缺陷 | [H15～H23 二次复核](../edition-split/records/review-h.md#h15h23-二次复核) · DEV-01 |
| H24～H25 二次复核、旧聊天隐藏、openFlag、失败后聚焦 | 旧聊天排除依据和 Web Fuzzer 推送切页缺陷 | [H24～H25 二次复核](../edition-split/records/review-h.md#h24h25-二次复核) · DEV-01 |
| `HTTPHacker`、`httpHacker`、`MITMHijackV1`、旧版 MITM | SCOPE-18 六版下线 V1，保留 V2 跳转和共享组件 | [分享导入与工作区分发](edition-split/entry-points.md#分享导入与工作区分发) · DEV-01 G01 |
| `HTTPHacker`、`httpHacker`、资源导入、`ShareImport`、`ExtraMenu` | 顶栏分享不得重开 V1，旧格式处理见 SCOPE-19 | [分享导入与工作区分发](edition-split/entry-points.md#分享导入与工作区分发) · DEV-01 H11，关联 G01 |
| `HTTPHacker`、`httpHacker`、`HTTPFuzzer`、导入数据包 ID、`ShareImportExportData` | Web Fuzzer 导入分享不得重开 V1 | [分享导入与工作区分发](edition-split/entry-points.md#分享导入与工作区分发) · DEV-01 H12，关联 G01、H11 |
| `MITMHacker`、`mitm-hijack`、`toMITMHacker`、当前 MITM | 当前 MITM 页、菜单入口与分享兼容 | [分享导入与工作区分发](edition-split/entry-points.md#分享导入与工作区分发) · DEV-01 G02 |
| `MITMHacker`、`mitm-hijack`、资源导入、`ShareImport`、`ExtraMenu` | 顶栏导入分享打开当前 MITM | [分享导入与工作区分发](edition-split/entry-points.md#分享导入与工作区分发) · DEV-01 H13，关联 G02 |
| `MITMHacker`、`mitm-hijack`、`HTTPFuzzer`、导入数据包 ID、`ShareImportExportData` | Web Fuzzer 导入分享打开当前 MITM | [分享导入与工作区分发](edition-split/entry-points.md#分享导入与工作区分发) · DEV-01 H14，关联 G02、H13 |
| `MITMPage`、`pages/mitm`、`send-positioning-http-history` | MITM 共享组件、分享导入后的数据展示 | [分享导入与工作区分发](edition-split/entry-points.md#分享导入与工作区分发) · DEV-01 G01、G02 二次复核 |
| `ShareImport`、`HTTPFlowsExtract`、导入 loading、`send-to-tab` | [Q07 不支持的 MITM 分享提示后停止](../edition-split/records/product-questions.md#scope-19-复核)、[MITM 导入条件与验证范围](../edition-split/records/review-h.md#scope-08-首屏与分享导入)、跳转异常 | [分享导入与工作区分发](edition-split/entry-points.md#分享导入与工作区分发) · DEV-01 H11～H14 二次复核 |
| `AccountAdminPage`、`account-admin`、用户管理 | 企业账号用户管理、头像菜单 | [账号菜单用户管理](edition-split/views.md#账号菜单用户管理) · DEV-01 F01，关联 F04 |
| `TrustListPage`、`trust-list`、平台用户管理 | 平台用户管理、头像菜单 | [账号菜单平台用户管理](edition-split/views.md#账号菜单平台用户管理) · DEV-01 F04，关联 F01 |
| `LicenseAdminPage`、`license-admin`、License管理、`LicensePage` | License 管理页、企业激活页、头像菜单 | [账号菜单License管理](edition-split/views.md#账号菜单license管理) · DEV-01 F05，关联 F04 |
| `EnterpriseJudgeLogin`、`LicensePage`、`CheckLicense`、`isJudgeLicense` | 启动时的企业授权校验与激活页 | [企业授权激活](edition-split/startup.md#企业授权激活) · DEV-01 J01，关联 F05 |
| `ConfigPrivateDomain`、`EnterpriseJudgeLogin`、`get-login-user-info`、企业域登录 | 企业启动登录、工作台登录与私有域地址回填 | [企业域配置与登录](edition-split/startup.md#企业域配置与登录) · DEV-01 J02，关联 J01 |
| `DownloadAllPlugin`、`QueryYakScript`、`SimpleDetect`、`GlobalState` | 简易版导入插件弹窗、状态栏下载提示 | [插件下载提示](edition-split/startup.md#插件下载提示) · DEV-01 J03，关联 H01 |
| `MemfitWorkspace`、`AIAgentSideList`、`AIAgentSideShowStatus`、`MainOperator` | Memfit 工作区 AI 侧栏、分栏与浮层 | [AI 工作台外壳](edition-split/startup.md#ai-工作台外壳) · DEV-01 J04，关联 C09 |
| `FileTreeSystemItem`、`addedFilePaths`、发送到对话 | Memfit 文件树的悬浮发送、双勾和取消引用 | [工作区文件发送到对话](edition-split/startup.md#工作区文件发送到对话) |
| `SessionSpace`、`handleNewChat`、`useStartAIChat`、未绑定工作区 | Memfit 侧栏在「本空间」和「全部」中新建会话的归属 | [侧栏新建会话的工作区](edition-split/startup.md#侧栏新建会话的工作区) |
| `WorkspacePicker`、`SessionSpace`、添加到工作区、移动到工作区 | Memfit 会话工作区选择器的搜索框、选项和滚动条 | [会话工作区选择器](edition-split/startup.md#会话工作区选择器) |
| `IRifyUpdateProjectManagerModal`、`QuerySSAPrograms`、`MigrateSSAProject`、`SSA_Compile_History` | 旧 SSA 迁移提示与手动入口仅余两版 IRify，联查 SCOPE-10、14 | [项目数据迁移](edition-split/startup.md#项目数据迁移) · DEV-01 J05，关联 C01 |
| `MemfitWhatsNewModal`、`MEMFIT_WHATS_NEW`、`WhatsNewAckVersion`、`GuideFooter` | Memfit 版本更新说明与知识库引导 | [版本更新说明](edition-split/startup.md#版本更新说明) · DEV-01 J06 |
| `CustomizeMenu`、`MenuPlugin`、`open-customize-menu`、`PublicMenu`、`HeardMenu` | 常用插件、企业菜单编辑及旧导航刷新 | [自定义菜单](edition-split/menu.md#自定义菜单) · DEV-01 K01 |
| `privateUnionMenus`、`UserDeleteMenu`、`IsImportJSONMenu`、`AddToNavigation` | SCOPE-13 隐藏旧菜单项，保留分组、别名、插件及导入配置 | [企业菜单读写](edition-split/menu.md#企业菜单读写) · PLAN-01 |
| `toggleMenuVisibility`、`MenuVisible`、`MenuExpand`、`useMenuHeight` | 整个菜单栏的显隐与企业系二级菜单折叠 | [菜单显示与隐藏](edition-split/menu.md#菜单显示与隐藏) · DEV-01 K02 |
| `HTTPFuzzer`、`getExtraMenu`、`OrdinaryMenu`、`getFirstTabExtraRoutes` | Memfit 顶栏和「+」菜单打开 WebFuzzer | [Memfit 的 WebFuzzer 入口](edition-split/menu.md#memfit-的-webfuzzer-入口) · SCOPE-03、K03 |
| `FirstTabRouteMenu`、`getPublicRouteMenu`、`getFirstTabExtraRoutes`、`appendFirstTabExtraRoutes`、`menuOpenPage` | 一级标签栏「+」、页面搜索去重和已打开标签定位 | [新建标签](edition-split/menu.md#新建标签) · DEV-01 K03 |
| `AI_Worktrees`、`CodingWorktreesPage`、`CodingSessionControls`、`openCodingWorktrees` | 工作树独立页、Memfit 菜单、Coding Agent 开关与会话入口 | [会话工作树](edition-split/ai-resources.md#会话工作树) · [DEV-01 增量复核](../edition-split/tasks/DEV-01.md#工作树入口复核) |
| `ExtraMenu`、`ImportLocalPlugin`、`ShareImport`、`ImportHTTPFlowStream`、导入插件/流量 | 顶栏资源导入、共用插件弹窗、分享分发和历史列表刷新 | [菜单栏资源导入](edition-split/menu.md#菜单栏资源导入) · DEV-01 K04，关联 H11、H13 |
| `SetPassword`、`set-password`、`requestPasswordReset`、`forceChangePwd`、`useUserMenu` | 头像菜单修改密码、企业首次登录和到期强制改密、注销 | [账号菜单修改密码](edition-split/views.md#账号菜单修改密码) · DEV-01 L01，关联 J02、F01 |
| `SelectUpload`、`upload-data`、`ExportProject`、`split-upload`、`autoUploadProject` | 头像菜单手动上传项目、自动上传、分片取消 | [账号菜单上传数据](edition-split/views.md#账号菜单上传数据) · DEV-01 L02 |
| `Data_Statistics`、`data-statistics`、数据统计、`CeUsageStatisticsModal` | 数据统计页、用量统计弹窗、头像菜单 | [账号菜单数据统计](edition-split/views.md#账号菜单数据统计) · DEV-01 F06，关联 F04 |
| `CeUsageStatisticsModal`、`CeRechargeModal`、`CeUserTokenQuota`、`onOpenUsageStatistics`、`onOpenRecharge` | AI 使用情况、头像及右侧栏额度、充值和兑换 | [账号用量与充值](edition-split/views.md#账号用量与充值) · DEV-01 L04，关联 F06、J04 |
| `Misstatement`、`misstatement`、误报记录、`误报反馈` | 误报记录页、风险表误报反馈、头像菜单 | [账号菜单误报记录](edition-split/views.md#账号菜单误报记录) · DEV-01 F07，关联 F04 |
| `Plugin_Audit`、`plugin-audit`、插件管理、`OnlineJudgment`、`PluginManage` | 插件管理页、插件商店登录判断、头像菜单 | [账号菜单插件管理](edition-split/views.md#账号菜单插件管理) · DEV-01 F08，关联 F01 |
| `RoleAdminPage`、`role-admin`、角色管理 | 企业账号角色管理、头像菜单 | [账号菜单角色管理](edition-split/views.md#账号菜单角色管理) · DEV-01 F02，关联 F01 |
| `ControlAdminPage`、`control-admin`、远程管理、`dynamic-control` | 远程管理页、发起远程弹窗、头像菜单 | [账号菜单远程管理](edition-split/views.md#账号菜单远程管理) · DEV-01 F03，关联 F01 |
| `DynamicControl`、`dynamic-control`、`ControlOperation`、`isDynamicStatus`、`isDynamicSelfStatus` | 头像菜单发起远程、角色选择、两端退出 | [账号菜单发起远程](edition-split/views.md#账号菜单发起远程) · DEV-01 L03，关联 F03、L01 |
| `SettingsContent`、`ShortcutKey`、`ManageRightClickPlugins`、`BrowserWindow`、`aux-bootstrap`、`ChildNewApp` | 设置面板、历史标签、子窗口、Markdown 打印 | [设置与窗口分发](edition-split/views.md) · DEV-01 0.5、0.6 |
| `DatabaseUpdateModal`、`DB_CVE`、`CVETable`、`onUIOpSettingMenuSelect` | 顶栏更新、CVE 管理页、数据库初始化 | [CVE 数据库更新弹窗](edition-split/views.md#cve-数据库更新弹窗) · DEV-01 A01，关联 B04 |
| `DB_CVE`、`CVEViewer`、`CVE 管理` | CVE 管理页、数据库菜单与首页工具箱 | [CVE 管理页](edition-split/entry-points.md#cve-管理页) · DEV-01 B04，关联 A01 |
| `NewProjectAndFolder`、`encryptionProject`、`canSaveTemporaryProject`、`ProjectManage` | 工作区和项目列表的加密导出、临时项目另存、共用表单 | [项目加密导出与另存](edition-split/views.md#项目加密导出与另存) · DEV-01 A02，关联 A03 |
| `TransferProject`、`plaintextProject`、`ExportProject` | 项目明文导出、加密导出和导入进度、临时项目清理 | [明文导出与传输进度](edition-split/views.md#明文导出与传输进度) · DEV-01 A03，关联 A02 |
| `require_user_interactive`、`AIReActTaskChatReview`、`AIReActChatReview`、`selectors` | 连续审批状态隔离、立即执行、拒绝执行与补充说明 | [主动询问的审批按钮](edition-split/ai-resources.md#主动询问的审批按钮) |
| `osNotification`、`aiSystemNotification`、`useChatInputHistory` | 提问通知、未读清理和方向键回填 | [会话通知与提问历史](edition-split/ai-resources.md#会话通知与提问历史) |
| `AI_Agent`、`AI_REPOSITORY`、`AI_Forge`、`AI_Tool`、`ForgeEditor`、`AIToolEditor` | [Q02 两版 Yakit 独立会话的现有入口](edition-split/ai-resources.md#q02-独立-ai-会话的现有入口)、内嵌聊天、Memfit 资源列表与编辑 | [AI 会话与资源编辑](edition-split/ai-resources.md) · DEV-01 0.6、C09 |
| `Codec`、`NewCodec`、`MenuCodec`、`encodec` | 独立 Codec 页、Memfit 菜单内工具、编辑器就地编解码 | [Codec 独立页与菜单内工具](edition-split/entry-points.md#codec-独立页与菜单内工具) · DEV-01 B01 |
| `PayloadGenerater_New`、`JavaPayloadPage`、`Yso-Java Hack`、`add-yak-running` | Yso-Java Hack 独立页、生成 YAK 后跳转 Yak Runner | [Yso-Java Hack 独立页](edition-split/entry-points.md#yso-java-hack-独立页) · DEV-01 B12，关联 B02、B10 |
| `YakScript`、`YakRunner`、`add-yak-running`、`PayloadCode` | Yak Runner 独立页、菜单入口与业务跳转 | [Yak Runner 独立页](edition-split/entry-points.md#yak-runner-独立页) · DEV-01 B02，关联 B12、B10 |
| `DB_Domain`、`DomainAssetPage`、`db-domains` | 域名资产页、数据库菜单与首页工具箱 | [域名资产页](edition-split/entry-points.md#域名资产页) · DEV-01 B03 |
| `Space_Engine`、`SpaceEnginePage`、`SpaceEngineOperator` | 空间引擎页、安全工具菜单与首页入口 | [空间引擎页](edition-split/entry-points.md#空间引擎页) · DEV-01 B05 |
| `FingerprintManage`、`指纹库`、`grpcFetchLocalFingerprintGroupList` | 指纹库页、数据库菜单与端口扫描指纹配置 | [指纹库页](edition-split/entry-points.md#指纹库页) · DEV-01 B06 |
| `DNSLog`、`DNSLogPage`、`MenuDNSLog` | IRify 社区版保留独立页与共用菜单跳转，反连设置单独核对 | [DNSLog 独立页](edition-split/entry-points.md#dnslog-独立页) · B07、SCOPE-23 |
| `ICMPSizeLog`、`ICMPSizeLoggerPage`、`ICMP-SizeLog` | ICMP-SizeLog 页、反连菜单与首页工具箱 | [ICMP-SizeLog 页](edition-split/entry-points.md#icmp-sizelog-页) · DEV-01 B08 |
| `TCPPortLog`、`RandomPortLogPage`、`TCP-PortLog` | TCP-PortLog 页、反连菜单与首页工具箱 | [TCP-PortLog 页](edition-split/entry-points.md#tcp-portlog-页) · DEV-01 B09 |
| `ReverseServer_New`、`NewReverseServerPage`、`facade-server` | 反连服务器页、Yso-Java Hack 页内启动与 Yak Runner 跳转 | [反连服务器页](edition-split/entry-points.md#反连服务器页) · DEV-01 B10，关联 B02、B12 |
| `ShellReceiver`、`shellReceiver`、`端口监听器`、`listening-port` | 端口监听器页、反连菜单与首页工具箱 | [端口监听器页](edition-split/entry-points.md#端口监听器页) · DEV-01 B11 |
| `YakRunner_Project_Manager`、`YakRunnerProjectManager`、`审计项目管理` | 审计项目管理页、IRify 菜单与软件项目列表 | [审计项目管理页](edition-split/entry-points.md#审计项目管理页) · DEV-01 C01 |
| `YakRunner_Code_Scan`、`YakRunnerCodeScan`、`代码扫描` | 代码扫描页、IRify 菜单与代码审计跳转 | [代码扫描页](edition-split/entry-points.md#代码扫描页) · DEV-01 C02，关联 C03 |
| `YakRunner_Audit_Code`、`YakRunnerAuditCode`、`代码审计` | 代码审计页、IRify 菜单、SSA 编译历史与风险详情跳转 | [代码审计页](edition-split/entry-points.md#代码审计页) · DEV-01 C03，关联 C02、C04 |
| `YakRunner_ScanHistory`、`YakRunnerScanHistory`、`项目历史` | 项目历史页、审计项目列表与代码审计跳转 | [项目历史页](edition-split/entry-points.md#项目历史页) · DEV-01 C04，关联 C01、C03 |
| `Rule_Management`、`RuleManagement`、`规则管理` | 规则管理页、IRify 菜单与 SSA 风险详情扫描规则跳转 | [规则管理页](edition-split/entry-points.md#规则管理页) · DEV-01 C05，关联 C02、C06 |
| `UIOpRisk`、`QueryRisks`、`QueryNewRisk`、`AfterId`、`isShowCodeScanDetail` | 简易版旧风险通知、切库、扫描规则跳转 | [历史风险与 C 组影响](edition-split/entry-points.md#c05-简易版历史风险) · DEV-01 C05 |
| `YakRunner_Audit_Hole`、`YakRunnerAuditHole`、`审计漏洞` | 审计漏洞页、IRify 菜单、顶栏查看全部与 ssa-risk 结果跳转 | [审计漏洞页](edition-split/entry-points.md#审计漏洞页) · DEV-01 C06，关联 C02、C05、C07 |
| `YakitAuditRiskDetails`、`SSA 审计风险详情`、`YakitAuditHoleTable` | SSA 审计风险详情弹窗、IRify 顶栏、审计漏洞表与 SSA 结果对比 | [SSA 审计风险详情](edition-split/views.md#ssa-审计风险详情) · DEV-01 C07，关联 C06 |
| `Irify_AI_Code_Audit`、`IrifyAiCodeAuditPage`、`AI代码审计` | AI 代码审计页、IRify 菜单与代码审计页 AI 按钮 | [AI 代码审计页](edition-split/entry-points.md#ai-代码审计页) · DEV-01 C08，关联 C03、C09 |
| `AI_Agent`、`AIAgent`、`openAIForge` | 简易版 AI 会话、审计页美化、风险详情 AI 按钮与规则管理未绑定的 toAI | [简易版 AI Agent](edition-split/ai-resources.md#简易版-ai-agent) · DEV-01 C09，关联 C03、C05、C06 |
| `Yak_Java_Decompiler`、`YakJavaDecompiler`、`Java 反编译` | Java 反编译页、IRify 菜单与编译完成后的项目管理跳转 | [Java 反编译页](edition-split/entry-points.md#java-反编译页) · DEV-01 C10，关联 C01 |
| `DB_Ports`、`PortAssetTable`、`PortAssetPage`、端口 | 端口资产页、数据库菜单与插件结果跳转 | [端口资产页](edition-split/entry-points.md#端口资产页) · DEV-01 D01 |
| `Mod_ScanPort`、`NewPortScan`、`WebsiteTreeViewer`、端口扫描 | 端口/指纹扫描页、安全工具菜单、旧网站树跳转 | [端口扫描页](edition-split/entry-points.md#端口扫描页) · DEV-01 D02，关联 D01、H05 |
| `Mod_Brute`、`NewBrute`、`PoC`、`DB_Ports`、`DB_Domain`、发送到爆破、发送到漏洞检测 | [Q06](../edition-split/records/product-questions.md#q06-资产操作复核) Memfit 三处资产菜单去掉两项发送操作，保留专项漏洞检测的其他入口 | [弱口令与资产操作](edition-split/entry-points.md#弱口令检测页) · SCOPE-09、20，关联 D01、D03、B03、H06、H09 |

B 组入口与依赖见 [B01～B12 二次复核](../edition-split/records/review-ab.md#b01b12-二次复核)。审计项目列表、风险详情和 AI 入口见 [C01～C10 二次复核](../edition-split/records/review-c.md#c01c10-二次复核)。具体版本判定查[六版清单](../edition-split/inventory/index.html)，任务进度查[拆版总览](../edition-split/README.md)。表中来源编号用于追溯，不表示产品已确认或已经运行验证。

## 完成小任务后维护

- **有条目就更新，没有就补建。** 按功能写清当前行为、关键依赖、受影响的版本、源码位置和回归方法。优先补到已有主题，独立功能按[模板](TEMPLATE.md)新建。同步上方索引。日常需求写明来源即可，无需新建拆版任务卡。
- **有任务卡就回链。** 每个拆版小项确认后，各分支的 Agent 先更新相关主题、索引和自己的任务卡链接，再勾选并更新本卡交接。由[协调 Agent 统一汇总进度](../edition-split/README.md#同步进度汇报)。只复验旧结论时补充复验依据即可。纯流程事项无需新建知识条目。
- **影响拆版就同步。** 新增、删除或调整页面、入口、版本条件或共用依赖时，检查上下游和同一功能的其他改动。即使归属没变，入口、源码证据或待处理项有变化也要[同步清单](edition-split/inventory.md#清单更新)。无写入分工或证据不足时，在原卡或主题标出“待复核”、影响版本、依据和接手人。由约定的写入者核对后更新结果。
- **区分证据。** 标注静态核对、运行验证或待验证。注明实际提交和相关本地改动，尚未提交时不要猜提交号。没有证据的推测留在任务卡。已知限制可写入主题，标明缺什么证据。不要把测试账号、密钥或真实业务数据写进文档。
- **行为变化时更新旧结论。** 检查引用该功能的其他主题和任务，写清哪些判断已失效、需要复验什么。保留来源和更正说明，避免两处同时给出相反的现行结论。各分支只改本任务涉及的条目和索引行。多人涉及同一条目时，约定一位写入者合并各方证据。

知识库记录当前行为及依赖。任务卡保留讨论、进度和验收。六版明细仍由 [pages.json](../edition-split/inventory/pages.json) 维护，不在这里复制整张表。
