# DEV-01 C 组 · 审计与 AI

> 本文保留原验收依据。2026-12-24 [SCOPE-10](../tasks/00-前期准备/DEV-01-六版页面盘点.md#scope-10-增量复核) 和 [SCOPE-14](../tasks/00-前期准备/DEV-01-六版页面盘点.md#scope-14-增量复核) 更新了审计页、SSA 风险详情、独立 AI 会话及旧项目迁移的范围。[SCOPE-15](../tasks/00-前期准备/DEV-01-六版页面盘点.md#scope-15-增量复核) 已确认两版 Yakit 去掉独立 AI 会话，保留各功能内嵌 AI。

[返回任务卡](../tasks/00-前期准备/DEV-01-六版页面盘点.md#逐项清单) · [页面清单](../inventory/index.html) · [公共决策](decisions.md#产品范围决策)

C01～C10。审计独立页范围以 [SCOPE-07](#scope-07-审计独立页范围确认) 为准。另见 [C05 历史风险](#c05-历史风险复核)。

下文记录当时的判断和依据。最新结果看[交付检查](../tasks/00-前期准备/DEV-01-六版页面盘点.md#交付检查)，范围以公共决策为准。当时查了多少处引用、还有多少项待查，见[历史统计](../archive/step-0.md#逐项复核时的统计)。

> **菜单入口说明**　原盘点基线 `3000410f7` 中，`MainOperator.tsx` 直接选择 `PublicMenu` 或 `HeardMenu`。下文指向 `editions/*/index.ts` 的链接由 [A4](../tasks/A4-按版本装配菜单与内容区/开发.md#工作区自行装配菜单) 补充。各版现在先选择工作区，再由工作区装配菜单。原盘点结论不变。

[SCOPE-07 审计独立页范围确认](#scope-07-审计独立页范围确认) · [C01～C10 复查](#c01c10-二次复核) · [C05 历史风险复核](#c05-历史风险复核) · [C01](#c01-复核记录) · [C02](#c02-复核记录) · [C03](#c03-复核记录) · [C04](#c04-复核记录) · [C05](#c05-复核记录) · [C06](#c06-复核记录) · [C07](#c07-复核记录) · [C08](#c08-复核记录) · [C09](#c09-复核记录) · [C10](#c10-复核记录)

### SCOPE-07 审计独立页范围确认

2026-12-23 产品确认（SCOPE-07 / C02～C06）：代码扫描、代码审计、项目历史、规则管理、审计漏洞独立页仅 IRify、IRifyEE 保留；其余四版不提供。 现有自定义菜单、编译历史、风险详情、SSA 结果对比及旧导航仍可能打开被排除的目标路由；拆版时应限制非支持版的独立页跳转，保留项目列表、风险详情、代码编译进度、通用报告与 AI 等共享组件及真实依赖。

- 五页共 15 个原可达版本格转为产品排除；简易版原本不可达的五格不变。
- 审计风险详情 C07 在 SSA 结果对比仍独立有入口；原审计漏洞、代码扫描、规则管理的非支持版视图入口排除，但组件保留。
- 当时 AI Agent 在五版可达，后续范围见 [SCOPE-15](../tasks/00-前期准备/DEV-01-六版页面盘点.md#scope-15-增量复核)。补录从 [SSA 结果对比](../../../app/renderer/src/main/src/pages/ssaResDiff/SsaResDiff.tsx#L248)选中风险记录后，点击[在 AI Agent 中打开](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1565)的入口。风险详情显式传入 `isShowExtra=true`，`goAI` [查询匹配的 Forge 和有效参数](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/utils.ts#L257)后调用 [openAIAgentWithForge](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/utils.ts#L276)。这条路径需要已有对比结果和风险记录，不依赖代码扫描、规则管理或审计漏洞独立页。
- 报告、SSA 结果对比、C01/C08/C10 等其余功能仍有独立已核实入口，未扩大产品排除范围。页面归属仍 41/41，当时路径 18/24。

### C01～C10 二次复核

**SCOPE-07 更新：** 2026-12-23 产品确认（SCOPE-07 / C02～C06）：代码扫描、代码审计、项目历史、规则管理、审计漏洞独立页仅 IRify、IRifyEE 保留；其余四版不提供。 现有自定义菜单、编译历史、风险详情、SSA 结果对比及旧导航仍可能打开被排除的目标路由；拆版时应限制非支持版的独立页跳转，保留项目列表、风险详情、代码编译进度、通用报告与 AI 等共享组件及真实依赖。 其余 C01、C07～C10 范围保持不变。

源码基线 `3000410f7`。按当前客户端正常操作复核 9 个路由和 1 个直接视图，共 60 格，范围调整前 44 格可达、16 格不可达；SCOPE-07 后 **29 格可达、31 格不可达**。保留 10 项已确认的版本判定，修正入口和依赖。可达包括需要项目、记录或模板的情况。C07 统计组件能否显示，包含表内详情。

| 功能 | yakit | yakitEE | yakitSE | irify | irifyEE | memfit |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| [C01 审计项目管理](#c01-复核记录) | 不可达 | 可达 | 不可达 | 可达 | 可达 | 不可达 |
| [C02 代码扫描](#c02-复核记录) | 不可达 | 不可达 | 不可达 | 可达 | 可达 | 不可达 |
| [C03 代码审计](#c03-复核记录) | 不可达 | 不可达 | 不可达 | 可达 | 可达 | 不可达 |
| [C04 项目历史](#c04-复核记录) | 不可达 | 不可达 | 不可达 | 可达 | 可达 | 不可达 |
| [C05 规则管理](#c05-复核记录) | 不可达 | 不可达 | 不可达 | 可达 | 可达 | 不可达 |
| [C06 审计漏洞](#c06-复核记录) | 不可达 | 不可达 | 不可达 | 可达 | 可达 | 不可达 |
| [C07 SSA 审计风险详情](#c07-复核记录) | 可达 | 可达 | 不可达 | 可达 | 可达 | 可达 |
| [C08 AI 代码审计](#c08-复核记录) | 不可达 | 可达 | 不可达 | 可达 | 可达 | 不可达 |
| [C09 AI Agent](#c09-复核记录) | 可达 | 可达 | 不可达 | 可达 | 可达 | 可达 |
| [C10 Java 反编译](#c10-复核记录) | 不可达 | 可达 | 不可达 | 可达 | 可达 | 不可达 |

**简易版 C05**　[历史风险复核](#c05-历史风险复核)已确认正常初始化会过滤旧记录。异常恢复或切库时仍需保留兼容入口。

| 复核时纠正的入口 | 拆版时一起检查 |
| --- | --- |
| C01 与 C03 共用项目列表 | [项目管理](../../../app/renderer/src/main/src/pages/YakRunnerProjectManager/YakRunnerProjectManager.tsx#L43)点击项目行只展开，展开后可打开指定编译产物或扫描。[代码审计抽屉](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/RunnerFileTree/RunnerFileTree.tsx#L721)点击项目行打开 C04。两处都有扫描和历史图标。 |
| C03 与 C05 的入口不同 | [简易版顶栏](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2977)只传 `info`，不显示[进入代码审计的按钮](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2990)。即使字段齐全，也不能直接进入 C03。规则链接单独渲染。 |
| C05、C06、C07 与 C09 | [规则编辑器](../../../app/renderer/src/main/src/pages/ruleManagement/template.tsx#L776)定义的 `toAI` 没有绑定按钮。C02 和 C05 的 [审计风险结果](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L669)可点查看全部进入 C06，也可直接选中记录显示 C07，再通过[附加操作](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1559)进入 C09。 |
| C08 与 C09 的版本分支 | C01、C02、C03、C10 共用编译进度组件。有有效项目路径时，[AI 按钮](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/YakRunnerAuditCode.tsx#L988)在两个 IRify 版本打开 C08，其他可进入上游的版本需匹配模板及参数才打开 C09。yakitEE  的 C08 来自自定义菜单。 |
| C10 与 C01 | [编译完成提示](../../../app/renderer/src/main/src/pages/yakJavaDecompiler/RunnerFileTree/RunnerFileTree.tsx#L329)指向 C01。软件项目列表另计。 |

**历史验证（原统计口径）**　在仓库根目录运行顶栏、风险判断、工作区、审计、AI 和版本相关的 10 个测试文件，266 项通过。另核对六版菜单分支、事件发送方与按钮绑定。重新生成[六版清单](../inventory/index.html)，原记录中 jsdom 核对的 70 格、剩余 14 个功能和 42 个待核实按钮均为当时统计。当前六版矩阵共 60 格，见上表。未启动客户端或实测旧项目。

### C05 历史风险复核

**结论**　简易版首次查询成功且项目不变时，连接前已有的风险不会从顶栏打开规则管理。旧版引擎确实曾写入符合条件的普通风险，异常情况下仍有入口。保留 C 组正常操作判定和兼容代码。

| 情况 | 顶栏能否提供 C05 入口 |
| --- | --- |
| 正常连接，旧记录已读或未读 | 不能。首次查询记下符合条件的最大 ID，刷新只取更大的 ID。普通风险表也没有这个跳转。 |
| 首次查询失败，随后通知查询成功 | 可能。起始 ID 仍为 0 时，旧记录可能进入最新 5 条，点击后还要通过详情字段检查。 |
| 切换项目但保留旧顶栏 | 可能。新项目旧记录的 ID 必须高于原起始 ID，且刷新后仍在返回列表内。顶栏重新挂载且初查成功时重新建立起点。 |
| 新写入风险 | 普通风险仍需满足三个字段的判断。独立 SSA 风险表里的记录不会自动成为简易版通知。 |

**其他 C 项的影响**　下表从例外情况下已打开 C05 开始判断。

| 编号 | 需要具备的条件 |
| --- | --- |
| C06、C07 | C05 规则编辑器有审计风险结果标签时，查看全部可进入 C06。有可选记录才可在表内显示 C07，无需先打开 C06。 |
| C03、C09 | C07 的代码定位还需要有效关联数据。AI 操作需要匹配模板和参数。顶栏普通风险详情没有这两个直接入口。 |
| C02、C04 | C03 如果真正打开，且有有效项目记录，再检查项目列表的扫描与历史入口。 |
| C01、C08、C10 | 未发现这条链能打开审计项目管理或 Java 反编译。非 IRify 的编译进度 AI 按钮也不会打开 C08。 |

**验证与限制**　基线为 Yakit `3000410f7`，对照本机 Yaklang `b0aecae78a` 和历史提交。提取顶栏初始化、详情判断和扫描规则点击逻辑，用项目 protobuf 配置和内存 SQLite 模拟引擎筛选。验证了旧记录排除、首次失败后旧记录出现、保留顶栏切库、重挂载、5 条上限和字符串零。点击处理函数发出了 `openPage → rule-management`。另有 6 个相关测试文件共 235 项通过。没有启动客户端或引擎，未读取用户项目库。真实旧项目是否含该数据、实际引擎版本和切库触发条件未实测。

### C01 复核记录

按 `3000410f7` 核对 [YakitRoute.YakRunner_Project_Manager 对应的 YakRunnerProjectManager](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1070)。本项只判断用户能否打开审计项目管理页。**本人已确认 yakit、yakitSE、memfit 在当前正常操作下均不可达。** irify、irifyEE、yakitEE 保持可达。本页管理 SSA 审计项目。软件里的[项目列表](../../../app/renderer/src/main/src/pages/softwareSettings/ProjectManage.tsx#L720)是另一页，A02、A03 已单独判断。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1070) 会直接挂载。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit | [社区经典菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1349)只有渗透测试、安全工具、插件、反连和数据库；[扫描菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1510)同样没有代码审计；专家模式更多菜单也没有本页 | 不能 | 使用 [PublicMenu](../../../app/renderer/src/main/src/editions/yakit/index.ts)。展开菜单按[一级菜单名](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L484)渲染，[项目管理只在「代码审计」里](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L359)。经典额外工具是 Codec、Yak Runner 和靶场；专家、扫描更多菜单也不含本页。标签栏搜索来自社区菜单，[附加项不含本页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L59)。社区自定义[只编辑常用插件](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L555)。[NewHome 渲染普通首页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)，[工具箱](../../../app/renderer/src/main/src/pages/home/Home.tsx#L165)没有本页。Java 反编译目前只出现在 IRify 菜单和首页，社区版当前可见入口打不开该页，因此[编译完成提示](../../../app/renderer/src/main/src/pages/yakJavaDecompiler/RunnerFileTree/RunnerFileTree.tsx#L326)这条跳转不成立。 | 不可达 |
| yakitSE | [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | [额外工具和自定义菜单被排除](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)，右侧只保留 [Payload 按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L802)。[标签栏加号只供社区版](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)。简易版[不读取已保存导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)。简易菜单没有首页，普通首页工具箱不会出现。SimpleDetect 没有跳到本页的入口。 | 不可达 |
| memfit | [Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)只有 AI、插件和数据库，没有代码审计分组 | 不能 | [额外工具只有 Yak Runner](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1723)。标签栏搜索来自 Memfit 菜单，[附加项只补 Yak Runner](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L59)。默认标签是 [AI 会话和知识库](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L543)，[固定标签也不含首页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L672)。展开菜单没有「代码审计」一级项。Memfit 自定义也只编辑常用插件。Yak Runner 文件树不跳到本页。 | 不可达 |

**已核实的打开方式（对照）**　IRify 社区版可从[代码审计菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1272)、展开后的[项目管理项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L359)、标签栏搜索，以及 [IRify 首页](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L431)进入。IRify 企业版可从[专家菜单代码审计](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2230)或 IRify 首页进入。yakitEE  的内置专家菜单没有本页，但可从[自定义系统功能](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L151)加入；[PrivateAllMenus 已登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2116)。清单里 Java 反编译编译完成后的跳转目前只计入 yakitEE、irify、irifyEE。

**其他路径**　渲染端检索 `YakRunner_Project_Manager`，打开本页的发送方是 IRify 菜单、IRify 首页、自定义系统功能，以及 Java 反编译页的编译完成提示。[YakRunnerProjectManager](../../../app/renderer/src/main/src/pages/YakRunnerProjectManager/YakRunnerProjectManager.tsx#L18) 只展示审计项目表并打开编译弹窗。`send-to-tab` 可打开[代码扫描](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1691)、[代码审计](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1694)、[AI 代码审计](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1697)和[审计漏洞](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1700)，没有本路由。工作区 `openPage` 对本路由走 [addProjectManager](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1014)。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。社区菜单的已保存导航[只更新常用插件](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L159)。顶栏「项目管理」打开的是软件项目列表，不是本页。

**与 C10 的关系**　Java 反编译编译完成后可跳到本页。[C10](#c10-复核记录) 已确认 yakit、yakitSE、memfit 打不开 Java 反编译，本项结论保持不变。

**验证与后续**　已核对菜单、展开菜单、额外工具、标签栏搜索、首页、默认标签、自定义菜单、软件项目列表对照、Java 反编译跳转和事件发送方。未启动客户端。

**范围调整前**　清单已将三版标为不可达，并从待核实清单移除 `YakRunner_Project_Manager`。C10 已确认这三版打不开 Java 反编译，本项结论保持不变。

### C02 复核记录

**当前产品范围（SCOPE-07）**：本独立页仅 irify、irifyEE 保留，其余四版产品排除。下文是调整前的静态源码复核，不能视为非支持版需要保留该路由。

按 `3000410f7` 核对 [YakitRoute.YakRunner_Code_Scan 对应的 YakRunnerCodeScan](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1064)。本项只判断简易版用户能否打开代码扫描页。**本人已确认 yakitSE 在当前正常操作下不可达。** yakit、yakitEE、irify、irifyEE、memfit 保持可达。本页执行 SyntaxFlow 扫描并查看结果。代码审计 `YakRunner_Audit_Code`、项目历史 `YakRunner_ScanHistory`、审计漏洞 `YakRunner_Audit_Hole` 是另外的页面。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1064) 会直接挂载。本路由在[单例页列表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L617)中。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | [额外工具和自定义菜单被排除](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)，右侧只保留 [Payload 按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L802)。[标签栏加号只供社区版](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)。简易版[不读取已保存导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)。简易菜单没有首页，[NewHome 也不会渲染 IRifyHome](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)。设置菜单在简易版[提前返回](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)，没有 SSA 编译历史。SimpleDetect 结果走插件结果页，任务列表只回到 [SimpleDetect](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetectTaskListDrawer.tsx#L236)。 | 不可达 |

**已核实的打开方式（对照）**　IRify 社区版可从[代码审计菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1284)、展开后的[代码扫描项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L386)、标签栏搜索，以及 [IRify 首页开始扫描](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L360)进入。IRify 企业版可从[专家菜单代码审计](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2233)或 IRify 首页进入。yakitEE  的内置专家菜单没有本页，但可从自定义系统功能加入；[PrivateAllMenus 已登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2122)。yakit、yakitEE、memfit 还可通过代码审计项目列表或文件树跳到本页，前提是先打开代码审计。

**其他路径**　渲染端检索 `YakRunner_Code_Scan`，打开本页的发送方是 IRify 菜单、IRify 首页、自定义系统功能、代码审计项目列表、审计文件树和扫描历史。[YakRunnerCodeScan](../../../app/renderer/src/main/src/pages/yakRunnerCodeScan/YakRunnerCodeScan.tsx#L740) 按页缓存恢复扫描参数。页内任务列表只在本页已打开后恢复任务。`send-to-tab` [可以接收本路由](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1691)，当前发送方没有发出该类型。`openPage` 对本路由走 [addYakRunnerCodeScanPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L999)。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。

**风险详情与上游页**　简易版数据库使用普通风险详情，顶栏的代码扫描风险详情也没有打开扫描页的按钮。[SimpleDetect](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L155)使用普通 `risk` 标签。若 C01、C03 或 C04 新增简易版入口，回查项目列表、文件树和扫描历史。

**验证与后续**　已核对简易菜单、额外工具、标签栏、默认标签、设置菜单、SimpleDetect、风险表、顶栏风险通知、IRify 对照入口和事件发送方。未启动客户端。

**范围调整前**　清单已将简易版标为不可达，并从待核实清单移除 `YakRunner_Code_Scan`。C03 已确认简易版打不开代码审计页。C04 已确认简易版打不开项目历史页。若 C06 或 C09 发现简易版能打开对应上游页，回查本项。

### C03 复核记录

**当前产品范围（SCOPE-07）**：本独立页仅 irify、irifyEE 保留，其余四版产品排除。下文是调整前的静态源码复核，不能视为非支持版需要保留该路由。

按 `3000410f7` 核对 [YakitRoute.YakRunner_Audit_Code 对应的 YakRunnerAuditCode](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1066)。本项只判断简易版用户能否打开代码审计页。**本人已确认 yakitSE 在当前正常操作下不可达。** yakit、yakitEE、irify、irifyEE、memfit 保持可达。本页打开 SSA 编译产物并做代码审计。代码扫描、扫描历史、审计漏洞、SSA 编译历史是另外的页面。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1066) 会直接挂载。本路由在[单例页列表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L618)中。页内快捷键只在本页已打开后生效。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | [额外工具和自定义菜单被排除](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)，右侧只保留 [Payload 按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L802)。[标签栏加号只供社区版](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)。简易版[不读取已保存导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)。简易菜单没有首页，[NewHome 也不会渲染 IRifyHome](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)。设置菜单在简易版[提前返回](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)，没有 SSA 编译历史。C02 已确认简易版打不开代码扫描页。SimpleDetect 任务列表只回到检测页。风险表详情不跳到本页。 | 不可达 |

**已核实的打开方式（对照）**　IRify 社区版可从[代码审计菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1276)、展开后的[代码审计项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L368)、标签栏搜索，以及 [IRify 首页开始审计](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L329)进入。IRify 企业版可从[专家菜单代码审计](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2231)或 IRify 首页进入。yakitEE  的内置专家菜单没有本页，但可从自定义系统功能加入；[PrivateAllMenus 已登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2098)。yakit、yakitEE、memfit 可从设置菜单的 [SSA 编译历史](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1011)打开编译记录后进入本页。

**其他路径**　渲染端检索 `YakRunner_Audit_Code`，打开本页的发送方是 IRify 菜单、IRify 首页、自定义系统功能、SSA 编译历史、代码扫描结果、扫描历史、审计漏洞、审计项目管理的编译记录和带附加操作的 SSA 审计风险详情。[YakRunnerAuditCode](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/YakRunnerAuditCode.tsx#L869) 在本页可见时注册快捷键。AI 代码块引用只在本页已打开后定位文件。`send-to-tab` [可以接收本路由](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1694)，当前发送方没有发出该类型。`openPage` 对本路由走 [addYakRunnerAuditCodePage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L993)。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。

**风险详情与上游页**　简易版[顶栏通知](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2977)满足条件时挂载 `YakitCodeScanRiskDetails`，只传 `info`。[按钮受 isShowExtra 控制](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2990)，[内层详情](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L3014)也没有收到跳转回调。旧风险记录本身无法直接打开本页。[扫描规则](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L3065)仍可指向 C05。若 C05 的结果能展示 C07，再复核 C07 的代码定位操作。

**验证与后续**　已核对简易菜单、额外工具、标签栏、默认标签、设置菜单、SimpleDetect、风险表、顶栏风险通知、IRify 对照入口和事件发送方。未启动客户端。

**范围调整前**　清单已将简易版标为不可达，并从待核实清单移除 `YakRunner_Audit_Code`。C04 已确认简易版打不开项目历史页。若 C07 可显示且带有代码定位操作，回查本项。

### C04 复核记录

**当前产品范围（SCOPE-07）**：本独立页仅 irify、irifyEE 保留，其余四版产品排除。下文是调整前的静态源码复核，不能视为非支持版需要保留该路由。

按 `3000410f7` 核对 [YakitRoute.YakRunner_ScanHistory 对应的 YakRunnerScanHistory](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1072)。本项只判断简易版用户能否打开项目历史页。**本人已确认 yakitSE 在当前正常操作下不可达。** yakit、yakitEE、irify、irifyEE、memfit 保持可达。本页按项目查看 SSA 扫描和编译历史。代码审计、审计项目管理、代码扫描、SSA 编译历史是另外的页面。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1072) 会直接挂载。本路由在[单例页列表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L621)中。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | [额外工具和自定义菜单被排除](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)，右侧只保留 [Payload 按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L802)。[标签栏加号只供社区版](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)。简易版[不读取已保存导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)。简易菜单没有首页，[NewHome 也不会渲染 IRifyHome](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)。设置菜单在简易版[提前返回](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)，没有 SSA 编译历史。六版菜单都没有本路由。[IRify 代码审计菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1270)和[专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2229)也不含本页。[PrivateAllMenus](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2001) 登记了代码审计、项目管理和代码扫描，没有本路由，自定义系统功能加不进去。当前打开本页的发送方只有[审计项目列表](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L2642)。C01 已确认简易版打不开项目管理页。C03 已确认简易版打不开代码审计页。 | 不可达 |

**已核实的打开方式（对照）**　其余五版先打开代码审计页或审计项目管理页，再从[审计项目列表](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L2465)进入本页，需有可用的项目记录。代码审计页的[文件树抽屉](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/RunnerFileTree/RunnerFileTree.tsx#L721)也会挂载同一张项目列表。项目管理页的[行点击只展开详情](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L2957)，项目历史图标、编译记录行和「更多」仍会打开本页。IRify 可从代码审计菜单或 IRify 首页进入上游页。yakit、yakitEE、memfit 可从设置菜单的 [SSA 编译历史](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1011)打开代码审计后再进入本页。SSA 编译历史本身打开的是代码审计，不是本页。

**其他路径**　渲染端检索 `YakRunner_ScanHistory`，打开本页的发送方只有审计项目列表：代码审计模式下[点击项目行](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L2966)，两种模式的[项目历史图标](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L2860)，以及项目管理模式下的[编译记录行](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L3209)和[更多](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L3272)。`openPage` 对本路由走 [addScanHistory](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1017)。`send-to-tab` [不接收本路由](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1691)。[IRify 首页](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L329)和[展开菜单代码审计组](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L357)都没有本页。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。本页打开后可以再跳到代码扫描、代码审计和报告页，这些是下游跳转。

**上游页**　C01、C03 在简易版均无已证实的正常入口。顶栏风险通知没有直接打开 C03 的按钮。若 C01 或 C03 新增入口，再回查项目历史。

**验证与后续**　已核对简易菜单、额外工具、标签栏、默认标签、设置菜单、IRify 对照入口、审计项目列表、项目管理页和事件发送方。未启动客户端。

**范围调整前**　清单已将简易版标为不可达，并从待核实清单移除 `YakRunner_ScanHistory`。

### C05 复核记录

**当前产品范围（SCOPE-07）**：本独立页仅 irify、irifyEE 保留，其余四版产品排除。下文是调整前的静态源码复核，不能视为非支持版需要保留该路由。

按 `3000410f7` 核对 [YakitRoute.Rule_Management 对应的 RuleManagement](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1080)。本项只判断简易版用户能否打开规则管理页。**本人已确认 yakitSE 在当前正常操作下不可达。** yakit、yakitEE、irify、irifyEE、memfit 保持可达。本页管理 SyntaxFlow 规则。代码扫描、代码审计、审计漏洞、SSA 风险详情是另外的页面或弹窗。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1080) 会直接挂载。本路由在[单例页列表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L622)中。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | [额外工具和自定义菜单被排除](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)，右侧只保留 [Payload 按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L802)。[标签栏加号只供社区版](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)。简易版[不读取已保存导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)。简易菜单没有首页，[NewHome 也不会渲染 IRifyHome](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)。设置菜单在简易版[提前返回](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)。C02、C03、C04 已确认简易版打不开代码扫描、代码审计和项目历史。SimpleDetect 默认结果标签是普通 [risk](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L153)，详情用普通风险表，[查看全部打开漏洞与风险](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L591)。数据库风险表详情也不跳本页。 | 不可达 |

**已核实的打开方式（对照）**　IRify 社区版可从[代码审计菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1288)、展开后的[规则管理项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L395)、标签栏搜索，以及 [IRify 首页快捷入口](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L444)进入。IRify 企业版可从[专家菜单规则管理](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2234)或 IRify 首页进入。yakitEE  的内置专家菜单没有本页，但可从自定义系统功能加入；[PrivateAllMenus 已登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2128)。yakit、yakitEE、memfit 还可从代码扫描或审计漏洞的 SSA 风险详情点击扫描规则进入，需有风险记录。

**其他路径**　渲染端检索 `Rule_Management`，打开本页的发送方是 IRify 菜单、IRify 首页、自定义系统功能，以及 [AuditResultDescribe 的扫描规则](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L3065)。该详情组件用于[代码扫描风险详情](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L2902)、[审计漏洞表](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1602)、代码审计页漏洞详情和规则管理页内结果。`openPage` 对本路由走 [addRuleManagement](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1008)。`send-to-tab` [不接收本路由](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1691)。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。误报详情只展示规则名，不跳转。

**风险详情与上游页**　顶栏只展示起始 ID 之后的普通风险。初查失败或保留顶栏切库时，符合条件的旧记录可能露出扫描规则链接。数据库普通风险表和 SimpleDetect 的默认 `risk` 结果都不提供这条跳转。详见[历史风险复核](#c05-历史风险复核)。

**验证与后续**　已核对简易菜单、额外工具、标签栏、默认标签、设置菜单、SimpleDetect 默认结果标签、风险表、顶栏风险通知、IRify 对照入口和事件发送方。未启动客户端。

**范围调整前**　清单已将简易版标为不可达，并从待核实清单移除 `Rule_Management`。若简易版新增规则入口或默认结果出现 `ssa-risk`，回查本项。

### C06 复核记录

**当前产品范围（SCOPE-07）**：本独立页仅 irify、irifyEE 保留，其余四版产品排除。下文是调整前的静态源码复核，不能视为非支持版需要保留该路由。

按 `3000410f7` 核对 [YakitRoute.YakRunner_Audit_Hole 对应的 YakRunnerAuditHole](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1086)。本项只判断简易版用户能否打开审计漏洞页。**本人已确认 yakitSE 在当前正常操作下不可达。** yakit、yakitEE、irify、irifyEE、memfit 保持可达。本页按运行 ID 或筛选条件查看 SSA 审计漏洞。代码扫描、代码审计、规则管理、SSA 审计风险详情弹窗是另外的页面或弹窗。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1086) 会直接挂载。本路由在[单例页列表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L625)中。本页打开后可以再跳到代码审计和规则管理，这些是下游跳转。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | [额外工具和自定义菜单被排除](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)，右侧只保留 [Payload 按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L802)。[标签栏加号只供社区版](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)。简易版[不读取已保存导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)。简易菜单没有首页，[NewHome 也不会渲染 IRifyHome](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)。设置菜单在简易版[提前返回](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)。C02、C05 已确认简易版打不开代码扫描和规则管理。SimpleDetect 默认结果标签是普通 [risk](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L153)，[查看全部打开漏洞与风险](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L591)。引擎 `json-feature` 只处理网站树、自定义表格和文本，不会生成 `ssa-risk` 标签。简易版顶栏用 [UIOpRisk](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L455)，[查看全部打开漏洞与风险](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L3020)，不是本页。 | 不可达 |

**已核实的打开方式（对照）**　IRify 社区版可从[代码审计菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1292)、展开后的[审计漏洞项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L404)、标签栏搜索，以及 [IRify 首页快捷入口](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L464)进入。IRify 企业版可从[专家菜单审计漏洞](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2235)或 IRify 首页进入。IRify 两版顶栏[审计风险「查看全部」](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L3275)也会打开本页。yakitEE  的内置专家菜单没有本页，但可从自定义系统功能加入；[PrivateAllMenus 已登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2110)。yakit、yakitEE、memfit 还可从代码扫描结果的 `ssa-risk` 标签[查看全部](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L654)进入，需先打开代码扫描。规则管理页调试结果同样构造 `ssa-risk` 标签，查看全部也会打开本页。

**其他路径**　渲染端检索 `YakRunner_Audit_Hole`，打开本页的发送方是 IRify 菜单、IRify 首页、自定义系统功能、IRify 顶栏「查看全部」，以及 `ssa-risk` 标签的[查看全部](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L654)。前端显式构造 `ssa-risk` 标签的只有[代码扫描页](../../../app/renderer/src/main/src/pages/yakRunnerCodeScan/YakRunnerCodeScan.tsx#L1976)和[规则管理页](../../../app/renderer/src/main/src/pages/ruleManagement/template.tsx#L937)。`openPage` 对本路由走 [addYakRunnerAuditHolePage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1002)。`send-to-tab` [可以接收本路由](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1700)；当前发出该类型的只有 IRify 顶栏 [addToTab](../../../app/renderer/src/main/src/pages/MainTabs.tsx#L5)。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。代码审计页和项目历史页不打开本页。数据库风险表详情用普通风险详情，不跳到本页。

**风险详情与上游页**　简易版顶栏风险详情可通过扫描规则进入 C05，前提是顶栏有符合条件的记录。C05 的[规则编辑结果](../../../app/renderer/src/main/src/pages/ruleManagement/template.tsx#L1183)与 C02 的扫描结果都能显示审计风险表。[查看全部](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L678)进入 C06，选中记录则直接显示 C07。

**验证与后续**　已核对简易菜单、额外工具、标签栏、默认标签、设置菜单、SimpleDetect 默认结果标签、引擎 `json-feature` 标签类型、顶栏风险通知、IRify 对照入口和事件发送方。未启动客户端。

**范围调整前**　清单已将简易版标为不可达，并从待核实清单移除 `YakRunner_Audit_Hole`。若 SimpleDetect 结果出现 `ssa-risk` 标签，或 C07、C09 发现简易版能打开对应上游页或本页，回查本项。

### C07 复核记录

按 `3000410f7` 核对 [YakitAuditRiskDetails](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1375)。本项只判断简易版用户能否打开 SSA 审计风险详情。**本人已确认 yakitSE 在当前正常操作下不可达。** yakit、yakitEE、irify、irifyEE、memfit 保持可达。该组件会作为审计漏洞表的右侧详情、IRify 顶栏详情弹窗，以及 SSA 结果对比页的底部详情出现。顶栏代码扫描风险详情 `YakitCodeScanRiskDetails`、普通风险详情 `YakitRiskDetails`、代码审计页漏洞详情 `RightBugAuditResult`、误报详情 `MisstatementAuditRiskDetails` 是另外的组件。审计漏洞页、代码扫描页、规则管理页、SSA 结果对比页是另外的页面。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | 简易版顶栏用 [UIOpRisk](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L455)；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | IRify 顶栏审计风险只在 [isIRify()](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L457) 时挂载，点击记录会打开本组件弹窗。简易版顶栏若收到符合条件的普通风险，打开的是 [YakitCodeScanRiskDetails](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2977)。设置菜单在简易版[提前返回](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)，没有试验性功能里的 [SSA 结果对比](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1009)。清单已将简易版 `Ssa_Result_Diff` 标为不可达。C06 已确认简易版打不开审计漏洞页，因此到不了该页上的[审计漏洞表](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakRunnerAuditHole.tsx#L147)。该表选中记录后会展示本组件。SimpleDetect 默认结果标签是普通 [risk](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L153)，用普通风险表。`ssa-risk` 标签才会挂载同一张审计漏洞表。C02、C05 已确认简易版打不开代码扫描和规则管理。代码审计页和代码扫描抽屉用 `RightBugAuditResult`。数据库风险表用普通风险详情。 | 不可达 |

**已核实的打开方式（对照）**　IRify 两版可从[顶栏审计风险](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L3242)点击最新记录打开本组件弹窗，需有 SSA 风险记录。除简易版外的六版可从设置菜单试验性功能打开 [SSA 结果对比](../../../app/renderer/src/main/src/pages/ssaResDiff/SsaResDiff.tsx#L248)，选中记录后展示本组件，需有对比结果。能打开审计漏洞页的版本，选中表中记录后也会展示本组件。代码扫描或规则管理结果出现 `ssa-risk` 标签时，内嵌审计漏洞表选中记录同样会展示本组件。

**其他路径**　渲染端检索 `YakitAuditRiskDetails`，挂载点只有审计漏洞表、IRify 顶栏和 SSA 结果对比页。[YakitAuditHoleTable](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1187) 只被审计漏洞页和插件结果页的 `ssa-risk` 标签使用。前端显式构造 `ssa-risk` 标签的只有代码扫描页和规则管理页。引擎 `json-feature` 只处理网站树、自定义表格和文本。误报页使用 `MisstatementAuditRiskDetails`。本组件上的「在代码审计中打开」和「在 AI Agent 中打开」是下游跳转。

**上游页与相近详情**　C02、C05、C06 已确认简易版当前操作打不开代码扫描、规则管理和审计漏洞页。若 SimpleDetect 结果出现 `ssa-risk` 标签，选中记录会展示本组件，即使不点「查看全部」打开审计漏洞页，也需回查本项。即使[例外情况下的旧风险通知](#c05-历史风险复核)显示代码扫描风险详情，也属于另一组件。AI Agent 留给 C09。若 C09 发现简易版能打开本组件或对应上游页，必须回查本项。

**验证与后续**　已核对简易版顶栏分支、设置菜单、SSA 结果对比页、审计漏洞表挂载点、SimpleDetect 默认结果标签、相近详情组件和 IRify 对照入口。未启动客户端。

**范围调整前**　清单已将简易版标为不可达，并从待核实清单移除 `YakitAuditRiskDetails`。若 SimpleDetect 结果出现 `ssa-risk` 标签，或 C09 发现简易版能打开本组件或对应上游页，回查本项。

### C08 复核记录

按 `3000410f7` 核对 [YakitRoute.Irify_AI_Code_Audit 对应的 IrifyAiCodeAuditPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1068)。本项判断 yakit、yakitSE、memfit 用户能否打开 AI 代码审计页。**本人已确认这三版在当前正常操作下不可达。** yakitEE、irify、irifyEE 保持可达。本页用 AI 做代码审计。代码审计 `YakRunner_Audit_Code`、AI Agent `AI_Agent`、审计项目管理、代码扫描是另外的页面。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1068) 会直接挂载。本路由在[单例页列表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L619)中。页内快捷键只在本页已打开后生效。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit | [经典菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1349)没有代码审计分组；[NewHome 渲染普通首页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936) | 不能 | 扫描模式和安全专家模式菜单同样没有本页。专家模式额外「更多」只有 WebsocketFuzzer、插件商店、反连、安全工具和数据库。标签栏搜索来自当前社区菜单，[附加项只补资源管理、Yak Runner 和靶场](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L56)。展开菜单的 [AI 代码审计项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L377)只在一级菜单为「代码审计」时渲染。社区自定义[只编辑常用插件](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L555)。普通首页工具箱没有本页。C03 已确认本版可从 SSA 编译历史打开代码审计页；该页 AI 按钮只在 [isIRify()](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/YakRunnerAuditCode.tsx#L988) 时跳到本页，否则走 [openAIForge](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/YakRunnerAuditCode.tsx#L1021)，打开的是 AI 会话里的 `code_audit` 模板。试验性菜单里的 AI Agent 只对 Memfit 显示。 | 不可达 |
| yakitSE | [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | [额外工具和自定义菜单被排除](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)，右侧只保留 [Payload 按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L802)。[标签栏加号只供社区版](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)。简易版[不读取已保存导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)。简易菜单没有首页，IRify 首页不会出现。设置菜单在简易版[提前返回](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)。C03 已确认简易版打不开代码审计页。SimpleDetect 没有跳到本页的入口。 | 不可达 |
| memfit | [Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)只有 AI、插件和数据库，没有代码审计分组 | 不能 | [额外工具只有 Yak Runner](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1723)。标签栏搜索来自 Memfit 菜单，[附加项只补 Yak Runner](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L59)。默认标签是 [AI 会话和知识库](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L543)，[固定标签也不含首页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L672)。展开菜单没有「代码审计」一级项。Memfit 自定义也只编辑常用插件。C03 已确认本版可从 SSA 编译历史打开代码审计页；该页 AI 按钮同样只在 IRify 跳到本页。Memfit 能打开 AI Agent，但当前 AI 会话只在本页已经打开后定位文件或打开报告。 | 不可达 |

**已核实的打开方式（对照）**　IRify 社区版可从[代码审计菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1280)、展开后的[AI 代码审计项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L377)、标签栏搜索，以及 [IRify 首页](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L91)进入。IRify 企业版可从[专家菜单 AI 代码审计](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2232)或 IRify 首页进入。IRify 两版代码审计页的 AI 按钮也会打开本页。yakitEE  的内置专家菜单没有本页，但可从自定义系统功能加入；[PrivateAllMenus 已登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2104)。

**其他路径**　渲染端检索 `Irify_AI_Code_Audit`，打开本页的发送方是 IRify 菜单、IRify 首页、自定义系统功能，以及 IRify 代码审计页的 AI 按钮。`openPage` 对本路由走 [addIrifyAiCodeAuditPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L996)。`send-to-tab` [可以接收本路由](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1697)，当前发送方没有发出该类型。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。社区菜单的已保存导航[只更新常用插件](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L159)。页内快捷键只在本页可见时注册。AI 代码块引用、文件列表、报告完成卡片和操作栏只在本页已经打开后定位文件。

**与代码审计页和 AI Agent 的关系**　yakit 和 memfit 可从设置菜单的 SSA 编译历史打开代码审计页。该页 AI 按钮在非 IRify 时调用 `openAIForge`，随后 [openAIAgentWithForge](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/utils.ts#L276) 打开的是 AI Agent，不是本页。C03 已确认简易版当前操作打不开代码审计页。AI Agent 留给 C09。若 C09 发现简易版能打开 AI Agent，且该会话能打开本页，必须回查本项。若后续发现非 IRify 的代码审计页 AI 按钮改为打开本页，也须回查 yakit 和 memfit。

**验证与后续**　已核对三版菜单、展开菜单、额外工具、标签栏搜索、首页、默认标签、自定义菜单、代码审计页 AI 按钮、AI Agent 页内操作、IRify 对照入口和事件发送方。未启动客户端。

**范围调整前**　清单已将三版标为不可达，并从待核实清单移除 `Irify_AI_Code_Audit`。若非 IRify 的代码审计页 AI 按钮改为打开本页，或 C09 发现简易版能打开 AI Agent 且该会话能打开本页，回查本项。

### C09 复核记录

按 `3000410f7` 核对 [YakitRoute.AI_Agent 对应的 AIAgent](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1092)。本项只判断简易版用户能否打开 AI Agent。**本人已确认 yakitSE 在当前正常操作下不可达。** 原验收中 yakit、yakitEE、irify、irifyEE、memfit 可达。[SCOPE-15](../tasks/00-前期准备/DEV-01-六版页面盘点.md#scope-15-增量复核) 后只保留两版 IRify 和 Memfit 的独立会话。本页是 AI 会话工作台。AI 代码审计 `Irify_AI_Code_Audit`、知识库 `AI_REPOSITORY`、技能编辑 `AddAIForge` 是另外的页面。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1092) 会直接挂载。本路由在[单例页列表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L629)中。`openPage` 对本路由走 [openAIAgentPage](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1044)。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | [额外工具和自定义菜单被排除](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)，右侧只保留 [Payload 按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L802)。[标签栏加号只供社区版](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)。简易版[不读取已保存导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)。简易菜单没有首页。设置菜单在简易版[提前返回](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)。试验性菜单里的 [AI Agent](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1008)只对 [Memfit](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L859) 显示。企业专家菜单和扫描菜单里的 AI 分组已注释，且 [PrivateAllMenus 未登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2188)。C03、C05、C06、C07 已确认简易版打不开代码审计、规则管理、审计漏洞和 SSA 审计风险详情，因此到不了这些页上的 AI 操作。顶栏代码扫描风险详情未开启附加操作。知识库页和技能编辑页只在 Memfit 可达。AI 会话历史恢复[只在 Memfit 执行](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3066)。 | 不可达 |

**已核实的打开方式（对照）**　Memfit 可从 [AI 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1316)、展开后的 [AI Agent 项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L504)、标签栏搜索、[默认标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L543)、试验性菜单、知识库侧栏进入，也可从代码审计和 SSA 审计风险详情的 AI 操作进入。yakit、yakitEE、irify、irifyEE 可从代码审计规则编辑区的 AI 美化进入，需规则内容、匹配 Forge 和参数配置。yakit、yakitEE、memfit 还可从代码审计页的项目 AI 按钮进入；IRify 两版该按钮打开的是 AI 代码审计页。能打开审计漏洞详情附加操作的版本，可点「在 AI Agent 中打开」。

**其他路径**　渲染端检索 `AI_Agent`，打开本页的发送方是 Memfit 菜单、Memfit 试验性菜单、知识库侧栏、技能编辑器保存后执行、代码审计或 SSA 审计风险详情的 `openAIForge`，以及本页内部的会话切换。[openAIForge](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/utils.ts#L257) 查到匹配 Forge 和有效参数后调用 [openAIAgentWithForge](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/utils.ts#L276)，再 [openAIAgentChatTab](../../../app/renderer/src/main/src/pages/ai-agent/historyChat/HistoryChat.tsx#L66)。浏览器配对提醒只在 [Memfit 的 AI 工作台](../../../app/renderer/src/main/src/pages/ai-agent/AIAgent.tsx#L462)挂载，只回到已存在的工作台。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。非 Memfit 恢复页面缓存时会[丢掉 AI_Agent](../../../app/renderer/src/main/src/store/pageInfo.ts#L688)。

**上游页与残留风险**　简易版顶栏风险通知不直接打开 C03 或 C09。C05 的 [toAI](../../../app/renderer/src/main/src/pages/ruleManagement/template.tsx#L776) 没有绑定界面操作。若 C05 可达，验证结果表能否显示 [C07 的 AI 按钮](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1565)。C03 的[规则美化](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/BottomEditorDetails/BottomEditorDetails.tsx#L282)有独立按钮，需规则文本、匹配模板和参数。

**验证与后续**　已核对简易菜单、额外工具、标签栏、默认标签、设置菜单、试验性菜单、企业菜单注释、代码审计、规则编辑器和风险详情的按钮绑定、知识库、技能编辑、会话恢复、浏览器配对提醒和事件发送方。未启动客户端。

**范围调整前**　清单已将简易版标为不可达，并从待核实清单移除 `AI_Agent`。若 C03 或 C07 增加简易版入口，回查本项。

### C10 复核记录

按 `3000410f7` 核对 [YakitRoute.Yak_Java_Decompiler 对应的 YakJavaDecompiler](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1090)。本项判断 yakit、yakitSE、memfit 用户能否打开 Java 反编译页。**本人已确认这三版在当前正常操作下不可达。** yakitEE、irify、irifyEE 保持可达。本页反编译 Java 项目。审计项目管理 `YakRunner_Project_Manager`、代码审计 `YakRunner_Audit_Code`、Yak Runner `YakScript` 是另外的页面。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1090) 会直接挂载。本路由在[单例页列表](../../../app/renderer/src/main/src/routes/newRoute.tsx#L626)中。`openPage` 对本路由走 [addYakJavaDecompiler](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1011)。本页编译完成后可跳到审计项目管理页，这是下游跳转。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakit | [经典菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1349)没有代码审计分组；[NewHome 渲染普通首页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936) | 不能 | 扫描模式和安全专家模式菜单同样没有本页。专家模式额外「更多」只有 WebsocketFuzzer、插件商店、反连、安全工具和数据库。标签栏搜索来自当前社区菜单，[附加项只补资源管理、Yak Runner 和靶场](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L56)。展开菜单的 [Java 反编译项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L413)只在一级菜单为「代码审计」时渲染。社区自定义[只编辑常用插件](../../../app/renderer/src/main/src/pages/customizeMenu/CustomizeMenu.tsx#L555)。普通首页[工具箱](../../../app/renderer/src/main/src/pages/home/Home.tsx#L165)没有本页。设置菜单没有本页。Yak Runner 文件树不跳到本页。 | 不可达 |
| yakitSE | [简易版固定菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库；启动时[请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | 不能 | [额外工具和自定义菜单被排除](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)，右侧只保留 [Payload 按钮](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L802)。[标签栏加号只供社区版](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L4826)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)。简易版[不读取已保存导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)。简易菜单没有首页，IRify 首页不会出现。设置菜单在简易版[提前返回](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)。SimpleDetect 没有跳到本页的入口。 | 不可达 |
| memfit | [Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)只有 AI、插件和数据库，没有代码审计分组 | 不能 | [额外工具只有 Yak Runner](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1723)。标签栏搜索来自 Memfit 菜单，[附加项只补 Yak Runner](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/FirstTabRouteMenu/utils.ts#L59)。默认标签是 [AI 会话和知识库](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L543)，[固定标签也不含首页](../../../app/renderer/src/main/src/routes/newRoute.tsx#L672)。展开菜单没有「代码审计」一级项。Memfit 自定义也只编辑常用插件。Yak Runner 文件树不跳到本页。 | 不可达 |

**已核实的打开方式（对照）**　IRify 社区版可从[代码审计菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1296)、展开后的[Java 反编译项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L413)、标签栏搜索，以及 [IRify 首页快捷入口](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L453)进入。IRify 企业版可从[专家菜单 Java 反编译](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2236)或 IRify 首页进入。yakitEE  的内置专家菜单没有本页，但可从自定义系统功能加入；[PrivateAllMenus 已登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2182)。

**其他路径**　渲染端检索 `Yak_Java_Decompiler`，打开本页的发送方是 IRify 菜单、IRify 首页和自定义系统功能。`send-to-tab` 不接收本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。社区菜单的已保存导航[只更新常用插件](../../../app/renderer/src/main/src/pages/layout/publicMenu/PublicMenu.tsx#L159)。本页编译完成后的[查看提示](../../../app/renderer/src/main/src/pages/yakJavaDecompiler/RunnerFileTree/RunnerFileTree.tsx#L326)打开的是审计项目管理页，不是从其他页跳进本页。

**与 C01 的关系**　C01 已确认 yakit、yakitSE、memfit 打不开审计项目管理页。本项已确认这三版仍打不开本页，C01 结论保持不变。

**验证与后续**　已核对三版菜单、展开菜单、额外工具、标签栏搜索、首页、默认标签、自定义菜单、设置菜单、Yak Runner 文件树、IRify 对照入口和事件发送方。未启动客户端。

**范围调整前**　清单已将三版标为不可达，并从待核实清单移除 `Yak_Java_Decompiler`。C 组 10 项均已确认。C01 结论保持不变。
