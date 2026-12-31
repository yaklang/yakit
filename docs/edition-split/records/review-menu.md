# DEV-01 菜单与标签复核

[返回任务卡](../tasks/00-前期准备/DEV-01-六版页面盘点.md#还要核对什么) · [启动与工作区清单](../inventory/index.html#startup)

## K01 自定义菜单

> 2026-12-24 [范围更新](../tasks/00-前期准备/DEV-01-六版页面盘点.md#q03q05-增量复核)。K01 升级后隐藏本版不再支持的旧菜单项，保留原配置。Yakit 企业版包括 [Q01 的三个审计工具](../tasks/00-前期准备/DEV-01-六版页面盘点.md#scope-14-增量复核)。下文保留原始源码复核记录。

**已确认**　基线 `3000410f7`。判断用户能否从当前界面打开 `CustomizeMenu`，以及打开后能改什么。

| 发行版 | 入口 | 编辑范围 |
| --- | --- | --- |
| yakit | 经典、扫描模式进入「插件」，展开「常用插件」右侧下拉，点「自定义…」。安全专家模式直接从「常用插件」进入 | 常用插件及分组，不能添加系统功能 |
| yakitEE | 菜单右侧「自定义」→「编辑菜单」 | 当前专家或扫描模式的系统功能、插件及分组 |
| yakitSE | 没有编辑入口，管理员可见的插件菜单也不提供此按钮 | 无 |
| irify | 一级菜单只有代码审计和数据库，没有常用插件编辑入口 | 无 |
| irifyEE | 不显示「自定义」下拉 | 无 |
| memfit | 有「插件」分组，但没有常用插件编辑入口 | 无 |

已保留 yakit 和 yakitEE 两个已核实格，补充各自的编辑范围。其余 4 格已补录为「行为已核实」，注明没有正常入口。

### 入口依据

1. A4 中，[MainOperator](../../../app/renderer/src/main/src/pages/MainOperator.tsx)挂载 `edition.Workspace`，[各版自行选择菜单和传参](../draft-v4.md#34-按版本装配菜单与内容区--a4)。仅找到两个发送 `open-customize-menu` 的入口，均通过[主进程转发](../../../app/main/handlers/communication.js#L53)、[工作台接收](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L309)后[显示编辑器](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L510)。共用监听器本身不能证明入口可达。
2. **PublicMenu**。[Yakit 经典模式](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1428)和[扫描模式](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1587)有「插件」分组，[安全专家模式](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L425)直接提供常用插件。两种布局都可以从[下拉中的自定义按钮](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuPlugin.tsx#L346)[打开编辑器](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuPlugin.tsx#L75)。[IRify 社区版菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1263)没有「插件」分组。[Memfit 虽有此分组](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1326)，但[渲染条件](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L497)明确排除 Memfit。
3. **HeardMenu**。[简易版固定菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)随角色变化，但[右侧分支](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)始终排除简易版，内层再排除 IRify 企业版。只有 yakitEE 能点[编辑菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L767)并[发出打开事件](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L561)。

### 保存效果与拆版影响

> **[A4 增量复核](../tasks/A4-按版本装配菜单与内容区/开发.md#废弃菜单精确匹配)**　企业菜单、公共菜单和编辑器按完整名称过滤废弃项。复测时核对改名和排序，确认切换模式后有效项仍在原位。

- [编辑器初始化](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L158)区分公共常用插件和企业菜单模式。[候选区](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L971)只为企业版提供系统功能与插件切换。点击「完成」通过校验后，[按模式替换导航数据](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L441)，再由[主进程通知](../../../app/main/handlers/communication.js#L6)刷新 [Yakit 常用插件](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L145)或[企业版当前模式菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L192)。
- **旧导航与编辑入口分开判断**。irifyEE 仍会监听菜单刷新，[插件下载](../../../app/renderer/src/main/src/pages/plugins/utils.ts#L457)等操作可能触发读取历史配置。这不代表能打开编辑器。保留[旧导航回归要求](product-questions.md#q03q05-复核)及已确认的产品范围，企业版自定义菜单不能作为恢复已排除页面的依据。

### 验证与回归

提取源码中的发行版分流、菜单生成和按钮条件，六版各输入三种菜单模式，共 18 组判断通过。模式参数用于验证分支，不代表每版都可切换三种模式。6 组命中入口的模拟另核对打开事件、保存模式和刷新通知，导航数据与 IPC 使用模拟对象。5 个相关测试文件共 80 项通过，工作台测试有 React `act` 警告。

未启动客户端或改写真实导航。实机回归应核对 Yakit 三种布局、企业版两种菜单模式分别保存后重进，以及简易版管理员、Memfit 插件分组、两个 IRify 版本均没有编辑入口。

## K02 菜单显示与隐藏

**已确认**　基线 `3000410f7`。清单中的 `toggleMenuVisibility` 控制整栏显隐。折叠二级菜单后，一级菜单仍然可用。

| 发行版 | 隐藏整栏 | 如何收起和恢复 | 未保存偏好时 |
| --- | --- | --- | --- |
| yakit、irify、memfit | 支持 | 顶栏「菜单」可双向切换。菜单右侧按钮也能隐藏整栏，隐藏后从顶栏恢复 | 窗口宽度大于 1300 且高度大于 860 像素才显示 |
| yakitEE、yakitSE、irifyEE | 无正常入口 | 右侧按钮只折叠或展开二级菜单。折叠后仍能悬停一级菜单查看子项 | 二级菜单默认展开，不按上述宽高判断 |

已保留前 3 格并补充恢复方式。其余 3 格已补录为「行为已核实」，注明不支持整栏隐藏、可折叠二级菜单。

### 入口与偏好

- **公共菜单**。[引擎连接后](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1709)，[社区系三版](../../../app/renderer/src/main/src/utils/envfile.tsx#L71)读取 `menu-visible`。[顶栏开关](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1838)在项目管理界面不显示，读取中禁用。macOS [直接渲染](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1898)，Windows 和 Linux [通过 FuncDomain](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1985) [显示同一开关](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L471)。[菜单右侧](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L561)只负责隐藏。
- **默认值**。[已保存的 true 或 false 优先](../../../app/renderer/src/main/src/store/menuHeight.ts#L19)。无有效值时按[窗口内部宽高](../../../app/renderer/src/main/src/store/menuHeight.ts#L12)判断，任一维刚好等于阈值也隐藏。只在初始化时判断，单纯缩放窗口不会自动切换。[切换后先更新界面再保存](../../../app/renderer/src/main/src/store/menuHeight.ts#L60)，保存失败会提示，当前显示状态不回滚。
- **企业系菜单**。A4 起，HeardMenu 通过 [useMenuExpand](../../../app/renderer/src/main/src/pages/layout/HeardMenu/useMenuExpand.ts) 读取 `menu-expand`，用户切换时保存。读取失败时默认展开，保存失败时保留当前选择，仍可继续切换。见[读写失败测试](../../../app/renderer/src/main/src/pages/layout/HeardMenu/__test__/useMenuExpand.test.ts)。[展开和折叠按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L813)位于简易版和 IRify 版自定义入口限制之外。折叠后保留[一级菜单及悬停入口](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L943)。[两个偏好键](../../../app/renderer/src/main/src/yakitGV.ts#L142)分别通过[引擎读写](../../../app/renderer/src/main/src/utils/kv.tsx#L11)，在同一引擎能读回原值时恢复。首次引导的[本地已读标记](../../../app/renderer/src/main/src/components/layout/menuVisibilityGuide/MenuVisibilityGuide.tsx#L60)不决定显隐。

### 拆版影响与验证

[共用布局](../../../app/renderer/src/main/src/editions/DefaultWorkspaceLayout.tsx)用 `hidden` 控制菜单容器，保留菜单实例和页面内容。企业版测试中[直接改状态](../../../app/renderer/src/main/src/pages/__test__/MainOperator.test.tsx#L255)能隐藏容器，不能证明用户有此入口。改动后回归顶栏恢复、阈值边界、重新连接、二级菜单悬停、[K01 自定义菜单](#k01-自定义菜单)及当前标签内容。

提取版本判断、菜单状态与按钮逻辑，模拟引擎读写。六版各测 6 组窗口尺寸和缓存组合，共 36 组通过，均核对了切换与重新初始化。6 个相关测试文件共 126 项通过，部分有 React `act` 等测试环境警告。未启动客户端，未验证实际引擎持久化。

## K03 新建标签

**已确认**　基线 `3000410f7`。本项只看工作台一级标签栏的「+」页面搜索入口（`FirstTabRouteMenu`）。点击「+」先弹出列表，选中后按页面规则打开或定位已有标签。

> **[A4 增量复核](../tasks/A4-按版本装配菜单与内容区/开发.md#六版构建与产物复核)**　[#4645](https://github.com/yaklang/yakit/pull/4645) 给 Memfit 工具栏和标签栏「+」增加了 WebFuzzer。现在「+」默认可搜 15 项，开启 Coding Agent 后共 16 项。下表保留原复核结果。

| 发行版 | 「+」入口 | 复核时可搜索的选项 |
| --- | --- | --- |
| yakit | 有 | 经典、安全专家各 29 项，扫描 23 项。均含字典、代理、热加载管理、Yak Runner 和靶场 |
| irify | 有 | 8 项，来自代码审计和数据库分组，无额外项 |
| memfit | 有 | 默认 14 项，来自 AI、插件、数据库分组，另加 Yak Runner。按 [SCOPE-24 增量复核](../tasks/00-前期准备/DEV-01-六版页面盘点.md#工作树入口复核)，开启 Coding Agent 后增加工作树，共 15 项 |
| yakitEE、yakitSE、irifyEE | 无 | 仍可通过各版本原有的菜单等入口打开页面 |

已保留前 3 格并补充隐藏菜单后的行为。其余 3 格已补录为「行为已核实」，注明没有一级标签栏「+」搜索入口。数量按搜索选项统计，资源管理的三个页签分别列出，不能直接当成独立页面数。

### 从加号到页面

1. [工作台初始化完成](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4324)后，[标签栏](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)仅对[社区系三版](../../../app/renderer/src/main/src/utils/envfile.tsx#L71)渲染「+」。[标签与内容区](../../../app/renderer/src/main/src/editions/DefaultWorkspaceLayout.tsx)在菜单容器外，[K02 隐藏整栏](#k02-菜单显示与隐藏)后仍可使用「+」。未找到企业系打开同一搜索面板的其他入口。
2. [候选列表](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/FirstTabRouteMenu.tsx#L24)取自当前版本的内置菜单，排除[单插件执行项](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L10)，再[追加特定页面](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L55)。[安全专家模式沿用经典列表](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/FirstTabRouteMenu.tsx#L22)，扫描模式少了[反连分组](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1443)的 6 项。资源管理和靶场的辅助判断包含 yakitEE，但外层已排除企业系，不能据此判为可用。
3. [按当前语言的显示名搜索](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L70)，忽略首尾空格和大小写。[选中选项](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/FirstTabRouteMenu.tsx#L30)后关闭列表，通过 [menuOpenPage](../../../app/renderer/src/main/src/pages/layout/publicMenu/openMenuRoute.ts#L6)进入[页面打开逻辑](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2767)。已打开的单实例页面会切回原标签，支持多开的页面按自身规则处理。Memfit 的 AI 会话走[欢迎页分支](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2720)。

### 拆版影响与验证

修改 [getPublicRouteMenu](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1263) 或额外选项时，同步检查菜单与标签栏搜索。回归 Yakit 三种模式和资源管理页签选择、IRify 不追加 [Yak Runner](review-ab.md#b02-复核记录)、Memfit 有 Yak Runner 但没有 [Codec 独立页](review-ab.md#b01-复核记录)，以及三个企业系版本不出现此按钮。K01 的自定义分组不会扩充该列表。

**原基线验证**　离线提取版本判断、路由表、搜索与点击分支，六版各输入三种模式，共 18 组。模式参数仅用于验证分支。对有入口的组合逐项模拟搜索和选择，共 147 次，含跨模式重复项。候选路由均符合当时的清单。此次未包含后来新增的[工作树入口](../tasks/00-前期准备/DEV-01-六版页面盘点.md#工作树入口复核)。另验证三个有入口的版本再次选择已打开的报告页时定位原标签。5 个相关测试文件共 208 项通过，包含[菜单隐藏时保留加号及搜索状态](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/__test__/MainOperatorContent.test.tsx#L794)。未启动客户端，未实机逐页打开。

## K04 菜单栏资源导入

**已确认**　基线 `3000410f7`。本项只看工作台菜单栏的[「导入插件/流量」按钮](../../../app/renderer/src/main/src/locales/zh/yakitUi.json#L35)。按 [K02](#k02-菜单显示与隐藏) 隐藏整栏后，需先恢复菜单。插件中心等页面内的导入入口另计。

| 版本 | 确认结果 | 原因 |
| --- | --- | --- |
| yakit、memfit | 有 | [PublicMenu](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L469) 加载 ExtraMenu，两版都通过按钮判断。安全专家模式不影响这个按钮。 |
| yakitEE | 有 | [HeardMenu](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733) 加载 ExtraMenu，企业版通过按钮判断。 |
| yakitSE | 无 | [isYakit()](../../../app/renderer/src/main/src/utils/envfile.tsx#L135) 包含简易版，但 HeardMenu 在上一级就排除了简易版，管理员也没有这个入口。 |
| irify、irifyEE | 无 | [社区版工作区](../../../app/renderer/src/main/src/editions/PublicWorkspace.tsx)加载 PublicMenu，[企业版工作区](../../../app/renderer/src/main/src/editions/EnterpriseWorkspace.tsx)加载 HeardMenu。两版都能加载 ExtraMenu，都不满足[按钮显示条件](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L155) `isYakit() \|\| isMemfit()`。 |

### 点开后能导入什么

三个有入口的版本使用[同一份菜单](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L118)，共三类、六个可选项。清单标识 `ImportLocalPlugin` 只对应第一类的弹窗。

| 类别 | 操作与去向 |
| --- | --- |
| 插件 | [本地插件、插件 ID、线上 Nuclei、本地 Nuclei](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L45) 打开同一弹窗，按所选模式导入。成功回调请求打开插件中心的[本地插件列表并刷新](../../../app/renderer/src/main/src/pages/mitm/MITMPage.tsx#L1282)，[插件 ID](../../../app/renderer/src/main/src/pages/mitm/MITMPage.tsx#L1455) 单独发送同一请求。 |
| 分享数据 | [ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L106) 按返回的模块分发。普通分享可转到 Web Fuzzer 或 HTTP History。两种 MITM 格式还依赖[流量提取成功](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L142)，服务端是否仍返回这些格式未验证。 |
| HAR 流量 | [单选文件](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L69)，路径须以小写 `.har` 结尾。[进度组件](../../../app/renderer/src/main/src/components/HTTPFlowTable/components/importExportProgress.tsx#L44) 根据最后一条进度是否等于 1 判断完成。只有完成时才[打开 HTTP History](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L205) 并通知[历史列表刷新](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L568)，提前关闭不跳转。 |

### 拆版影响与验证

Memfit 仍需要[从 MITMPage 加载的插件导入组件](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L11)。拆除独立 MITM 页面时须保留该组件，并回归四种插件导入。分享入口与 Web Fuzzer 共用，需分别验证普通分享和旧格式的版本限制。沿用 [H11、H13 的判定](review-h.md#h11h14-二次复核)，H11 六版均排除，H13 仅 yakit、yakitEE 计入 V2 目标页。Memfit 有导入按钮，仍需防止旧分享绕过产品限制。

离线提取父级版本判断和 ExtraMenu 源码，六版分别传入两种专家模式标志，验证按钮可见性、六个选项的点击分支和 HAR 完成与未完成时的事件。模式标志只用来验证条件。另有 5 个相关测试文件共 50 项通过。未启动客户端，未连接真实服务或导入文件。
