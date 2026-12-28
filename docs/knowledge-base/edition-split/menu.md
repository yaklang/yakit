# 菜单与标签

来源为 DEV-01 0.7。源码基线为 `3000410f7`，未启动客户端。

## 自定义菜单

[DEV-01 K01](../../edition-split/tasks/DEV-01.md#还要核对什么) · [六版复核记录](../../edition-split/records/review-menu.md#k01-自定义菜单) · [旧导航与拆分约束](inventory.md#拆分实施约束)

- [工作台按版本选择菜单](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L522)。yakit 经典和扫描模式从[插件分组](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L497)展开常用插件，安全专家模式直接打开[常用插件](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L436)，点[自定义](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuPlugin.tsx#L346)仅编辑常用插件及分组。irify 没有插件分组，memfit 虽有该分组但不提供编辑入口。
- yakitEE 使用[自定义 → 编辑菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L767)，可编辑当前专家或扫描模式的[系统功能、插件及分组](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L971)。[简易版和 IRify 企业版](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)没有此入口，简易版管理员也不例外。
- 两处入口都由[主进程转发](../../../app/main/handlers/communication.js#L53)打开同一编辑器。「完成」通过校验后[按模式保存并刷新](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L441)。修改后回归 yakit 三种布局、yakitEE 两种菜单模式的保存及重进，检查其余四版没有编辑入口。irifyEE 仍可能在[刷新时读取旧导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L192)，需单独回归已排除页面。

### 企业菜单读写

**[SCOPE-13 / Q05](../../edition-split/records/product-questions.md#q03q05-复核) 已确认**　升级后隐藏当前版本不支持的旧菜单项，保留原始记录。旧配置不可绕过目标页限制。未指定客户例外或过渡期。

[SCOPE-14 / Q01](../../edition-split/records/product-questions.md#scope-14-复核) 的回归样例可用 Yakit 企业版的审计项目管理、AI 代码审计和 Java 反编译。[系统功能列表](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L151)目前仍读取这三项。拆版后验证三项不能新增或从旧菜单打开，保存其他改动时保留原记录。

源码 `3000410f7` 静态核对，尚未用客户数据验证升级。关联 [PLAN-01 的 v3 兼容建议](../../edition-split/draft-v3.md#企业版升级后保留客户菜单)。

- [HeardMenu 初始化](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L206)按专家模式 `expert` 或扫描模式 `new` 读取 `GetAllNavigationItem`。按 `UserDeleteMenu` 过滤客户删除的默认项，有 `IsImportJSONMenu` 标记时跳过默认项补充。[编辑器](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L169)另行合并，[保存](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L441)会清除当前模式的导入标记。应分别检查展示、进入编辑、保存重进和[恢复默认](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L567)。
- [合并旧数据](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenuType.ts#L112)依赖分组和菜单原名。系统项还用 `Route` 查 `PrivateAllMenus`，缺少页面或图标时可能不进入结果。[自动更新](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L334)和手工保存均会先删除对应模式的导航再写入。调整路由、图标或默认项时，用脱敏旧数据对比[转换前后](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenuType.ts#L277)的原名、别名、排序、路由和插件名，防止展示过滤导致历史数据丢失。

- **升级回归**　Yakit 企业版分别检查专家、扫描模式和 JSON 导入，IRify 企业版检查历史导航刷新。隐藏项不显示灰色占位。刷新或保存其他改动后，检查原记录、分组、别名、顺序和插件仍可还原。该规则只针对当前版本不提供的菜单项，与下面的整栏显隐设置分开验证。

## 菜单显示与隐藏

[DEV-01 K02](../../edition-split/tasks/DEV-01.md#还要核对什么) · [六版复核记录](../../edition-split/records/review-menu.md#k02-菜单显示与隐藏) · [K01 自定义菜单](#自定义菜单)

- yakit、irify、memfit 在工作台用[顶栏「菜单」](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1838)隐藏或恢复整栏。[菜单右侧按钮](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L561)只隐藏。[初始化](../../../app/renderer/src/main/src/store/menuHeight.ts#L12)优先读 `menu-visible`，无有效记录时仅在窗口内部宽度大于 1300 且高度大于 860 像素时显示。单纯缩放不重算。
- yakitEE、yakitSE、irifyEE 无整栏隐藏入口。[工作台](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L385)读取 `menu-expand`，二级菜单默认展开。[右侧按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L813)可折叠或展开，折叠后仍可[悬停一级菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L943)查看子项。
- [两项偏好](../../../app/renderer/src/main/src/yakitGV.ts#L142)分别通过引擎读写。改动后回归宽高边界、顶栏恢复、同一引擎重新连接、折叠后悬停、当前标签内容及自定义菜单入口。

## 新建标签

[DEV-01 K03](../../edition-split/tasks/DEV-01.md#还要核对什么) · [六版复核记录](../../edition-split/records/review-menu.md#k03-新建标签) · [K02 菜单显示与隐藏](#菜单显示与隐藏)

- 仅 yakit、irify、memfit 在[一级标签栏](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)提供「+」搜索入口。隐藏菜单后仍可使用。yakitEE、yakitSE、irifyEE 无此按钮，仍可通过原有入口打开页面。
- [追加选项时按页面去重](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L66)。若菜单已包含 Yak Runner，搜索结果应只出现一次。资源管理的不同页签仍各自保留。
- [列表来自内置菜单](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/FirstTabRouteMenu.tsx#L24)，排除[单插件执行项](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L10)，另有[按版本追加的选项](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L60)。原基线中 yakit 经典与安全专家各 29 项，扫描 23 项，资源管理的三个页签分别计数。irify 有 8 项，memfit 含 Yak Runner 共 14 项。自定义分组不会增加选项。
- **工作树**　仅 Memfit [内置菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1321)列出 `AI_Worktrees`。[AI 分组](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L546)和[「+」搜索](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/FirstTabRouteMenu.tsx#L27)只在开启实验性 Coding Agent 时显示该项。开启后 Memfit 的搜索选项从 15 项增至 16 项。按 [SCOPE-24](ai-resources.md#会话工作树) 保留两版 IRify 和 Memfit 的会话入口。
- [选中后按路由处理](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2767)，已打开的单实例页面会切回原标签。修改菜单或路由时回归搜索、资源管理页签定位、单实例复用、隐藏菜单后的入口，以及 [Memfit 的 Codec 独立页限制](entry-points.md#codec-独立页与菜单内工具)和 [Yak Runner 版本范围](entry-points.md#yak-runner-独立页)。

### Memfit 的 WebFuzzer 入口

Memfit [顶栏](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1724)的 WebFuzzer 位于「导入插件/流量」和 Yak Runner 之间。两款工具由 [OrdinaryMenu](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L304) 渲染为同款按钮，[WEB 文件图标](../../../app/renderer/src/main/src/pages/layout/publicMenu/memfitMenuIcon.tsx#L449)为 16×16，颜色随按钮状态变化。[「+」菜单](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L60)在 Yak Runner 前显示纯文字 WebFuzzer。两处都打开 `HTTPFuzzer`，隐藏顶栏后仍可通过「+」搜索。其他版本的入口和 [SCOPE-03](entry-points.md#web-fuzzer-产品范围与联动scope-03) 范围不变。

基于 `ca8237490` 的本地改动。Vitest 覆盖顶栏按钮顺序、点击跳转和搜索去重。待六版清单维护者在合入后复核 Memfit 的 `HTTPFuzzer` 入口及 K03 选项数，完整基线不变。

## 菜单栏资源导入

[DEV-01 K04](../../edition-split/tasks/DEV-01.md#还要核对什么) · [六版复核记录](../../edition-split/records/review-menu.md#k04-菜单栏资源导入) · [分享导入与工作区分发](entry-points.md#分享导入与工作区分发)

- 仅 yakit、yakitEE、memfit 在菜单栏提供「导入插件/流量」。隐藏整栏后先恢复菜单。简易版被 HeardMenu 排除，两版 IRify 被 ExtraMenu 的按钮条件排除。其他页面的导入入口单独核对。
- 四种插件导入共用 MITMPage 中的 ImportLocalPlugin。拆除 Memfit 独立 MITM 页面时保留该组件，回归本地插件、插件 ID、线上及本地 Nuclei 导入后打开和刷新本地插件列表。
- 分享按返回类型分发，回归顶栏和 Web Fuzzer 共用的 ShareImport。按 [SCOPE-18](entry-points.md#分享导入与工作区分发) 六版禁止 H11 打开 V1，H13 仅两版 Yakit 可打开 V2。按 SCOPE-19，收到不支持的 MITM 分享时先提示，不导入流量、不跳转。Memfit 保留通用导入。
- HAR 单文件导入需先监听进度，再调用 ImportHTTPFlowStream。仅在最后进度为 1 时打开 HTTP History 并刷新，回归错误后缀、调用失败、提前关闭和完成时已有历史标签的情况。
