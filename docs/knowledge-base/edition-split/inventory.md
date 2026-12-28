# 页面归属与证据

基线 `3000410f7`，范围和验收结果见 [DEV-01 交付检查](../../edition-split/tasks/DEV-01.md#交付检查)。先查[六版清单](../../edition-split/inventory/index.html)和[公共决策](../../edition-split/README.md#公共决策记录)，再按编号追查[复核证据](../../edition-split/tasks/DEV-01.md#逐项清单)。早期结论和 `original` 只用于对照。

- [底稿](../../edition-split/archive/step-0.md#01-结果与验收)和[源码复核](../../edition-split/archive/step-0.md#02-六版证据复核)区分页面、实现和入口。共用组件要按实际挂载位置分别查。
- [B 组](../../edition-split/records/review-ab.md#b01b12-二次复核)覆盖 12 项、72 格。按 [SCOPE-23](entry-points.md#dnslog-独立页) 保留 IRify 社区版的 B07 DNSLog 独立页。共用菜单路径的 `editions` 包含 `yakit`、`irify`、`memfit`，这条路径只计一次。Memfit 的菜单内嵌 Codec 在 `otherPaths` 单列。B10、B12 到 B02 按来源分别登记，每版只计一个可达页面。
- [C 组](../../edition-split/records/review-c.md#c01c10-二次复核)覆盖 9 个路由和 1 个直接视图，共 60 格。SCOPE-07 后原有 29 格可达、31 格不可达。SCOPE-15 后 21 格可达、39 格不可达，C09 独立 AI 会话仅两版 IRify 和 Memfit 保留。C01～C08、C10 仅两版 IRify 保留，C07 风险详情按直接视图计。

- [SCOPE-24 工作树](ai-resources.md#会话工作树)仅两版 IRify 和 Memfit 保留。核对 2 条 Memfit 菜单和搜索入口、1 条共用的会话入口，以及从工作树返回 AI 会话的 2 条路径。往返跳转不能单独证明可以首次进入。

## 页面、实现和入口

查当前版本用 [pages.json](../../edition-split/inventory/pages.json)，在 `routes` 中同时核对路由键、组件和实现路径。具体入口看 `paths`，每版判定看 `editions`。追溯初版看[底稿对账](../../edition-split/archive/step-0.md#01-结果与验收)。旧记录 `original` 缺失不能单独证明本版无法打开。

**清单状态**　[六版总览](../../edition-split/inventory/index.html)、单版清单、[两版对比](../../edition-split/inventory/index.html#compare)、[直接视图](../../edition-split/inventory/index.html#side)及详情里的版本切换按钮按[同一规则](../../edition-split/inventory/build.mjs#L346)显示“可达”“待移除”“不可达”。点击“不可达”可查[具体原因](../../edition-split/inventory/build.mjs#L610)，包括产品明确不提供、未发现正常入口和随上游页面移除。若有新记录待核实，单独显示，避免误算为不可达。

**筛选和对比**　总表只要有一个版本符合就保留该行。单版按展示状态分别计数和筛选。只有可达项显示入口摘要。两版对比选择“仅看差异”时，同一页在一版待移除、另一版不可达也会列出。

**清单搜索**　单版、两版对比和总览的[入口关键词](../../edition-split/inventory/build.mjs#L604)只匹配对应版本已核实且未排除的路径。功能名、路由和组件仍可独立检索。查已排除但源码仍有的入口，用[拆版对照](../../edition-split/inventory/index.html#review)。该页还会[搜索详情中适用于本版的分组标题和操作说明](../../edition-split/inventory/build.mjs#L762)。搜「进行 AI 审计」可找到两版 Yakit 的独立 AI 会话，搜「Java 反编译 → 编译进度」只在企业版命中这条会话记录。

**入口摘要**　[清单](../../edition-split/inventory/build.mjs#L686)默认展示本版第一条已核实路径。维护 `paths` 时把首次可用的入口排在依赖已有标签的操作之前。例如 Memfit 可从 HTTP History 进入 Web Fuzzer，已有标签才能右键恢复历史配置。回归样例见 [PLAN-03](../../edition-split/tasks/PLAN-03.md#清单复验)。

| 改动点 | 影响范围 | 回归检查 |
| --- | --- | --- |
| 只按路由键合并 | [两种首页](startup.md)可能互相覆盖 | 搜索 `NewHome`，应保留两个不同组件 |
| 只按组件合并 | [AI 新增和编辑](ai-resources.md)会丢失模式差异 | 检查相同编辑器的两个路由及 `isModify` |
| 只看菜单 | 会漏掉启动、消息、历史恢复和[直接视图](views.md) | 对照 `startup`、`otherPaths`、`implementationAudit.directViews` 与 `windows` |
| 改变一个共用入口或上游版本条件 | 依赖它的下游页面可能失去唯一入口 | 查 `paths[].from` 和其他调用方，逐版核对替代路径，再更新归属和待查项 |

## 清单更新

在产品范围内，有完整入口才判为可达。正常入口已排除或产品明确排除的页面标为不可达，写清原因。产品已排除但源码仍能跳转时，保留原始证据和回归要求。证据不足且无明确产品决定时保留待核实。某条路径待查时，其他已核实的入口仍可证明页面可达。页面能否进入与模块是否打入安装包需要分别验证。

修改判定后同步 `implementationAudit.reconciliation.merged` 的版本格统计。先按仓库的 Prettier 规则格式化 `build.mjs` 和 `pages.json`，再从仓库根目录运行 `node docs/edition-split/inventory/build.mjs`。生成器会核对明细与汇总并覆盖 [index.html](../../edition-split/inventory/index.html)。[格式化忽略规则](../../../.prettierignore)已排除这个生成页，避免反复改写内嵌数据。请勿手改生成页。

改动生成器后，按函数名复查本页的行号链接。[checkSources](../../edition-split/inventory/build.mjs#L30) 会跳过历史字段 `original`，只检查当前源码引用的 `#L` 行存在且非空。调整路由时，用 `newRoute.tsx` 中的 `case YakitRoute.*` 核对 `implementationAudit.routeEnums.renderCaseWithoutOwnRow[].caseLine` 和对应的 `sources`。说明文字直接描述结论，行号统一放在证据字段。

[ownership 和 trigger](../../edition-split/inventory/build.mjs#L362) 负责归属和入口筛选。生成成功后仍要复查受影响版本的实际条件和待核实分组。

**增量怎么写**　按[复核分工](../../edition-split/README.md#基线与增量复核)先查本分支，合并后再查实际合入的代码。用任务卡或知识条目追溯局部复核的提交及证据，完整基线保持不变。 [PLAN-01 第 5 项](../../edition-split/tasks/PLAN-01.md#验收)留到正式开工时，比较 `baseline.projectCommit` 与实际开工提交，并核对本地改动和最新产品答复。沿用未受影响的结论，复核变化涉及的版本、入口与共用代码。

- 新入口先查来源版本、触发条件和目标实现，再查其他入口。涉及共用组件或上游消失时，分别确认哪些版本还能进入。对照 `paths`、视图 `entries` 或 `startup`，同步证据和[拆版对照](#拆版对照)。产品已排除的版本即使仍有跳转，也不能计入已保留的入口。
- 只改部分版本时，按受影响的版本拆开共用的 `splitReview` 规则，避免覆盖其他版本。已有要求落地后，核实旧入口、正常替代路径和共用功能，再把对应项转为“回归验证”，注明未做的运行检查。若仍有缺口，保留待处理。
- 多人改到同一功能时，由约定的写入者合并证据和 JSON，重新生成 HTML，逐版核对命中项、相邻版本和统计。将结果回链到原卡或主题，未解决的项保留接手人。见[两例走查](../../edition-split/tasks/PLAN-04.md#走查结果)。

### 清单自动化测试

[CI 的通用测试筛选](../../../scripts/ci-select-vitest-tests.js#L127)不包含这个文档目录。在仓库根目录单独运行 `yarn test:vitest run --config docs/edition-split/inventory/vitest.config.mjs --no-cache`。[独立配置](../../edition-split/inventory/vitest.config.mjs)只运行[清单用例](../../edition-split/inventory/__test__/build.test.mjs)。测试在内存中生成页面，检查数据校验、搜索、分版筛选和详情切换，不覆盖 `pages.json` 或 `index.html`。

- 路由要填 `route`，直接视图要填 `identifier`，两者都要填 `component` 和 `path`。启动与工作区记录不要求组件。
- 每个待核实版本格都要在 `implementationAudit.reconciliation.unresolved` 中出现一次。用标识和组件定位唯一实现，写清版本和缺少的证据。同一实现的不同版本可以分别说明。
- 查看「账号权限」分组时，路由可用已核实的 `paths` 作对照。弹窗等直接视图按 `entries` 核对入口，详情显示当前版本的待核实原因和下一步。

### 拆版对照

[打开拆版对照](../../edition-split/inventory/index.html#review)默认看「待处理合计」。产品复核时同时看「待移除」「已要求但缺入口」和「其他调整」。可达页面也可能有按钮要去掉，例如 [Memfit 的端口表和域名表](../../edition-split/records/product-questions.md#q06-资产操作复核)。这类调整在「产品要求」里写清操作位置和按钮名，点击记录可查当前源码、原判定和依据。

每个实现或行为在一个版本计一条。“待移除”表示产品已排除、开发还需移除入口，仍按拆版目标计入“不可达”。清单和详情中，这类记录只标“待移除”。

| 要回答的问题 | 如何维护 |
| --- | --- |
| 产品要求是什么 | `splitReview` 的 `requirement` 写已确认范围或明确标注的待确认事项，`basis` 引用 [SCOPE 决定](../../edition-split/README.md#公共决策记录)或[问题编号](../../edition-split/records/product-questions.md#答复记录)。未单独约定时沿用盘点，不推断产品已逐项确认。 |
| 现在能否进入 | `current` 写基线操作、条件和限制。已排除的独立页逐版查，区分正常入口、旧协议、历史配置或无正常入口。保留项可沿用已核实路径。证据复用对应版本的 `review.sources`、`sources` 和路径记录。 |
| 拆版时做什么 | `kind` 用于筛选，`action` 写操作与回归边界。待处理只合计“待移除”“缺少入口”“其他调整”。仅回归、沿用盘点和需要确认单列。已知行为不符合要求时记为待处理。缺少证据或产品答复时才记为需要确认，旧的待核实页面和行为也会进入该组。 |

**详情里的入口分组**　[生成器](../../edition-split/inventory/build.mjs#L1136)合并页面和 `splitReview` 中的 `entryGroups`，详情和拆版对照搜索共用同一份分版结果。沿用盘点的页面可直接补入口说明，例如[流量分析器](entry-points.md#ai-工作区与-http-流量)在 Yakit、Yakit EE 和 Memfit 的入口。每组默认适用于该条记录的所有版本，`editions` 可限定其中一部分。例如[独立 AI 会话](ai-resources.md#q02-独立-ai-会话的现有入口)仅在 Yakit 企业版额外列出审计项目管理和 Java 反编译。“当前行为”说明源码中的实际表现，不代表产品新增了保留或移除的要求。分组本身不增加统计条数。已核实的入口在 `paths` 中另计。

[匹配规则](../../edition-split/inventory/build.mjs#L151)按 `targets` 和 `editions` 展开。独立页用路由键，同一路由有多种实现时加 `component`。直接视图用 `identifier`，启动行为用名称。每个版本格只匹配一条规则。每次改动核对相关要求与实际入口，原 `status`、`paths` 和 `original` 仍各管原有内容。生成时会检查重复、歧义和排除依据。回归样例见 [PLAN-03](../../edition-split/tasks/PLAN-03.md#验收)。

### 0.7 交付字段

本次验收覆盖六版静态盘点。正式拆版前按[基线与增量复核](../../edition-split/README.md#基线与增量复核)核对最新源码和产品决定。运行联调与安装包验证另行开展。

[DEV-01 交付检查](../../edition-split/tasks/DEV-01.md#交付检查) · [六版清单](../../edition-split/inventory/index.html) · [原始数据](../../edition-split/inventory/pages.json)

| 要查的内容 | 读取方式 |
| --- | --- |
| 版本与基线 | 以 `baseline.projectCommit` 为源码基线，`sourceCommit` 仅标记旧 HTML。按 `editions` 的六个键分别查，不用产品家族替代版本。 |
| 独立页面 | `routes` 用 `route + component + path` 唯一定位。按 `editions[版本].status` 取归属。入口取 `paths` 中包含该版本、已核实且没有 `resolution` 的记录。沿 `from` 回查来源，按 `sources` 定位文件和行号。SCOPE-15 已将 13 条从独立 AI 会话出发的路径中 yakit、yakitEE 的记录由 `pendingEditions` 转入 `excludedEditions`，保留其他版本原有判定。完全被排除的旧路径保存在 `scopeExcludedPaths`。 |
| 旧路径 | 保留原状态的 14 条路径已有 `resolution`，查看其中的结论、理由和依据。只筛 `status` 会误报待核实。H 组 24 项是专项复核数，不等于所有入口记录数。 |
| 弹窗和页内工具 | 在 `implementationAudit.directViews` 里按各版 `entries` 的 ID 查同条记录的入口详情。另查 `otherPaths` 的两个页内工具。它们不增加路由数。 |
| 启动和工作区 | 按 `startup` 的行为名称和版本定位，部分行为的 `identifier` 为空。读 `review.description`，沿用原文时读 `original.description`，当前源码依据用 `review.sources`。已核实包含确认无入口。 |
| 窗口与候选项 | `implementationAudit.windows` 记录创建点、入口和视图。对照 `routeEnums`、`coveredByExisting`、`exclusions` 和 `otherWindowCreators` 查未单列候选的去向。原清单补充信息见 `extras`。 |

**直接视图复查**　六版已确认的[风险详情编辑器入口](entry-points.md#编辑器插件打开单插件执行)还关联四条有条件的弹窗路径。变动后回归 [旧 codec 参数和 AI 配置](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1454)、[context-menu 参数](../../../app/renderer/src/main/src/pages/manageRightClickPlugins/ContextMenuExecutionHost.tsx#L224)和[无右键动作时获取插件](../../../app/renderer/src/main/src/components/yakitUI/YakitEditor/YakitEditor.tsx#L584)。有动作但全部禁用与查询为空分开验证。各路径条件和证据见[弹窗与直接视图](../../edition-split/inventory/index.html#side)。

## 拆分实施约束

[DEV-01 D/F 二次复核](../../edition-split/records/review-df.md#df-二次复核)、[G01、G02 二次复核](../../edition-split/records/review-gi.md#g01g02-二次复核) 已确认。基线 `3000410f7`，静态核对。D01～D03、F01～F08、G01、G02 的页面矩阵以复核时为准，D03 的 Memfit 归属已由 [SCOPE-09](entry-points.md#弱口令检测页) 更新，G01 已由 [SCOPE-18](entry-points.md#分享导入与工作区分发) 改为六版均排除。待核实表示证据不足。不可达和待核实都不能单独作为删除代码的依据。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1025)、[插件下载刷新](../../../app/renderer/src/main/src/pages/plugins/utils.ts#L457)、[HeardMenu 读取已保存导航](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L192)、[PrivateAllMenus 还原](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenuType.ts#L235) | irifyEE 的 D01～D03，以及 B 组已记录的历史导航风险 | 按 [SCOPE-13](menu.md#企业菜单读写) 验证 irifyEE 刷新和重进后仍隐藏不支持的旧项，原始配置不丢失，旧导航不能打开受限页面。IRify 社区版走 PublicMenu，已保存导航只更新常用插件。 |
| [PortTable 从 PortAssetPage 导入](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L14)、[SimpleDetect 从 NewPortScan 导入默认配置](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L23) | 可达版本的端口表、简易版 SimpleDetect | 移除 `DB_Ports` 或 `Mod_ScanPort` 路由前，先分离公共组件和配置。简易版 SimpleDetect 仍应能启动扫描。 |
| [头像菜单 platform 与角色](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)、[私有域设置](../../../app/renderer/src/main/src/pages/settings/settingsContent/general/GeneralSettings.tsx#L175)、[社区版 token 恢复](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L196) | F01～F08 的头像菜单页 | 维持标准登录场景判定。实际裁剪前明确私有域和旧 token 恢复是否限制到对应版本。平台或角色变化时按各 F 项回查。 |
| [DynamicControl.tsx](../../../app/renderer/src/main/src/pages/dynamicControl/DynamicControl.tsx#L352)、[UserMenuModals](../../../app/renderer/src/main/src/components/layout/userMenu/UserMenuModals.tsx#L20)、[MainOperator 远程控制](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L45)、[OnlineJudgment](../../../app/renderer/src/main/src/pages/plugins/onlineJudgment/OnlineJudgment.tsx#L19) | F03 远程管理、L03 发起远程、F08 插件商店和笔记页登录判断 | 不要整文件剔除 `DynamicControl.tsx` 或 `OnlineJudgment`。简易版非 admin 的发起远程弹窗和公共登录判断仍需保留。 |
| [刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1025)、[PrivateAllMenus 的 MITMHacker](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2002)、[MITMPage](../../../app/renderer/src/main/src/pages/hacker/httpHacker.tsx#L11)、[HTTPFuzzerPage 引用](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L229)、[RuleManagement 引用](../../../app/renderer/src/main/src/pages/ruleManagement/RuleManagement.tsx#L58) | irifyEE 的 G02、六版 MITM 共享组件 | 按 [SCOPE-13](menu.md#企业菜单读写) 验证 irifyEE 刷新后不能从旧导航打开 MITM V2，保留原始配置。不要按 `pages/mitm` 目录整块剔除。G01 的 `HTTPHacker` 未登记进 PrivateAllMenus。 |

### 跨功能回归

范围按[公共决策](../../edition-split/README.md#公共决策记录)执行，细节按功能查找，避免重复维护各版本的判定。

| 关联项 | 回归重点 |
| --- | --- |
| [MITM 与旧分享](entry-points.md#分享导入与工作区分发) · SCOPE-02、08、18、19 | 不支持的 MITM 分享提示后停止。六版下线 V1，H11、H12 只留作回归依据。V2 及 H13、H14 仅计两版 Yakit。总览可按“六版均排除”查旧实现，已排除路径查 `scopeExcludedPaths`。 |
| [WebSocket Fuzzer 与流量详情](entry-points.md#报文编辑器发送到-websocket-fuzzer) · SCOPE-11～13 | 两版 IRify 保留独立分析器，和简易版一样排除两种发包工具。旧菜单项隐藏并保留配置。 |
| [Web Fuzzer 与 I01～I03](entry-points.md#web-fuzzer-产品范围与联动scope-03) · SCOPE-03～06 | 区分独立页和共用流量组件。检查历史恢复、引擎推送、旧分享及字典选择器。 |
| [审计与 AI](entry-points.md#审计独立页产品范围scope-07) · SCOPE-07、[SCOPE-10](../../edition-split/records/product-questions.md#scope-10-复核)、[SCOPE-14](../../edition-split/records/product-questions.md#scope-14-复核)、[SCOPE-15](../../edition-split/records/product-questions.md#scope-15-复核) | 两版 IRify 保留两个 SSA 页面、C01、C07、C08、C10 和手动迁移入口。两版 Yakit 去掉独立 AI 会话，保留内嵌 AI。 |
| [简易版安全检测](startup.md#simpledetect-自动打开) · SCOPE-08 | H01 首次打开项目未自动进入，手动入口可用。不要根据打开请求推断首屏已显示。 |
| [弱口令与资产操作](entry-points.md#弱口令检测页) · SCOPE-09、20 | Memfit 排除弱口令检测页，保留两张资产表。两表到 `PoC` 和 `Mod_Brute` 的路径均排除 Memfit，`PoC` 仍可从其他功能进入。 |
| [插件编辑器和 BAS 实验室](startup.md#db_chaosmaker) · SCOPE-21 | 两个独立页均列入“六版均排除”。总表中 Memfit 标为“待移除”，其余五版标为“不可达”，详情说明未发现正常入口。检查新建插件和共用编辑器。 |
| [MCP 调用历史与设置](entry-points.md#mcp-调用历史) · SCOPE-16、17 | 便携版排除历史页及整个 Yak MCP 面板。`Settings` 仍可达，面板限制见 `editions.yakitSE.review.condition`，不另计路由。 |
