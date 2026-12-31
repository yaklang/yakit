# DEV-01 D、F 组 · 端口、网站树与账号

[返回任务卡](../tasks/00-前期准备/DEV-01-六版页面盘点.md#逐项清单) · [页面清单](../inventory/index.html) · [公共决策](decisions.md#产品范围决策)

D01～D03、F01～F08。Memfit 的弱口令检测独立页以 [D03（SCOPE-09）](#d03-复核记录) 为准，资产菜单以 [Q06（SCOPE-20）](product-questions.md#q06-资产操作复核) 为准。

下文记录当时的判断和依据。最新结果看[交付检查](../tasks/00-前期准备/DEV-01-六版页面盘点.md#交付检查)，范围以公共决策为准。当时查了多少处引用、还有多少项待查，见[历史统计](../archive/step-0.md#逐项复核时的统计)。

> **菜单入口说明**　原盘点基线 `3000410f7` 中，`MainOperator.tsx` 直接选择 `PublicMenu` 或 `HeardMenu`。下文指向 `editions/*/index.ts` 的链接由 [A4](../tasks/A4-按版本装配菜单与内容区/开发.md#工作区自行装配菜单) 补充。各版现在先选择工作区，再由工作区装配菜单。原盘点结论不变。

[D/F 复查](#df-二次复核) · [D01](#d01-复核记录) · [D02](#d02-复核记录) · [D03](#d03-复核记录) · [F01](#f01-复核记录) · [F02](#f02-复核记录) · [F03](#f03-复核记录) · [F04](#f04-复核记录) · [F05](#f05-复核记录) · [F06](#f06-复核记录) · [F07](#f07-复核记录) · [F08](#f08-复核记录)

### D/F 二次复核

> 下表 P1-1 的旧导航处理方式已由 [SCOPE-13](product-questions.md#q03q05-复核) 确认。IRify 企业版刷新旧导航后应隐藏受限项，保留原始配置。回归方法见[企业菜单读写](review-menu.md#保存效果与拆版影响)。

基线 `3000410f7`。D/F 二次复核时保留原矩阵。后续 [SCOPE-09](#d03-复核记录) 仅调整 Memfit 的 D03。 四点补入拆分实施约束。页面盘点可继续，实际裁剪前先处理这些约束。未启动客户端，未用实际账号联调。

| 编号 | 约束 | 依据 | 对现有判定的影响 |
| --- | --- | --- | --- |
| P1-1 | irifyEE 历史导航仍有兼容风险。拆分前要明确旧导航处理策略。 | 启动时 [IRify 直接使用内置专家菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L156)。顶栏[刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1025)会走 [refreshMainMenu](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1428) 和 [change-main-menu](../../../app/main/handlers/communication.js#L6)。[插件下载](../../../app/renderer/src/main/src/pages/plugins/utils.ts#L457)也会刷新。随后 [init](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L192) 读取数据库导航，[PrivateAllMenus](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenuType.ts#L235) 还原页面。`DB_Ports`、`Mod_ScanPort`、`Mod_Brute` 仍在 [PrivateAllMenus](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2020)。企业废弃二级菜单不含这三项。IRify 社区版走 [PublicMenu](../../../app/renderer/src/main/src/editions/irify/index.ts)，已保存导航[只更新常用插件](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L159)。 | D01～D03 的 irifyEE 不可达结论保持。不可达不能单独作为删除依据。 |
| P1-2 | 移除路由不等于能移除整个模块。应先分离公共组件和配置。 | [PortTable](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L14) 从 `PortAssetPage` 导入公共组件。该表还挂在[插件结果 port 标签](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L42)。[SimpleDetect](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L23) 直接从 `NewPortScan` 导入默认配置。简易版仍依赖后者。 | D01、D02 的页面不可达结论保持。简易版 SimpleDetect 和可达版本的端口表仍要保留这些模块。 |
| P1-3 | F01～F08 的不可达依赖登录平台和角色，不是版本硬限制。实际裁剪前要明确私有域、旧 token 恢复是否也限制到对应版本。 | [头像菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)按服务端返回的平台和角色选择。[GeneralSettings](../../../app/renderer/src/main/src/pages/settings/settingsContent/general/GeneralSettings.tsx#L175)允许配置私有域，保存后会[退出登录](../../../app/renderer/src/main/src/pages/settings/settingsContent/general/GeneralSettings.tsx#L201)。社区版会[按 token 恢复](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L196) `from_platform`。 | 维持标准登录场景判定。各 F 项已记录的回查条件继续有效。 |
| P1-4 | 不能整文件剔除共享功能。 | [ControlAdminPage](../../../app/renderer/src/main/src/pages/dynamicControl/DynamicControl.tsx#L407) 与发起远程弹窗同在 `DynamicControl.tsx`。[UserMenuModals](../../../app/renderer/src/main/src/components/layout/userMenu/UserMenuModals.tsx#L20) 和 [MainOperator](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L45) 都使用该文件。[OnlineJudgment](../../../app/renderer/src/main/src/pages/plugins/onlineJudgment/OnlineJudgment.tsx#L19) 还被插件商店和笔记页使用。 | F03、F08 的页面不可达结论保持。发起远程、远程控制和公共登录判断应保留。 |

**当时的验证**　盘点生成器只读校验通过。当时有 76 个路由实现、2,253 处源码位置，HTML 与 JSON 一致。未改 `pages.json` 的 D/F 判定。最新统计见 [DEV-01 六版结果](../tasks/00-前期准备/DEV-01-六版页面盘点.md#六版结果)。

### D01 复核记录

按 `3000410f7` 核对 [YakitRoute.DB_Ports 对应的 PortAssetTable](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1010)。本项只判断用户能否打开端口资产页。**本人已确认 irify、irifyEE 在当前正常操作下均不可达。** yakit、yakitEE、yakitSE、memfit 保持可达。本页查看已保存的端口资产。端口扫描 `Mod_ScanPort`、弱口令检测 `Mod_Brute`、旧端口表 `pages/portscan/PortTable` 是另外的页面或组件。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1010) 会直接挂载。展开菜单的端口项只在一级菜单为「数据库」且非 IRify 时渲染。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| irify | [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1264)只有代码审计和数据库；[数据库分组只有报告](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1305) | 不能 | 展开菜单按[一级菜单名](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)渲染，IRify 的[数据库分组只显示报告](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L425)。[额外工具只有 Codec](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1713)。虽有标签栏「+」，搜索目录来自 IRify 菜单，[附加项不含本页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L59)。社区自定义[只编辑常用插件](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L555)。[IRify 首页](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L443)打开的是审计页。[NewHome 在 IRify 渲染 IRifyHome](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)。插件结果页的[端口跳转](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L331)只在结果标签为 [port](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L134) 时出现；本版打不开 SimpleDetect、端口扫描和空间引擎。HTTP History 使用 [WebTree](../../../app/renderer/src/main/src/components/HTTPHistory.tsx#L30)。旧端口表当前界面未挂载。 | 不可达 |
| irifyEE | [IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2224)同样只有代码审计和[数据库报告](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2244) | 不能 | 使用 [HeardMenu](../../../app/renderer/src/main/src/editions/irifyEE/index.ts)，启动时[直接使用内置专家菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L156)，[自定义菜单隐藏](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L736)。额外工具仍只有 Codec。非社区版没有[标签栏加号](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。企业版初始化会[清空标签再写入默认首页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3039)。插件结果页的端口跳转同样依赖 `port` 标签。HTTP History 使用 WebTree。旧端口表当前界面未挂载。 | 不可达 |

**已核实的打开方式（对照）**　社区版可从经典、扫描和安全专家菜单的数据库分组、标签栏搜索进入。企业版 可从专家或扫描菜单的数据库分组、自定义系统功能进入。简易版可从[简易菜单数据库分组](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2471)进入。Memfit 可从[数据库菜单端口](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1341)进入。能产生 `port` 结果标签的版本，插件结果页可点「端口资产管理」打开本页。

**其他路径**　渲染端检索 `DB_Ports`，打开本页的发送方是各版数据库菜单、自定义系统功能，以及插件结果页的端口跳转。基线端口表选中记录后可跳到漏洞检测和弱口令检测。Memfit 拆版时去掉这两个入口。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。社区菜单的已保存导航[只更新常用插件](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L159)。旧端口表的「查看完整数据」走 [open-route-page](../../../app/renderer/src/main/src/pages/portscan/PortTable.tsx#L76)。H08 已确认该组件当前界面未挂载，路径排除。

**irifyEE 限制**　[PrivateAllMenus 仍登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2140)。[插件下载](../../../app/renderer/src/main/src/pages/plugins/utils.ts#L457)和顶栏[刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1025)都会刷新企业菜单，随后 [init](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L192) 会读取已保存导航。当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现。本次按当前可见入口确认不可达。

**验证与后续**　已核对两版菜单、展开菜单、额外工具、标签栏搜索、IRify 首页、默认标签、自定义菜单、插件结果跳转、HTTP History 网站树和旧端口表挂载。未启动客户端。

**范围调整前**　清单已将两版标为不可达，并从待核实清单移除 `DB_Ports`。irifyEE 若因已保存导航露出本页，回查本项。D02 已确认。D03 已确认，见[当前产品范围](#d03-复核记录)。

### D02 复核记录

按 `3000410f7` 核对 [YakitRoute.Mod_ScanPort 对应的 NewPortScan](../../../app/renderer/src/main/src/routes/newRoute.tsx#L963)。本项只判断用户能否打开端口/指纹扫描页。**本人已确认 yakitSE、irify、irifyEE、memfit 在当前正常操作下均不可达。** yakit、yakitEE 保持可达。本页做端口和指纹扫描。简易检测 `SimpleDetect`、端口资产页 `DB_Ports`、弱口令检测 `Mod_Brute` 是另外的页面。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L963) 会直接挂载。展开菜单的 [端口扫描项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L136)只在一级菜单为「安全工具」时渲染。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | [额外工具和自定义菜单被排除](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)。[标签栏加号只供社区版](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。简易菜单没有首页。SimpleDetect 复用扫描参数和[新结果页](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L796)，网站树走 [WebTree](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L414)。简易版端口表右键只有漏洞检测和爆破。 | 不可达 |
| irify | [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1264)只有代码审计和数据库 | 不能 | 展开菜单按[一级菜单名](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)渲染，[端口扫描只在「安全工具」里](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L136)。[额外工具只有 Codec](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1713)。标签栏搜索来自 IRify 菜单，[附加项不含本页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L59)。[IRify 首页](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L443)只打开审计页。顶栏导入资源只对 [Yakit 系和 Memfit](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L155)显示。D01 已确认本版打不开端口资产页。 | 不可达 |
| irifyEE | [IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2224)同样只有代码审计和数据库报告 | 不能 | 启动时[直接使用内置专家菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L156)，[自定义菜单隐藏](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L736)。额外工具仍只有 Codec，也没有标签栏加号。企业版初始化会清空标签再写入默认首页。顶栏导入资源同样不显示。 | 不可达 |
| memfit | [Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)只有 AI、插件和数据库 | 不能 | [额外工具只有 Yak Runner](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1723)。标签栏搜索来自 Memfit 菜单。默认标签是 AI 会话和知识库。展开菜单没有「安全工具」。Memfit 端口表右键同样只有漏洞检测和爆破。插件执行走新结果页和 WebTree。 | 不可达 |

**已核实的打开方式（对照）**　社区版可从经典、扫描、安全专家菜单的安全工具分组、标签栏搜索，以及普通首页快捷操作进入。企业版 可从专家或扫描菜单、自定义系统功能进入。

**旧网站树**　能跳到本页的右键菜单只在旧查看器 [WebsiteTreeViewer](../../../app/renderer/src/main/src/pages/yakitStore/viewers/WebsiteTree.tsx#L477)。它只挂在旧结果组件 [PluginResultUI](../../../app/renderer/src/main/src/pages/yakitStore/viewers/base.tsx#L618)。当前插件执行、SimpleDetect、HTTP History 都用新结果页或 WebTree。`PluginResultUI` 现存宿主是 Nuclei 导入弹窗、BAS 实验室、调试页空间引擎，以及未被引用的 `HackerPlugin`。Nuclei 导入脚本只写日志并更新库。Memfit 能打开 BAS 和调试页，这两处当前前端按日志、进度和端口资产处理。新流量处理遇到 `website-trees` 时只保存网站数据给 WebTree，[不会再挂旧查看器](../../../app/renderer/src/main/src/hook/useHoldGRPCStream/useHoldGRPCStream.ts#L226)。

**其他路径**　`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。`openPage` 收到本路由后会打开本页。H05 已确认旧网站树当前界面未挂载，路径排除。

**irifyEE 限制**　[PrivateAllMenus 仍登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2026)。[插件下载](../../../app/renderer/src/main/src/pages/plugins/utils.ts#L457)和顶栏[刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1025)都会刷新企业菜单，随后 [init](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L192) 会读取已保存导航。当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现。本次按当前可见入口确认不可达。

**验证与后续**　已核对四版菜单、展开菜单、额外工具、标签栏搜索、首页、默认标签、SimpleDetect、端口表、插件结果页、HTTP History、旧网站树宿主和事件发送方。未启动客户端。

**范围调整前**　清单已将四版标为不可达，并从待核实清单移除 `Mod_ScanPort`。irifyEE 若因已保存导航露出本页，回查本项。若 BAS、调试页空间引擎或 Nuclei 导入实际下发 `website-trees`，也须回查本项。D03 已确认。

### D03 复核记录

**SCOPE-09 · 产品确认**　Memfit 不提供弱口令检测独立页。保留端口、域名资产页和共用表格。当前源码的端口表[行右键](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L407)和[批量菜单](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L531)、域名表[下拉菜单](../../../app/renderer/src/main/src/pages/assetViewer/DomainAssetPage.tsx#L358)仍有「发送到爆破」。拆版时需限制这些入口和[工作区跳转](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L970)，避免在 Memfit 打开该页。

**[SCOPE-20 · Q06](product-questions.md#q06-资产操作复核)**　Memfit 的端口行右键、端口批量、域名批量同时去掉“发送到爆破”和“发送到漏洞检测”。保留两张表和 `PoC` 的非资产入口。其他版本按原范围回归。

按 `3000410f7` 核对 [YakitRoute.Mod_Brute 对应的 NewBrute](../../../app/renderer/src/main/src/routes/newRoute.tsx#L970)。**本人已确认 irify、irifyEE 在当前正常操作下均不可达。** yakit、yakitEE、yakitSE 保持可达。本页做弱口令检测。端口扫描 `Mod_ScanPort`、端口资产页 `DB_Ports`、域名资产页 `DB_Domain` 是另外的页面。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L970) 会直接挂载。展开菜单的 [弱口令检测项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L203)只在一级菜单为「安全工具」时渲染。简易版可从端口表右键「发送到爆破」进入。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| irify | [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1264)只有代码审计和数据库 | 不能 | 展开菜单按[一级菜单名](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)渲染，[弱口令检测只在「安全工具」里](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L203)。[额外工具只有 Codec](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1713)。标签栏搜索来自 IRify 菜单，[附加项不含本页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L59)。[IRify 首页](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L443)只打开审计页。D01、B03 已确认本版打不开端口表和域名表，这两处的「发送到爆破」到不了。 | 不可达 |
| irifyEE | [IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2224)同样只有代码审计和数据库报告 | 不能 | 启动时[直接使用内置专家菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L156)，[自定义菜单隐藏](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L736)。额外工具仍只有 Codec，也没有标签栏加号。企业版初始化会清空标签再写入默认首页。D01、B03 同样排除端口表和域名表跳转。 | 不可达 |
| memfit | [端口资产表](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L434)、[域名资产表](../../../app/renderer/src/main/src/pages/assetViewer/DomainAssetPage.tsx#L286) | 当前源码可跳转，产品确认排除 | 两个已核实入口仅从 Memfit 目标范围移除。其他版本按原条件保留。 | 独立页不可达（产品范围） |

**已核实的打开方式（对照）**　社区版可从经典、扫描、安全专家菜单的安全工具分组、标签栏搜索，以及普通首页快捷操作进入。企业版可从专家或扫描菜单、自定义系统功能进入。简易版可从端口资产表右键进入。

**端口结果表**　新端口表的「发送到爆破」在 [PortTable](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L434)。它挂在端口资产页，以及结果标签为 [port](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L134) 时的插件结果页。当前会构造 `port` 标签的只有 [SimpleDetect](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L156)、[NewPortScan](../../../app/renderer/src/main/src/pages/securityTool/newPortScan/NewPortScan.tsx#L344) 和 [SpaceEnginePage](../../../app/renderer/src/main/src/pages/spaceEngine/SpaceEnginePage.tsx#L90)。IRify 打不开这三页。普通插件执行使用[默认结果标签](../../../app/renderer/src/main/src/hook/useHoldGRPCStream/constant.ts#L7)，不含 `port`。IRify 虽可经插件通知进入仓库并执行插件，结果页到不了这张端口表。HTTP History 可经分享导入打开，流量表没有爆破跳转。

**旧网站树和旧端口表**　旧查看器 [WebsiteTreeViewer](../../../app/renderer/src/main/src/pages/yakitStore/viewers/WebsiteTree.tsx#L466) 也能跳到本页，但它只挂在 [PluginResultUI](../../../app/renderer/src/main/src/pages/yakitStore/viewers/base.tsx#L618)。IRify 顶栏导入资源不显示，也打不开 BAS 和调试页。H06、H09 已确认旧网站树和旧端口表当前界面未挂载，对应路径排除。

**其他路径**　`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。`openPage` 收到本路由后会打开本页，当前发送方是端口表、域名表、旧网站树和旧端口表。

**irifyEE 限制**　[PrivateAllMenus 仍登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2020)。[插件下载](../../../app/renderer/src/main/src/pages/plugins/utils.ts#L457)和顶栏[刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1025)都会刷新企业菜单，随后 [init](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L192) 会读取已保存导航。当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现。本次按当前可见入口确认不可达。

**验证与后续**　已核对两版菜单、展开菜单、额外工具、标签栏搜索、IRify 首页、端口表、域名表、插件结果 `port` 标签、HTTP History、旧网站树宿主和事件发送方。未启动客户端。

**范围调整前**　清单已将两版标为不可达，并从待核实清单移除 `Mod_Brute`。irifyEE 若因已保存导航露出本页，回查本项。若 IRify 插件结果实际出现 `port` 标签，也须回查本项。D 组 3 项均已确认。

### F01 复核记录

按 `3000410f7` 核对 [YakitRoute.AccountAdminPage 对应的 AccountAdminPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1022)。本项只判断用户能否打开企业账号的用户管理页。**本人已确认 yakit、irify、memfit 在当前正常操作下均不可达。** yakitEE、yakitSE、irifyEE 保持可达。同名的平台用户管理页是 `TrustListPage`，属于 F04。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1022) 会直接挂载。头像菜单按登录平台和角色显示，不按 edition 过滤。三版当前登录入口只有 GitHub 或微信，企业登录页不会出现。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit | [工作台登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)只有 GitHub 或微信 | 不能 | [社区版不是企业版](../../../app/renderer/src/main/src/utils/envfile.tsx#L79)，登录框不走企业域登录。[OAuth 回调](../../../app/main/handlers/userInfo.js#L87)写入 `from_platform`。非 company 时走 [CE 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L420)，[管理员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L462)没有用户管理。经典菜单和标签栏搜索也不含本页。当前唯一打开方是头像菜单的 [account-admin](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L694)。 | 不可达 |
| irify | 同样只有 GitHub 或微信登录 | 不能 | 登录与头像菜单条件和社区版相同。[IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1264)只有代码审计和数据库。标签栏搜索来自该菜单，不含本页。 | 不可达 |
| memfit | 同样只有 GitHub 或微信登录 | 不能 | 登录与头像菜单条件和社区版相同。[Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)只有 AI、插件和数据库。标签栏搜索来自该菜单，不含本页。 | 不可达 |

**已核实的打开方式（对照）**　企业版、简易版、IRify 企业版 可在 company 账号且角色为 admin 时，从头像菜单打开本页。

**登录与菜单**　[用户管理项](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L694)只在 `platform === 'company'` 且 `role === 'admin'` 时出现。社区版 [isEnterpriseEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L79) 为假，[Login](../../../app/renderer/src/main/src/pages/Login.tsx#L81) 不渲染企业登录，[isJudgeLicense](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L964) 初始为假，[EnterpriseJudgeLogin](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110) 不会出现。GitHub、微信登录走 [user-sign-in](../../../app/main/handlers/userInfo.js#L84)，企业登录走 [company-sign-in](../../../app/main/handlers/userInfo.js#L289)。社区版 token 恢复读取 [auth/user](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L196) 的 `from_platform`。若回调或恢复结果为 company 且角色为 admin，菜单会按 company 分支显示，需回查本项。

**其他路径**　三版左侧菜单和标签栏搜索都不含本页。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。社区版退出登录会关闭 License 管理和平台用户管理，不会打开本页。

**验证与后续**　已核对三版登录框、企业登录分流、头像菜单分支、左侧菜单、标签栏搜索和事件发送方。未启动客户端，未用测试账号实测 GitHub 或微信回调返回的平台。

**范围调整前**　清单已将三版标为不可达，并从待核实清单移除 `AccountAdminPage`。若社区版登录或 token 恢复返回 `from_platform=company` 且角色为 admin，回查本项。

### F02 复核记录

按 `3000410f7` 核对 [YakitRoute.RoleAdminPage 对应的 RoleAdminPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1024)。本项只判断用户能否打开角色管理页。**本人已确认 yakit、irify、memfit 在当前正常操作下均不可达。** yakitEE、yakitSE、irifyEE 保持可达。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1024) 会直接挂载。头像菜单按登录平台和角色显示，不按 edition 过滤。三版当前登录入口只有 GitHub 或微信，企业登录页不会出现。F01 已确认同一登录分流。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit | [工作台登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)只有 GitHub 或微信 | 不能 | [社区版不是企业版](../../../app/renderer/src/main/src/utils/envfile.tsx#L79)，登录框不走企业域登录。[OAuth 回调](../../../app/main/handlers/userInfo.js#L87)写入 `from_platform`。非 company 时走 [CE 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L420)，[管理员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L462)和[超管菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L441)都没有角色管理。经典菜单和标签栏搜索也不含本页。当前唯一打开方是头像菜单的 [role-admin](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L691)。 | 不可达 |
| irify | 同样只有 GitHub 或微信登录 | 不能 | 登录与头像菜单条件和社区版相同。[IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1264)只有代码审计和数据库。标签栏搜索来自该菜单，不含本页。 | 不可达 |
| memfit | 同样只有 GitHub 或微信登录 | 不能 | 登录与头像菜单条件和社区版相同。[Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)只有 AI、插件和数据库。标签栏搜索来自该菜单，不含本页。 | 不可达 |

**已核实的打开方式（对照）**　企业版、简易版、IRify 企业版 可在 company 账号且角色为 admin 时，从头像菜单打开本页。简易版 admin 菜单也包含角色管理。

**登录与菜单**　[角色管理项](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L691)只在 `platform === 'company'` 且 `role === 'admin'` 时出现。社区版 [isEnterpriseEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L79) 为假，[Login](../../../app/renderer/src/main/src/pages/Login.tsx#L81) 不渲染企业登录，[isJudgeLicense](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L964) 初始为假。GitHub、微信登录走 [user-sign-in](../../../app/main/handlers/userInfo.js#L84)，企业登录走 [company-sign-in](../../../app/main/handlers/userInfo.js#L289)。社区版 token 恢复读取 [auth/user](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L196) 的 `from_platform`。若回调或恢复结果为 company 且角色为 admin，菜单会按 company 分支显示，需回查本项。

**其他路径**　三版左侧菜单和标签栏搜索都不含本页。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。社区版退出登录会关闭 License 管理和平台用户管理，不会打开本页。企业系退出登录会关闭本页。

**验证与后续**　已核对三版登录框、企业登录分流、头像菜单分支、左侧菜单、标签栏搜索和事件发送方。未启动客户端，未用测试账号实测 GitHub 或微信回调返回的平台。

**范围调整前**　清单已将三版标为不可达，并从待核实清单移除 `RoleAdminPage`。若社区版登录或 token 恢复返回 `from_platform=company` 且角色为 admin，回查本项。

### F03 复核记录

按 `3000410f7` 核对 [YakitRoute.ControlAdminPage 对应的 ControlAdminPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1032)。本项只判断用户能否打开远程管理页。**本人已确认 yakit、yakitSE、irify、memfit 在当前正常操作下均不可达。** yakitEE、irifyEE 保持可达。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1032) 会直接挂载。头像菜单按登录平台和角色显示。社区三版当前登录入口只有 GitHub 或微信。简易版能走企业域登录，但 admin 与非 admin 菜单都没有「远程管理」。头像菜单里的「发起远程」打开的是弹窗，不是本页。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit | [工作台登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)只有 GitHub 或微信 | 不能 | [社区版不是企业版](../../../app/renderer/src/main/src/utils/envfile.tsx#L79)，登录框不走企业域登录。非 company 时走 [CE 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L420)，[管理员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L462)和[超管菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L441)都没有远程管理。经典菜单和标签栏搜索也不含本页。当前唯一打开方是头像菜单的 [control-admin](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L706)。 | 不可达 |
| yakitSE | [企业域登录](../../../app/renderer/src/main/src/pages/Login.tsx#L81)后使用 company 头像菜单 | 不能 | [简易版 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L323)没有远程管理。[非 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L369)也没有该项。[简易菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库。非社区版没有标签栏加号。[发起远程](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L715)只打开弹窗。 | 不可达 |
| irify | 同样只有 GitHub 或微信登录 | 不能 | 登录与头像菜单条件和社区版相同。[IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1264)只有代码审计和数据库。标签栏搜索来自该菜单，不含本页。 | 不可达 |
| memfit | 同样只有 GitHub 或微信登录 | 不能 | 登录与头像菜单条件和社区版相同。[Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)只有 AI、插件和数据库。标签栏搜索来自该菜单，不含本页。 | 不可达 |

**已核实的打开方式（对照）**　企业版、IRify 企业版 可在 company 账号且角色为 admin 时，从头像菜单打开本页。简易版即使 admin 也不显示该项。

**登录与菜单**　[远程管理项](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L706)只在非简易版、`platform === 'company'` 且 `role === 'admin'` 时出现。社区版登录分流与 F01 相同。简易版 [isEnpriTraceAgent](../../../app/renderer/src/main/src/utils/envfile.tsx#L63) 为真，admin 走单独菜单列表。若社区版回调或 token 恢复返回 company 且角色为 admin，菜单会按 company 分支显示；此时社区版不是简易版，远程管理可能出现，需回查本项。

**其他路径**　四版左侧菜单都不含本页。社区三版标签栏搜索也不含本页。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。企业系退出登录会关闭本页。

**验证与后续**　已核对四版登录框、企业登录分流、头像菜单分支、左侧菜单、标签栏搜索和事件发送方。未启动客户端，未用测试账号实测 GitHub 或微信回调返回的平台。

**范围调整前**　清单已将四版标为不可达，并从待核实清单移除 `ControlAdminPage`。若社区版登录或 token 恢复返回 `from_platform=company` 且角色为 admin，回查本项。

### F04 复核记录

按 `3000410f7` 核对 [YakitRoute.TrustListPage 对应的 TrustListPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1030)。本项只判断用户能否打开平台用户管理页。**本人已确认 yakitEE、yakitSE、irifyEE 在当前正常操作下均不可达。** yakit、irify、memfit 保持可达。同名的企业账号用户管理页是 `AccountAdminPage`，属于 F01。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1030) 会直接挂载。头像菜单按登录平台和角色显示，不按 edition 过滤。四版当前走企业域登录。company 头像菜单没有平台用户管理。该项只在非 company 且 `role === 'superAdmin'` 时出现。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitEE | [企业域登录](../../../app/renderer/src/main/src/pages/Login.tsx#L81)后使用 company 头像菜单 | 不能 | [企业版](../../../app/renderer/src/main/src/utils/envfile.tsx#L79)走 [EnterpriseJudgeLogin](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110)。[urm/login](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L87) 写入 `from_platform`。company 时走 [company 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)，[admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L335)和[非 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L369)都没有平台用户管理。当前唯一打开方是头像菜单的 [trust-list](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L684)，只在 [CE 超管菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L441)出现。专家菜单和标签栏搜索也不含本页。 | 不可达 |
| yakitSE | 同样走企业域登录 | 不能 | 登录与头像菜单条件和 yakitEE 相同。[简易版 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L323)没有平台用户管理。[简易菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库。非社区版没有标签栏加号。 | 不可达 |
| irifyEE | 同样走企业域登录 | 不能 | 登录与头像菜单条件和 yakitEE 相同。[IRify 企业菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2224)只有代码审计和数据库。 | 不可达 |

**已核实的打开方式（对照）**　社区版、IRify 社区版和 Memfit 可在非 company 账号且角色为 superAdmin 时，从头像菜单打开本页。

**登录与菜单**　[平台用户管理项](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L684)只在 `platform !== 'company'` 且 `role === 'superAdmin'` 时出现。四版 [isEnterpriseEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L79) 为真，[Login](../../../app/renderer/src/main/src/pages/Login.tsx#L81) 渲染企业登录，[isJudgeLicense](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L964) 初始为真。企业登录走 [company-sign-in](../../../app/main/handlers/userInfo.js#L289)，平台取服务端 `from_platform`。非社区版不走社区 token 恢复。yakitEE、yakitSE、irifyEE 登录失败后可[跳过](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L358)，跳过不会写入已登录的 superAdmin 会话。若企业登录返回非 company 且角色为 superAdmin，菜单会按 CE 分支显示，需回查本项。

**其他路径**　四版左侧菜单都不含本页。非社区版没有标签栏加号。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。社区版 退出登录会关闭本页，不会打开本页。

**验证与后续**　已核对四版企业登录分流、头像菜单分支、左侧菜单、标签栏搜索和事件发送方。未启动客户端，未用测试账号实测企业登录返回的平台。

**范围调整前**　清单已将四版标为不可达，并从待核实清单移除 `TrustListPage`。若企业登录返回非 company 且角色为 superAdmin，回查本项。

### F05 复核记录

按 `3000410f7` 核对 [YakitRoute.LicenseAdminPage 对应的 LicenseAdminPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1028)。本项只判断用户能否打开 License 管理页。**本人已确认 yakitEE、yakitSE、irifyEE 在当前正常操作下均不可达。** yakit、irify、memfit 保持可达。企业激活页是 `LicensePage`，属于启动登录流程，不是本页。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1028) 会直接挂载。头像菜单按登录平台和角色显示，不按 edition 过滤。四版当前走企业域登录。company 头像菜单没有 License 管理。该项只在非 company 且角色为 `superAdmin` 或 `licenseAdmin` 时出现。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitEE | [企业域登录](../../../app/renderer/src/main/src/pages/Login.tsx#L81)后使用 company 头像菜单 | 不能 | [企业版](../../../app/renderer/src/main/src/utils/envfile.tsx#L79)走 [EnterpriseJudgeLogin](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110)。未激活时显示 [LicensePage](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L117)，不是本页。[urm/login](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L87) 写入 `from_platform`。company 时走 [company 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)，[admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L335)和[非 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L369)都没有 License 管理。当前唯一打开方是头像菜单的 [license-admin](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L698)，只在 [CE 超管菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L441)和 [CE licenseAdmin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L491)出现。专家菜单和标签栏搜索也不含本页。 | 不可达 |
| yakitSE | 同样走企业域登录 | 不能 | 登录与头像菜单条件和 yakitEE 相同。[简易版 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L323)没有 License 管理。[简易菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库。非社区版没有标签栏加号。 | 不可达 |
| irifyEE | 同样走企业域登录 | 不能 | 登录与头像菜单条件和 yakitEE 相同。[IRify 企业菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2224)只有代码审计和数据库。 | 不可达 |

**已核实的打开方式（对照）**　社区版、IRify 社区版和 Memfit 可在非 company 账号且角色为 superAdmin 或 licenseAdmin 时，从头像菜单打开本页。

**登录与菜单**　[License 管理项](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L698)只在 `platform !== 'company'` 且角色为 `superAdmin` 或 `licenseAdmin` 时出现。四版 [isEnterpriseEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L79) 为真，[Login](../../../app/renderer/src/main/src/pages/Login.tsx#L81) 渲染企业登录，[isJudgeLicense](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L964) 初始为真。企业登录走 [company-sign-in](../../../app/main/handlers/userInfo.js#L289)，平台取服务端 `from_platform`。非社区版不走社区 token 恢复。yakitEE、yakitSE、irifyEE 登录失败后可[跳过](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L358)，跳过不会写入已登录的 superAdmin 或 licenseAdmin 会话。若企业登录返回非 company 且角色为 superAdmin 或 licenseAdmin，菜单会按 CE 分支显示，需回查本项。

**其他路径**　四版左侧菜单都不含本页。非社区版没有标签栏加号。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。社区版 退出登录会关闭本页，不会打开本页。

**验证与后续**　已核对四版企业登录分流、企业激活页、头像菜单分支、左侧菜单、标签栏搜索和事件发送方。未启动客户端，未用测试账号实测企业登录返回的平台。

**范围调整前**　清单已将四版标为不可达，并从待核实清单移除 `LicenseAdminPage`。若企业登录返回非 company 且角色为 superAdmin 或 licenseAdmin，回查本项。

### F06 复核记录

按 `3000410f7` 核对 [YakitRoute.Data_Statistics 对应的 DataStatistics](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1060)。本项只判断用户能否打开数据统计页。**本人已确认 yakitEE、yakitSE、irifyEE 在当前正常操作下均不可达。** yakit、irify、memfit 保持可达。CE 头像里的用量统计打开的是 [CeUsageStatisticsModal](../../../app/renderer/src/main/src/components/layout/userMenu/UserMenuModals.tsx#L142)，不是本页。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1060) 会直接挂载。头像菜单按登录平台和角色显示，不按 edition 过滤。四版当前走企业域登录。company 头像菜单没有数据统计。该项只在非 company 且角色为 `admin`、`superAdmin` 或 `operate` 时出现。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitEE | [企业域登录](../../../app/renderer/src/main/src/pages/Login.tsx#L81)后使用 company 头像菜单 | 不能 | [企业版](../../../app/renderer/src/main/src/utils/envfile.tsx#L79)走 [EnterpriseJudgeLogin](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110)。[urm/login](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L87) 写入 `from_platform`。company 时走 [company 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)，[admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L335)和[非 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L369)都没有数据统计。当前唯一打开方是头像菜单的 [data-statistics](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L710)，只在 [CE 超管菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L441)、[CE 管理员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L462)和 [CE 操作员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L479)出现。专家菜单和标签栏搜索也不含本页。 | 不可达 |
| yakitSE | 同样走企业域登录 | 不能 | 登录与头像菜单条件和 yakitEE 相同。[简易版 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L323)没有数据统计。[简易菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库。非社区版没有标签栏加号。 | 不可达 |
| irifyEE | 同样走企业域登录 | 不能 | 登录与头像菜单条件和 yakitEE 相同。[IRify 企业菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2224)只有代码审计和数据库。 | 不可达 |

**已核实的打开方式（对照）**　社区版、IRify 社区版和 Memfit 可在非 company 账号且角色为 admin、superAdmin 或 operate 时，从头像菜单打开本页。

**登录与菜单**　[数据统计项](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L710)只在 `platform !== 'company'` 且角色为 `admin`、`superAdmin` 或 `operate` 时出现。四版 [isEnterpriseEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L79) 为真，[Login](../../../app/renderer/src/main/src/pages/Login.tsx#L81) 渲染企业登录，[isJudgeLicense](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L964) 初始为真。企业登录走 [company-sign-in](../../../app/main/handlers/userInfo.js#L289)，平台取服务端 `from_platform`。非社区版不走社区 token 恢复。yakitEE、yakitSE、irifyEE 登录失败后可[跳过](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L358)，跳过不会写入已登录的对应角色会话。若企业登录返回非 company 且角色为 admin、superAdmin 或 operate，菜单会按 CE 分支显示，需回查本项。

**其他路径**　四版左侧菜单都不含本页。非社区版没有标签栏加号。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。未登录时 [LogOutCloseRoutes](../../../app/renderer/src/main/src/routes/newRoute.tsx#L714) 会关闭本页，不会打开本页。

**验证与后续**　已核对四版企业登录分流、头像菜单分支、用量统计弹窗、左侧菜单、标签栏搜索和事件发送方。未启动客户端，未用测试账号实测企业登录返回的平台。

**范围调整前**　清单已将四版标为不可达，并从待核实清单移除 `Data_Statistics`。若企业登录返回非 company 且角色为 admin、superAdmin 或 operate，回查本项。

### F07 复核记录

按 `3000410f7` 核对 [YakitRoute.Misstatement 对应的 Misstatement](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1008)。本项只判断用户能否打开误报记录页。**本人已确认 yakitSE 在当前正常操作下不可达。** yakit、yakitEE、irify、irifyEE、memfit 保持可达。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1008) 会直接挂载。头像菜单按登录平台和角色显示。简易版当前走企业域登录。company 且简易版时，admin 与非 admin 菜单都没有误报记录。风险表和审计漏洞表的误报反馈只提交记录，不打开本页。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | [企业域登录](../../../app/renderer/src/main/src/pages/Login.tsx#L81)后使用 company 头像菜单 | 不能 | [简易版](../../../app/renderer/src/main/src/utils/envfile.tsx#L63)走 [EnterpriseJudgeLogin](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110)。[urm/login](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L87) 写入 `from_platform`。company 时走 [company 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)。[简易版 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L323)没有误报记录。[非 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L369)先按角色保留该项，随后 [简易版过滤](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L395)会去掉误报记录。当前唯一打开方是头像菜单的 [misstatement](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L722)。[简易菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库。非社区版没有标签栏加号。[风险表误报反馈](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L820)和[审计漏洞表误报反馈](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L451)只提交记录。 | 不可达 |

**已核实的打开方式（对照）**　非简易版 company 账号且角色为 admin、superAdmin 或 auditor 时，可从头像菜单打开本页。社区版、IRify 社区版和 Memfit 可在非 company 且角色为 admin、superAdmin 或 auditor 时打开本页。

**登录与菜单**　[误报记录项](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L722)在非简易版 company 的 admin、superAdmin 或 auditor，以及非 company 的 admin、superAdmin 或 auditor 时出现。简易版 [isEnpriTraceAgent](../../../app/renderer/src/main/src/utils/envfile.tsx#L63) 为真，admin 走单独菜单列表，非 admin 会过滤误报记录。简易版 [isEnterpriseEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L79) 为真，[Login](../../../app/renderer/src/main/src/pages/Login.tsx#L81) 渲染企业登录。企业登录走 [company-sign-in](../../../app/main/handlers/userInfo.js#L289)，平台取服务端 `from_platform`。简易版登录失败后可[跳过](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L358)，跳过不会写入已登录会话。若企业登录返回非 company 且角色为 admin、superAdmin 或 auditor，菜单会按 CE 分支显示，需回查本项。

**其他路径**　简易菜单不含本页。非社区版没有标签栏加号。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。启动时请求打开 SimpleDetect，未请求打开本页。

**验证与后续**　已核对简易版企业登录分流、头像菜单分支、简易菜单、误报反馈入口和事件发送方。未启动客户端，未用测试账号实测企业登录返回的平台。

**范围调整前**　清单已将简易版标为不可达，并从待核实清单移除 `Misstatement`。若企业登录返回非 company 且角色为 admin、superAdmin 或 auditor，回查本项。

### F08 复核记录

按 `3000410f7` 核对 [YakitRoute.Plugin_Audit 对应的 OnlineJudgment 与 PluginManage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1050)。本项只判断用户能否打开插件管理页。**本人已确认 irify 在当前正常操作下不可达。** yakit、yakitEE、yakitSE、irifyEE、memfit 保持可达。插件商店 `Plugin_Hub` 是另一页。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1050) 会直接挂载。头像菜单按登录平台和角色显示。IRify 社区版当前登录入口只有 GitHub 或微信。非 company 时，超管、管理员和审核员菜单都会去掉插件管理。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| irify | [工作台登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)只有 GitHub 或微信 | 不能 | [IRify 社区版不是企业版](../../../app/renderer/src/main/src/utils/envfile.tsx#L79)，登录框不走企业域登录。[OAuth 回调](../../../app/main/handlers/userInfo.js#L87)写入 `from_platform`。非 company 时走 [CE 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L420)。[CE 超管](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L456)、[CE 管理员](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L473)和 [CE 审核员](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L513)都会因 [isIRify](../../../app/renderer/src/main/src/utils/envfile.tsx#L94) 去掉插件管理。当前唯一打开方是头像菜单的 [plugin-audit](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L701)。[IRify 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2223)只有代码审计和数据库。[额外菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1712)只有 Codec。标签栏搜索来自 [getPublicRouteMenu](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1263)，不含本页。 | 不可达 |

**已核实的打开方式（对照）**　社区版和 Memfit 可在非 company 且角色为 admin、superAdmin 或 auditor 时打开本页。企业版、简易版 可在 company 且角色为 admin 或 auditor 时打开本页。IRify 企业版可在 company 且角色为 auditor 时打开本页。

**登录与菜单**　[插件管理项](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L701)在非 IRify 的对应角色菜单出现。IRify 社区版 [isCommunityEdition](../../../app/renderer/src/main/src/utils/envfile.tsx#L71) 为真，[Login](../../../app/renderer/src/main/src/pages/Login.tsx#L81) 不渲染企业登录。GitHub、微信登录走 [user-sign-in](../../../app/main/handlers/userInfo.js#L84)。社区版 token 恢复读取 [auth/user](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L196) 的 `from_platform`。若回调或恢复结果为 company 且角色为 auditor，[company 非 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L369)会保留插件管理，需回查本项。company 且 admin 时，[IRify 过滤](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L364)仍会去掉该项。

**其他路径**　IRify 左侧菜单和标签栏搜索都不含本页。[插件商店](../../../app/renderer/src/main/src/pages/pluginHub/pluginHubList/HubListOwn.tsx#L710)里的 `OnlineJudgment` 只做登录判断。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。未登录会[关闭本页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2970)，不会打开本页。

**验证与后续**　已核对 IRify 社区版登录框、头像菜单分支、左侧菜单、标签栏搜索和事件发送方。未启动客户端，未用测试账号实测 GitHub 或微信回调返回的平台。

**范围调整前**　清单已将 IRify 社区版标为不可达，并从待核实清单移除 `Plugin_Audit`。若社区版登录或 token 恢复返回 `from_platform=company` 且角色为 auditor，回查本项。
