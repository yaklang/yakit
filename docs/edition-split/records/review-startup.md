# DEV-01 启动与提示复核

> 本文保留原验收依据。2026-12-24 [SCOPE-10](../tasks/DEV-01.md#scope-10-增量复核) 和 [SCOPE-14](../tasks/DEV-01.md#scope-14-增量复核) 更新了审计页、SSA 风险详情、独立 AI 会话及旧项目迁移的范围。[SCOPE-15](../tasks/DEV-01.md#scope-15-增量复核) 已确认两版 Yakit 去掉独立 AI 会话，保留各功能内嵌 AI。

[返回任务卡](../tasks/DEV-01.md#还要核对什么) · [启动与工作区清单](../inventory/index.html#startup)

## J01 企业授权激活

**已确认** · [知识条目](../../knowledge-base/edition-split/startup.md#企业授权激活)　基线 `3000410f7`。只判断主窗口连接引擎后是否显示 [企业激活页 LicensePage](../../../app/renderer/src/main/src/pages/LicensePage.tsx#L22)。[F05 头像菜单中的 License 管理](../../knowledge-base/edition-split/views.md#账号菜单license管理)单独判定。

| 发行版 | 正常启动时的表现 | 清单处理 |
| --- | --- | --- |
| yakit、irify、memfit | 不进入企业授权流程，不显示激活页 | 已补录 3 格为「行为已核实」，注明不显示 |
| yakitEE、yakitSE、irifyEE | 正式环境启用校验时，未保存授权或授权校验失败会显示激活页。校验通过则继续后续流程 | 已保留 3 格并补充触发条件 |

### 判断依据

1. [主窗口](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L327)使用 UILayout。[版本判断](../../../app/renderer/src/main/src/utils/envfile.tsx#L79)排除两个社区版和 Memfit。[初始状态](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L964)与[引擎连接后的分支](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L2047)决定是否挂载 EnterpriseJudgeLogin。
2. [激活状态](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L27)、[授权缓存](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L62)和[校验结果](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L73)决定[是否显示 LicensePage](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L108)。开发环境与未启用校验的构建不能代表正常发布行为。进入该页后还要[取得请求码](../../../app/renderer/src/main/src/pages/LicensePage.tsx#L43)才能显示表单。
3. [退出后重新判断的监听器](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L967)没有版本判断，但[主进程](../../../app/main/handlers/userInfo.js#L357)仅在收到企业标记时发送事件。当前[退出调用](../../../app/renderer/src/main/src/utils/login.tsx#L66)与[预加载接口](../../../app/main/preload.js#L66)均未传该标记。[测试手动传参](../../../app/main/handlers/__test__/userInfo.test.js#L117)不能证明另三版用户有此入口。

### 验证与回归

离线提取当前版本判断和界面分支，模拟六版各五种状态（无缓存、校验失败、校验通过、开发环境、未启用校验），30 组结果符合上表。布局、版本工具和用户状态三个现有测试文件共 84 项通过。未启动客户端，未调用真实授权服务。

若修改版本判断、启动分流或退出事件，回归六版首次启动与退出后的页面，区分激活页、加载状态及头像菜单管理页。

## J02 企业域配置与登录

**已确认** · [知识条目](../../knowledge-base/edition-split/startup.md#企业域配置与登录)　基线 `3000410f7`。只判断主窗口连接引擎后，是否会显示要求填写企业域地址、账号和密码的 [ConfigPrivateDomain](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L294)。

| 发行版 | 正常启动时的表现 | 清单处理 |
| --- | --- | --- |
| yakit、irify、memfit | 不显示企业域登录表单。设置中能编辑私有域地址，不能据此认定有企业登录入口 | 已补录 3 格为「行为已核实」，注明启动时不显示 |
| yakitEE、yakitSE、irifyEE | 手动激活成功后显示表单。缓存授权有效时，主进程未登录则显示，已登录则直接继续 | 已保留 3 格并补充触发条件 |

### 哪些情况下会看到表单

1. [版本判断](../../../app/renderer/src/main/src/utils/envfile.tsx#L79)和[主窗口分流](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L2049)与 [J01](#j01-企业授权激活) 相同。正式环境启用校验时，无授权缓存或校验失败先显示激活页。[手动激活成功](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L80)后直接进入[企业登录表单](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110)。
2. 只有缓存授权校验通过才会[查询当前登录状态](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L38)。[主进程返回内存中的用户信息](../../../app/main/handlers/userInfo.js#L333)，[初始状态为未登录](../../../app/main/state.js#L4)。[启动时按令牌恢复账号](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L174)只用于社区系。企业版完全退出再启动时，即使[回填了上次的地址和账号](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L217)，仍需登录。
3. 企业表单[保存配置](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L156)后，通过[地址更新通知](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L205)触发登录。[企业登录成功](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L112)后关闭启动登录页。

### 容易混淆的入口与回归

- [工作台账号登录](../../../app/renderer/src/main/src/pages/Login.tsx#L81)是另一个入口。三个企业系版本复用同一表单，其余三版走 [GitHub 或微信](../../../app/renderer/src/main/src/pages/Login.tsx#L115)。[通用设置中的插件源](../../../app/renderer/src/main/src/pages/settings/settingsContent/general/GeneralSettings.tsx#L272)有独立的私有域地址输入框。两处都不计入 J02。
- 修改启动判断时，回归首次激活、完全退出后重启、同一主进程已登录时重新进入。修改共用表单或地址默认值时，同时回归工作台登录和设置中的地址回填。

离线模拟六版各五种状态（无授权缓存、校验失败、手动激活成功、缓存授权有效且未登录、缓存授权有效且已登录），30 组结果符合上表。企业表单、私有域默认值、通用设置与版本工具的 42 项现有测试通过。未启动客户端，未对接真实授权或登录服务。

## J03 插件下载提示

**已确认** · [知识条目](../../knowledge-base/edition-split/startup.md#插件下载提示)　基线 `3000410f7`。本项只看进入工作台后自动弹出的「导入插件」窗口（`DownloadAllPlugin`）。

| 发行版 | 工作台挂载时的表现 | 清单处理 |
| --- | --- | --- |
| yakitSE | 指定六类插件的查询结果为空时弹窗。有匹配项就不弹 | 已保留 1 格并明确筛选范围与下载条件 |
| yakit、yakitEE、irify、irifyEE、memfit | 不触发这个自动弹窗 | 已补录 5 格为「行为已核实」，注明不自动弹窗 |

### 弹窗和下载分两步

1. [工作台内容挂载](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L495)时，只有 [yakitSE](../../../app/renderer/src/main/src/utils/envfile.tsx#L63) 进入[这段初始化逻辑](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2977)。它先请求打开安全检测，再单独查询插件，不等标签打开成功。[H01 首次未自动打开安全检测](../../knowledge-base/edition-split/startup.md#simpledetect-自动打开)的实测结论保持不变。工作台重新挂载会再查，普通切换标签不会重新触发该逻辑。
2. [QueryYakScript](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2982) 查 `yak`、`mitm`、`codec`、`context-menu`、`packet-hack`、`port-scan` 六类插件。[主进程转发查询](../../../app/main/handlers/manageYakScript.js#L17)，只有返回的 [Data 长度为 0](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2989) 才弹窗。查询失败不等于结果为空。
3. 弹窗本身不检查登录，也不自动下载。点击[一键导入](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L1027)后，[未登录只提示先登录，已登录才请求下载](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L980)。

### 与状态栏的区别和拆版影响

- [全局状态栏](../../../app/renderer/src/main/src/components/layout/GlobalState.tsx#L171)另查插件总量，简易版少于 100 个时按无插件提示。这里的[一键下载](../../../app/renderer/src/main/src/components/layout/GlobalState.tsx#L921)使用[另一组件](../../../app/renderer/src/main/src/components/layout/GlobalState.tsx#L1413)。例如简易版有 1 个匹配插件且总数不足 100 时，状态栏可提示，J03 不弹窗。
- [工作台从 SimpleDetect 模块加载弹窗](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L95)。按[讨论稿](../archive/draft-v2.md)中的 SimpleDetect 条目拆分安全检测时需同时检查这处依赖。六版运行时是否弹窗和构建产物是否包含该模块要分别验证。

### 验证范围

提取当前版本判断、挂载逻辑和弹窗组件做离线模拟。六版分别组合 0、1、20 条返回记录与登录、未登录两种状态，共 36 组通过。工作台、全局状态与版本工具的 185 项现有测试通过。未启动客户端或真实下载插件。

**实机待验证**　简易版引擎可能自带插件，首次安装不保证查询为空。回归时分别用查询为空、仅有少量匹配插件的环境，检查弹窗、状态栏提示和点击导入后的登录判断。

## J04 AI 工作台外壳

**已确认** · [知识条目](../../knowledge-base/edition-split/startup.md#ai-工作台外壳)　基线 `3000410f7`。本项看进入项目后，整个工作区左侧是否提供 Memfit 的 AI 侧栏（`MemfitWorkspace`）。侧栏收起时仍算有这层布局。

| 发行版 | 工作区布局 | 清单处理 |
| --- | --- | --- |
| memfit | 左侧提供可展开、收起的 AI 侧栏，右侧保留主工作区。空间不足时侧栏改用浮层模式 | 已保留 1 格并补充收起与浮层状态 |
| yakit、yakitEE、irify、irifyEE、yakitSE | 直接显示主工作区，不挂载 Memfit 的 AI 侧栏 | 已补录 5 格为「行为已核实」，注明没有这层布局 |

### 如何判断

1. [主窗口](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L327)进入[工作区分支](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L2063)后，[MainOperator](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L495)创建共享主内容。[版本映射](../../../app/renderer/src/main/src/utils/envfile.tsx#L193)和 [isMemfit](../../../app/renderer/src/main/src/utils/envfile.tsx#L107) 决定[是否在外层挂载 MemfitWorkspace](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L545)。切换右侧页面不改变这个条件。
2. [左侧 AIAgentSideList 与右侧主内容](../../../app/renderer/src/main/src/pages/MemfitWorkspace/MemfitWorkspace.tsx#L127)同时保留。左侧[默认选中工作区](../../../app/renderer/src/main/src/pages/ai-agent/AIAgentSideList.tsx#L23)，可切换到[定时任务、MCP 或浏览器](../../../app/renderer/src/main/src/pages/ai-agent/AIAgentSideList.tsx#L73)。收起后[仍保留标签栏](../../../app/renderer/src/main/src/pages/ai-agent/AIAgentSideList.tsx#L103)。因此不能只看有没有展开的会话列表。
3. [分栏模式会读取展开偏好](../../../app/renderer/src/main/src/pages/MemfitWorkspace/MemfitWorkspace.tsx#L44)，未保存时默认展开。[可用宽度不足](../../../app/renderer/src/main/src/pages/MemfitWorkspace/MemfitWorkspace.tsx#L75)时切换为浮层模式，浮层开关不改写分栏偏好。[开启自动隐藏后](../../../app/renderer/src/main/src/pages/MemfitWorkspace/MemfitWorkspace.tsx#L132)，左键点击右侧内容会收起侧栏。

### 与已有结论的关系

- [C09 AI 会话页](../../knowledge-base/edition-split/ai-resources.md#简易版-ai-agent)按[独立路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1092)判断。yakit、yakitEE、irify、irifyEE 可打开会话页，却没有 J04 侧栏。yakitSE 两者均不可达。Memfit 两者都有。[默认固定标签](../../../app/renderer/src/main/src/routes/newRoute.tsx#L671)另行判断。
- [MainOperator 静态导入外壳](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L31)。其他五版运行时不渲染，不能据此断定打包时已排除相关模块。拆分时需检查导入关系和构建产物，保留其他版本已确认的 AI 会话入口。

### 验证与回归

提取源码中的版本判断、布局分支和 MemfitWorkspace，模拟宽度、偏好存储及子组件。六版各测宽屏默认、宽屏记住收起、窄屏浮层、窄屏自动隐藏，共 24 组通过。另有工作台、侧栏导航、会话、自动隐藏和版本判断相关的 58 项现有测试通过。部分用例有 React `act` 警告。未启动客户端或验证打包产物。

改动时回归 Memfit 展开、收起、切换侧栏标签及宽窄屏切换，检查右侧页面状态是否保留。其余五版检查不出现该侧栏，并按 C09 回归会话页。

## J05 项目数据迁移

**已确认** · [知识条目](../../knowledge-base/edition-split/startup.md#项目数据迁移)　基线 `3000410f7`。本项指旧 SSA 编译数据的迁移。清单按「进入工作台时是否自动提示」判定，同时注明手动入口。这里只核对前端入口和请求，不判定引擎迁移结果。

| 发行版 | 进入工作台自动提示 | 手动入口 |
| --- | --- | --- |
| irify、irifyEE | 查到未关联项目的旧数据时提示，确认后才发起迁移 | SSA 项目编译历史、审计项目管理 |
| yakitEE | 不提示 | SSA 项目编译历史、审计项目管理 |
| yakit、memfit | 不提示 | SSA 项目编译历史 |
| yakitSE | 不提示 | 当前未找到正常入口 |

已保留两个 IRify 版本的条件提示，补录其余 4 格为「行为已核实」，注明不自动提示。除简易版外的五版共用迁移窗口，拆版时需保留各自的入口。

### 自动提示与实际迁移

1. [工作台挂载](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L478)时，只有[两个 IRify 版本](../../../app/renderer/src/main/src/utils/envfile.tsx#L94)调用 [QuerySSAPrograms](../../../app/renderer/src/main/src/pages/yakRunnerScanHistory/utils.ts#L8)，以 `ProjectIds: [0]` 查询未关联项目的编译记录。只有 [Data 非空](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L487)才显示「迁移数据」。空结果和查询失败都不能触发提示。
2. [取消](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L634)只关闭本次提示。若数据仍在，工作台重新挂载时会再查。[确定](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L639)后才打开[迁移窗口](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L649)。窗口显示时[立即发起 MigrateSSAProject](../../../app/renderer/src/main/src/pages/YakRunnerProjectManager/YakRunnerProjectManager.tsx#L105)，迁移中点击取消会[请求停止](../../../app/renderer/src/main/src/pages/YakRunnerProjectManager/YakRunnerProjectManager.tsx#L113)。
3. [主进程](../../../app/main/handlers/syntaxFlow.js#L378)把迁移和停止请求转给引擎。[迁移请求](../../../app/protos/grpc.proto#L10310)不带列表筛选条件或所选行 ID，不能从当前列表推断实际迁移范围。

### 手动入口与拆版影响

- **顶栏设置 → 试验性功能 → SSA 项目编译历史**。[简易版使用单独菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)，其余五版保留[编译历史菜单项](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1011)，经[点击事件](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1399)打开[编译历史页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1074)。[迁移旧项目数据](../../../app/renderer/src/main/src/pages/ssaCompileHistory/SSACompileHistory.tsx#L397)按钮直接打开[迁移窗口](../../../app/renderer/src/main/src/pages/ssaCompileHistory/SSACompileHistory.tsx#L431)，不要求勾选「仅显示无项目配置」或选中记录。
- **审计项目管理 → 迁移旧项目数据**。按 [C01](../../knowledge-base/edition-split/entry-points.md#审计项目管理页)，yakitEE、irify、irifyEE 可达。[项目管理页](../../../app/renderer/src/main/src/pages/YakRunnerProjectManager/YakRunnerProjectManager.tsx#L43)传入 `pageType="projectManager"` 时才显示[迁移按钮](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L3040)，点击后打开[同一窗口](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L3103)。普通审计抽屉和软件项目列表不计入。
- 两个手动按钮都不经过工作台的旧数据提示。即使用户在 IRify 取消了启动提示，仍可手动发起。拆分时要分别检查 [MainOperator 的动态导入](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L67)、编译历史和审计项目管理对共享组件的依赖。

### 验证与回归

离线提取版本判断、设置菜单、提示按钮及迁移窗口逻辑，模拟查询和 IPC。六版各测空结果、缺少 Data、有记录后取消或确认，共 24 组。按已核实路由另测 8 个版本与手动入口组合，均符合上表。未启动客户端，未操作真实项目或验证迁移结果。

4 个相关测试文件共 97 项。首次运行有 1 个设置菜单用例超时，改为单个工作线程并将单项超时放宽至 20 秒后全部通过，部分用例有 React `act` 警告。后续实机回归应使用测试数据，分别验证无旧数据、有旧数据、取消再进入、手动发起及停止迁移。

## J06 版本更新说明

**已确认** · [知识条目](../../knowledge-base/edition-split/startup.md#版本更新说明)　基线 `3000410f7`。本项只看进入工作台时的 Memfit 三页更新说明（`MemfitWhatsNewModal`）。

| 发行版 | 自动展示 | 手动查看同一套说明 | 清单处理 |
| --- | --- | --- | --- |
| memfit | 达到说明目标版本，且本机尚未确认该版本或更高版本时显示 | 当前未找到入口 | 已保留 1 格并明确版本与确认条件 |
| yakit、yakitEE、yakitSE、irify、irifyEE | 不挂载该弹窗 | 当前未找到入口 | 已补录 5 格为「行为已核实」，注明不显示该弹窗 |

### 什么时候会出现

1. [工作台](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L663)和[弹窗本身](../../../app/renderer/src/main/src/components/layout/whatsNew/MemfitWhatsNewModal.tsx#L20)都要求 [Memfit](../../../app/renderer/src/main/src/utils/envfile.tsx#L107)。[当前配置](../../../app/renderer/src/main/src/components/layout/whatsNew/memfitWhatsNewConfig.ts#L22)已启用，包含 3 页，目标版本为 `1.1.1-1030`。关闭开关或清空内容后不弹。
2. [版本比较](../../../app/renderer/src/main/src/components/layout/whatsNew/memfitWhatsNewConfig.ts#L88)使用[本机客户端版本](../../../app/main/uiOperate/yaklangAndYakit.js#L78)和[本地确认记录](../../../app/renderer/src/main/src/components/layout/whatsNew/MemfitWhatsNewModal.tsx#L25)。低于目标版本不弹。等于或高于目标版本，且无确认记录或记录低于目标时才弹。跳过目标版本直接安装新版也可能看到。版本或缓存读取失败时，本次不弹。
3. [末页「知道了」](../../../app/renderer/src/main/src/pages/KnowledgeBase/compoment/GuideFooter.tsx#L89)会[记录说明的目标版本并关闭](../../../app/renderer/src/main/src/components/layout/whatsNew/MemfitWhatsNewModal.tsx#L45)。例如在 `1.1.1-1031` 上确认这套说明，写入的是 `1.1.1-1030`。记录保留且目标不变时，再次进入或升级客户端都不会重弹。只改文案也不会让已确认的用户重新看到。

### 手动入口与拆版影响

- 原清单引用的 AI 会话标题栏组件 `AIHorizontalScrollCard.tsx` 在当前源码中已不存在。查找弹窗调用方、配置及确认键后，只找到上述自动入口。[软件升级提示中的更新内容](../../../app/renderer/src/main/src/components/layout/update/UpdateYakitAndYaklang.tsx#L224)属于另一个界面，不算手动重开本弹窗。
- [MainOperator 静态导入弹窗](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L65)。拆分时检查其余五版的构建产物是否仍包含说明和图片。[GuideFooter](../../../app/renderer/src/main/src/components/layout/whatsNew/MemfitWhatsNewModal.tsx#L63)也用于[知识库引导](../../../app/renderer/src/main/src/pages/KnowledgeBase/compoment/KnowledgeBaseContent.tsx#L606)，改共用组件时两处都要回归翻页及完成按钮。

### 验证与回归

现有[弹窗测试](../../../app/renderer/src/main/src/components/layout/whatsNew/__test__/MemfitWhatsNewModal.test.tsx#L46)替换了版本配置。另用当前配置和源码分支模拟六版各 9 种状态，共 54 组通过，包括版本高低、确认记录和读取失败。3 个触发展示的场景均验证了翻页、确认写入和重新挂载后不再弹出。若运行时返回[仓库开发版本](../../../package.json#L3) `0.0.0-development`，因低于目标版本也不会弹。

5 个相关测试文件共 59 项通过，工作台测试有 React `act` 警告。未启动客户端，未验证安装包版本、实际缓存落盘或构建产物。
