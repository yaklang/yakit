# DEV-01 六版页面归属盘点

**🟢 已验收 · 7/7 · SCOPE-24 已静态复验**　[打开六版清单](../inventory/index.html) · [查看启动与工作区](../inventory/index.html#startup) · [返回 PLAN-01](PLAN-01.md)

负责人为发起人，分支为 `split-edition-1`。[汇报阶段 01 功能盘点](../progress-brief.md) · [计划与分工](PLAN-01.md#个人范围) · [公共决策](../README.md#公共决策记录)

## 当前交接

- **目标**　为步骤 1.1 提供六版页面、入口及源码依据。盘点基线为 `3000410f7`。
- **已确认**　发起人已于 2026-12-23 验收 [0.7 交付结果](#交付检查)，步骤 0 全部完成。2026-12-24 收到 [Q01～Q07 答复及便携版 MCP 范围决定](../records/product-questions.md#答复记录)，仅复核受影响范围。
- **进度**　专项复核覆盖 41 项功能、24 条打开路径。另有 20 项启动与工作区行为，六版共 120 格均已核实。2026-12-28 按 [SCOPE-24](#工作树入口复核) 更新[六版统计](#六版结果)，IRify 社区版、企业版及 Memfit 分别保留 38、39、44 个独立页。已补录 [I02 内嵌 AI 入口](#i02-内嵌-ai-入口复核)。
- **下一步**　正式开工时按 [PLAN-01 第 5 项](PLAN-01.md#验收)复核基线以来的变化，确认第一阶段分工及清单接收人。步骤 1.1 尚未启动。

**按需查证**　[验收结论和后续回归](#交付检查) · [七个步骤](#步骤) · [六版统计](#六版结果) · [产品答复后的变化](#scope-10-增量复核) · [启动与工作区](#还要核对什么) · [按编号查证据](#逐项清单)

## 工作树入口复核

- **当前源码**　2026-12-28 按 `master` 的 `d1ad75637` 复核[会话工作树](../../knowledge-base/edition-split/ai-resources.md#会话工作树)。开启默认关闭的 Coding Agent 后，Memfit 可从菜单、标签搜索或独立 AI 会话进入，两版 IRify 和 Yakit 社区版、企业版可经独立 AI 会话进入。简易企业版未找到正常入口。
- **范围决定**　发起人确认 [SCOPE-24](../records/product-questions.md#scope-24-复核)，两版 IRify 和 Memfit 保留工作树。Yakit 社区版、企业版待移除，简易企业版不可达。已补录工作树 3 条入口及返回 AI 会话的 2 条路径，联查 [K03 标签搜索](../../knowledge-base/edition-split/menu.md#新建标签)。
- **本地验证**　清单生成、[29 项清单测试和六版复验](PLAN-03.md#工作树清单复验)通过。此前设置、菜单、搜索、会话跳转和工作树页面的 32 项定向测试通过。未启动客户端，完整基线不变。

## 0.7 汇总、筛选与交付

### 交付检查

| 检查项 | 当前结果 |
| --- | --- |
| 页面归属 | 77 个路由实现、13 个直接视图共 540 个版本格。按拆版目标，298 格可达、242 格不可达、0 格待核实。**这 242 格在清单里分为 46 格「待移除」和 196 格「不可达」。** 另核对 7 个窗口、2 个页内工具。[查看明细](#六版结果) |
| 数据与筛选 | 生成校验通过。逐格对照详情，六版共 54 组归属与入口组合、15 对版本差异均与 JSON 一致。[查看抽查方法](#六版结果) |
| 未决项 | [SCOPE-24 增量](#工作树入口复核) 后，页面归属、打开路径和启动行为均无待核实项。[Q01～Q07](../records/product-questions.md#答复记录)均已确认。14 条保留旧状态的路径已有处理结论。下方列出需要后续回归的事项。 |
| 验收与接收 | 发起人于 2026-12-23 验收初版，2026-12-24 验收 [SCOPE-10～20 增量](#scope-10-增量复核)及 [PLAN-02](PLAN-02.md#当前交接)。步骤 1.1 接收人留到[开工增量复核](PLAN-01.md#验收)时确定。 |

**供步骤 1.1 接收**　[六版清单](../inventory/index.html) · [pages.json](../inventory/pages.json) · [交付字段和读取规则](../../knowledge-base/edition-split/inventory.md#07-交付字段) · [源码基线和抽查结果](#六版结果) · [拆分实施约束](../../knowledge-base/edition-split/inventory.md#拆分实施约束)。跨工作区交接时核对[实际共享的分支和提交](../README.md#同事首次加入)。

**后续回归**　简易版首次打开项目仍未自动打开安全检测，手动入口可用（H01）。H04 需在支持工作区交接的引擎上分别验证恢复与前台切换。H11、H12 验证旧分享不能打开 V1，H13、H14 仅在两版 Yakit 验证 V2 导入及定位。真实分享尚未联调。产品排除的页面在旧菜单、历史导航或分享中仍可能有跳转。拆版时检查目标路由和共享依赖。静态盘点不验证安装包内容。

**验收后更正**　原清单将简易版失去分析器入口的说明套用到了两版 IRify，已按 [SCOPE-11、12](#q03q05-增量复核) 分开说明。另同步 [H17 对比器](../../knowledge-base/edition-split/entry-points.md#报文编辑器发送到对比器)、[H23 模型设置](../../knowledge-base/edition-split/entry-points.md#ai-模型选择器打开设置)及 [H25 引擎推送](../../knowledge-base/edition-split/entry-points.md#引擎事件打开-web-fuzzer)的适用版本。历史复核表保留当时的源码判定。

### 启动与工作区复核记录 <a id="还要核对什么"></a>

- [x] J01 企业授权激活 · [六版复核结果](../records/review-startup.md#j01-企业授权激活) · [知识条目](../../knowledge-base/edition-split/startup.md#企业授权激活)
- [x] J02 企业域配置与登录 · [六版复核结果](../records/review-startup.md#j02-企业域配置与登录) · [知识条目](../../knowledge-base/edition-split/startup.md#企业域配置与登录)
- [x] J03 插件下载提示 · [六版复核结果](../records/review-startup.md#j03-插件下载提示) · [知识条目](../../knowledge-base/edition-split/startup.md#插件下载提示)
- [x] J04 AI 工作台外壳 · [六版复核结果](../records/review-startup.md#j04-ai-工作台外壳) · [知识条目](../../knowledge-base/edition-split/startup.md#ai-工作台外壳)
- [x] J05 项目数据迁移 · [六版复核结果](../records/review-startup.md#j05-项目数据迁移) · [知识条目](../../knowledge-base/edition-split/startup.md#项目数据迁移)
- [x] J06 版本更新说明 · [六版复核结果](../records/review-startup.md#j06-版本更新说明) · [知识条目](../../knowledge-base/edition-split/startup.md#版本更新说明)
- [x] K01 自定义菜单 · [六版复核结果](../records/review-menu.md#k01-自定义菜单) · [知识条目](../../knowledge-base/edition-split/menu.md#自定义菜单)
- [x] K02 菜单显示与隐藏 · [六版复核结果](../records/review-menu.md#k02-菜单显示与隐藏) · [知识条目](../../knowledge-base/edition-split/menu.md#菜单显示与隐藏)
- [x] K03 新建标签 · [六版复核结果](../records/review-menu.md#k03-新建标签) · [知识条目](../../knowledge-base/edition-split/menu.md#新建标签)
- [x] K04 菜单栏资源导入 · [六版复核结果](../records/review-menu.md#k04-菜单栏资源导入) · [知识条目](../../knowledge-base/edition-split/menu.md#菜单栏资源导入)
- [x] L01 修改密码 · [六版复核结果](../records/review-account.md#l01-修改密码) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单修改密码)
- [x] L02 上传数据 · [六版复核结果](../records/review-account.md#l02-上传数据) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单上传数据)
- [x] L03 发起远程 · [六版复核结果](../records/review-account.md#l03-发起远程) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单发起远程)
- [x] L04 账号用量与充值 · [六版复核结果](../records/review-account.md#l04-账号用量与充值) · [知识条目](../../knowledge-base/edition-split/views.md#账号用量与充值)

[启动与工作区](../inventory/index.html#startup)的 20 项行为在六版共 120 格，全部核实。原始清单 69 格中沿用 29 格、修正 40 格，另补录 51 格。确认无入口也计为已核实。J、K、L 三组列出 14 项专项复核。另 6 项为启动项目管理、工作台菜单、初始标签、账号登录、消息中心和移动端控制，详见同一清单。

| 分组 | 行为 | 待核实格 | 核对重点 |
| --- | --- | ---: | --- |
| 启动与提示 | ✅ [J01～J06 已确认](../records/review-startup.md) | 0 | 已同步清单和知识库 |
| 菜单与标签 | ✅ K01～K04 已确认 | 0 | 已同步清单和知识库 |
| 账号操作 | ✅ L01～L04 已确认 | 0 | 已同步清单和知识库 |

## 步骤

- [x] 0.1 提取六版底稿并对账 · [依据](../archive/step-0.md#01-结果与验收) · [页面与实现](../../knowledge-base/edition-split/inventory.md#页面实现和入口) <a id="01-结果与验收"></a>
- [x] 0.2 复核原六版入口证据 · [依据](../archive/step-0.md#02-六版证据复核) · [归属与证据](../../knowledge-base/edition-split/inventory.md) <a id="02-六版证据复核"></a>
- [x] 0.3 范围调整确认 · [依据](../archive/step-0.md#03-范围调整确认) · 独立 BreachTrace 不纳入本轮拆版 <a id="03-范围调整确认"></a>
- [x] 0.4 补查非菜单和动态入口 · [依据](../archive/step-0.md#04-补查非菜单和动态入口) · [非菜单入口](../../knowledge-base/edition-split/entry-points.md) <a id="04-补查非菜单和动态入口"></a>
- [x] 0.5 补齐页面实现、弹窗与窗口 · [依据](../archive/step-0.md#05-补齐页面实现弹窗与窗口) · [设置与窗口分发](../../knowledge-base/edition-split/views.md)、[首页实现](../../knowledge-base/edition-split/startup.md#newhome) <a id="05-补齐页面实现弹窗与窗口"></a><a id="弹窗与窗口配对"></a>
- [x] 0.6 合并结果，复核争议项 · [依据](../archive/step-0.md#06-合并结果复核争议项) · [AI 会话与资源编辑](../../knowledge-base/edition-split/ai-resources.md)、[旧入口与兼容](../../knowledge-base/edition-split/entry-points.md) <a id="06-合并结果复核争议项"></a>
- [x] 0.7 汇总、筛选与交付 · [交付检查](#交付检查) · [交付字段](../../knowledge-base/edition-split/inventory.md#07-交付字段) · [清单维护](../../knowledge-base/edition-split/inventory.md#清单更新)

[0.1～0.6 阶段记录](../archive/step-0.md) · [0.1～0.5 交叉复核](../archive/step-0.md#0105-复核) · [底稿来源与对账](../archive/step-0.md#01-结果与验收) · [详细执行方案](../archive/plan-basis.md#步骤-0-执行计划) <a id="0105-复核"></a>

## 六版结果

下表按「实现 × 版本」统计 SCOPE-24 后的拆版目标，启动行为单列。[六版清单](../inventory/index.html)把仍需处理入口的 46 格单列为「待移除」，下表已将它们计入「不可达」。[查看三种状态的统计](PLAN-03.md#工作树清单复验)

| 范围 | 可达 | 待核实 | 拆版后不可达（含待移除） |
| --- | ---: | ---: | ---: |
| 77 个路由实现（76 个路由键） | 236 | 0 | 226 |
| 13 个直接视图 | 62 | 0 | 16 |

<details>
<summary>展开六版筛选结果和抽查方法</summary>

**本次检查**　完整基线 `3000410f7`，工作树增量及源码引用按 `d1ad75637` 核对，工作区的 `app/`、`cli/` 无新增或修改。生成器校验通过，共 2,576 处当前源码位置。另对照 TypeScript 枚举和路由渲染分支，82 个枚举中 79 个有渲染分支，其中 76 个路由键独立列出。3 个没有渲染分支，另 3 个有分支但未单列，已逐个核对[分支行号](../../knowledge-base/edition-split/inventory.md#清单更新)，去向见清单「盘点依据」。两组 AI 编辑器按新增和修改路由分别保留。已检查实现重复、可达依据、不可达理由及入口来源。

**入口检查**　现有 565 条已核实路由入口，含[工作树与 AI 会话之间的双向入口](#工作树入口复核)及 [Web Fuzzer 内嵌 AI 发包统计卡片](#i02-内嵌-ai-入口复核)的有条件跳转。SCOPE-21 将 Memfit 两条试验性菜单路径移入 `scopeExcludedPaths`。SCOPE-18 将 V1 的 7 条路径移入 `scopeExcludedPaths`，补记 2 条 V2 路径。Q01 的 3 条自定义菜单入口和 2 条编译进度跳转已转入 `scopeExcludedPaths`，原始依据保留。13 个直接视图共 30 条入口，已将原先未关联版本的 4 条插件弹窗路径补到六版详情，详见[直接视图复查](../../knowledge-base/edition-split/inventory.md#07-交付字段)。未改变页面归属。另复查 18 个已有条目覆盖的候选、19 个排除项和 2 个其他窗口创建点。

**筛选检查**　用 jsdom 加载生成页，逐版核对筛选结果与 JSON 的行集合。下表只计路由实现，独有、部分共用和共有三列相加等于可达数，后三种入口分类亦如此。

| 版本 | 可达 | 独有 | 部分共用 | 六版共有 | 仅菜单 | 仅非菜单 | 两者都有 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| yakit | 47 | 0 | 34 | 13 | 11 | 7 | 29 |
| yakitEE | 47 | 0 | 34 | 13 | 11 | 6 | 30 |
| yakitSE | 21 | 2 | 6 | 13 | 6 | 7 | 8 |
| irify | 38 | 0 | 25 | 13 | 12 | 15 | 11 |
| irifyEE | 39 | 1 | 25 | 13 | 14 | 14 | 11 |
| memfit | 44 | 8 | 23 | 13 | 19 | 16 | 9 |

**抽查方法**　打开[企业版](../inventory/index.html#yakitEE)，保持「可达」。选「单版独有」得到 0 项，选「部分共用」得到 34 项，另有 13 项六版共有。重置后选「仅非菜单」得到 6 项。搜索 `NewHome` 在总表显示 Home、IRifyHome 两行。在总表搜 `DB_ChaosMaker` 或 `Beta_DebugMonacoEditor`，应看到 Memfit “待移除”、其他五版“不可达”。点开“不可达”可查未发现正常入口的依据。H04 只出现在 yakit、yakitEE 的 Web Fuzzer 详情。

**复验记录**　生成页内嵌数据与 JSON 一致。逐格检查 540 个页面与直接视图的状态、入口或排除理由及源码依据，以及 120 个行为版本格。原验收时 L04 和插件弹窗相关的 13 个测试文件共 336 项通过。未启动客户端，未调用真实账号或支付服务。

更新 [pages.json](../inventory/pages.json) 后，从仓库根目录运行 `node docs/edition-split/inventory/build.mjs`，再检查受影响的版本和入口。

</details>

## SCOPE-10 增量复核

2026-12-24 · 源码仍为 `3000410f7`。原 0.7 验收时 317 格可达、217 格不可达、0 项待核实。以下变化按拆版目标统计，尚未实施业务迁移。

- **两个路由**　[Q02](../records/product-questions.md#答复记录) 已确认三个版本去掉 SSA 项目编译历史和 SSA 结果对比，共 6 格转为不可达。
- **[C07](../../knowledge-base/edition-split/views.md#ssa-审计风险详情)**　三版的 SSA 审计风险详情随上游失去已核实入口，另 3 格不可达。共用组件不据此删除。
- **[C09、H23](../../knowledge-base/edition-split/ai-resources.md#移除审计入口对-ai-会话的影响)**　社区版独立 AI 会话当时转为待核实，后按 [SCOPE-15](#scope-15-增量复核) 排除。Web Fuzzer 内嵌 AI 和 Memfit 默认工作台保留。企业版编译入口的后续变化见 [SCOPE-14](#scope-14-增量复核)。
- **[J05](../../knowledge-base/edition-split/startup.md#项目数据迁移)**　社区版和 Memfit 失去旧项目数据手动迁移入口。企业版原有的审计项目管理入口随后由 SCOPE-14 排除。自动提示范围仍为两版 IRify。

## Q03～Q05 增量复核

2026-12-24 · [产品标注和回归范围](../records/product-questions.md#q03q05-复核)。基线仍为 `3000410f7`，业务代码未改。

- **[H16](../../knowledge-base/edition-split/entry-points.md#报文编辑器发送到-websocket-fuzzer) · SCOPE-11**　简易版、两版 IRify 排除 WebSocket Fuzzer，3 格从可达转为不可达。复核插件结果、AI 流量表、分析器过滤列表和编辑器右键，保留共用查看功能。
- **[I02](../../knowledge-base/edition-split/entry-points.md#web-fuzzer-产品范围与联动scope-03) · SCOPE-12**　两版 IRify 保留 AI 发包统计打开独立分析器的入口。独立历史页与发包工具仍排除。
- **[K01](../../knowledge-base/edition-split/menu.md#企业菜单读写) · SCOPE-13**　旧菜单中本版不支持的项升级后隐藏，保留原始配置。回归两版企业客户的导航刷新及 Yakit 企业版编辑保存。

## SCOPE-14 增量复核

2026-12-24 · [Q01 已确认](../records/product-questions.md#scope-14-复核)。对照源码 `3000410f7`，调整拆版范围，未改业务代码。

- **[C01](../../knowledge-base/edition-split/entry-points.md#审计项目管理页)、[C08](../../knowledge-base/edition-split/entry-points.md#ai-代码审计页)、[C10](../../knowledge-base/edition-split/entry-points.md#java-反编译页)**　Yakit 企业版去掉审计项目管理、AI 代码审计、Java 反编译，3 格由可达转为产品排除。普通项目列表不变。两版 IRify 保留三页及其跳转。
- **[C09、H23](../../knowledge-base/edition-split/ai-resources.md#移除审计入口对-ai-会话的影响)**　企业版失去两处编译进度入口，独立 AI 会话当时转为待核实，后按 [SCOPE-15](#scope-15-增量复核) 排除。两版 Web Fuzzer 内嵌 AI 和模型设置入口保留。
- **[J05](../../knowledge-base/edition-split/startup.md#项目数据迁移)、[K01](../../knowledge-base/edition-split/menu.md#企业菜单读写)**　仅两版 IRify 保留旧 SSA 项目迁移的自动提示和手动入口。保留旧数据。企业版检查三项不能新增，旧项隐藏且原配置仍可还原。

## SCOPE-15 增量复核

2026-12-24 · [Q02 已确认](../records/product-questions.md#scope-15-复核)。源码基线仍为 `3000410f7`。

- **[C09](../../knowledge-base/edition-split/ai-resources.md#移除审计入口对-ai-会话的影响)**　Yakit 社区版和企业版去掉独立会话，保留各功能内嵌 AI。两版 IRify 和 Memfit 保留独立页，简易版原无入口。2 格从待核实改为范围排除。
- **[H23](../../knowledge-base/edition-split/entry-points.md#ai-模型选择器打开设置)**　两版 Yakit 从独立会话出发的 13 条路径改为排除。除会话内部切换外，另外 11 个目标页均有其他入口。回归内嵌 AI 及模型设置，保留共用依赖。

## SCOPE-16 增量复核

2026-12-24 · [产品补充确认](../records/product-questions.md#scope-16-复核)。简易版的 [MCP 调用历史](../../knowledge-base/edition-split/entry-points.md#mcp-调用历史)由可达改为范围排除。当前源码仍有设置页入口，拆版时一并去掉。其他五版不变。设置面板按下方 SCOPE-17 执行。没有其他已核实页面依赖这一页作为上游。

## SCOPE-17 增量复核

2026-12-24 · [产品补充确认](../records/product-questions.md#scope-17-复核)。便携版（`yakitSE`）去掉整个 [Yak MCP 设置面板](../../knowledge-base/edition-split/entry-points.md#mcp-调用历史)，保留 `Settings` 路由及其他设置。复核了侧栏搜索、首次打开、已有标签定位和旧配置自启动，调用历史仍按 SCOPE-16 排除。H25 已按 SCOPE-03 限制，不新增排除路由。

## SCOPE-18 增量复核

2026-12-24 · [产品确认六版下线 MITM V1](../records/product-questions.md#scope-18-复核)。两版 Yakit 各减少 1 个可达路由，其他四版原已排除。保留基线实现供检索。总览按“六版均排除”可查 `HTTPHacker`。

- [G01、H11、H12](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发) 排除首页旧版按钮、顶栏分享和 Web Fuzzer 导入。V1 到 V2、WS Fuzzer、插件仓库及设置的四条跳转也随之排除。四个目标页有其他入口。
- [G02、H13、H14](../records/review-h.md#scope-08-首屏与分享导入) 保留两版 Yakit 的 V2。另核实 V2 打开设置、插件仓库两条入口。拆版时先分离 V2 跳转方法，保留共用组件，验证旧链接、标签恢复和安装包。Q07 的数据处理方式见下方 SCOPE-19。

## SCOPE-19 增量复核

2026-12-24 · [Q07 已确认](../records/product-questions.md#scope-19-复核)。六版均拒绝 V1 分享，V2 分享仅两版 Yakit 保留。拆版时在[共用导入器](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发)取得类型后、提取流量前提示并停止不支持的导入。不保存流量、不跳转，检查加载状态已结束。页面归属、入口及统计不变。

## SCOPE-20 增量复核

2026-12-24 · [Q06 已确认](../records/product-questions.md#q06-资产操作复核)。Memfit 端口行右键、端口批量、域名批量都去掉“发送到爆破”和“发送到漏洞检测”。拆版时检查不留空按钮、空菜单，保留查询和导出。

[资产操作与回归范围](../../knowledge-base/edition-split/entry-points.md#弱口令检测页)涉及 D01、B03、D03。端口表的两个入口共用一条清单路径，域名表单列一条。两表到 `Mod_Brute` 的路径已按 SCOPE-09 排除 Memfit，本次再从两表到 `PoC` 的路径中移除 Memfit。专项漏洞检测仍有其他入口，当时 Memfit 可达路由仍为 45 个。

## SCOPE-21 增量复核

2026-12-25 · [产品补充要求](../records/product-questions.md#scope-21-复核)仅调整 Memfit。对照源码基线 `3000410f7` 与当前提交 `2d809b97d`，业务源码未变。本地只更新拆版资料，未运行客户端，未验证安装包。

- **两页归属**　[插件编辑器和 BAS 实验室](../../knowledge-base/edition-split/startup.md#db_chaosmaker)原先各有一条 Memfit 试验性菜单路径。两条路径保留在 `scopeExcludedPaths`，原判定和源码依据仍可追溯。两页现在六版均排除，其他五版的记录不变。
- **关联功能**　没有其他已核实的独立页或直接视图依赖这两个页面作为首次入口。新建插件、插件仓库、插件执行及相邻的流量分析入口保持原判定。拆版时检查菜单、工作区消息、旧标签和共用编辑器，避免把试验性菜单项暴露给其他版本。
- **清单复验**　生成校验、54 组筛选和 15 对版本差异通过。两页由“单版独有”转为“六版均排除”。[拆版对照复验](PLAN-03.md#清单复验)覆盖详情与统计。正式开工时由页面负责人复查实际入口。

## SCOPE-22 增量复核

**历史记录，已由 [SCOPE-23](#scope-23-增量复核) 替代。**

2026-12-25 · [产品标注](../records/product-questions.md#scope-22-复核)仅排除 IRify 社区版的 [B07 DNSLog 独立页](../records/review-ab.md#b07-复核记录)。对照基线 `3000410f7` 与 `2d809b97d`，业务源码未变。仅更新本地清单和文档。

- **入口与影响**　IRify 社区版原有一条[共用菜单路径](../../knowledge-base/edition-split/entry-points.md#dnslog-独立页)，涵盖“详情”和“查看访问记录”。仅排除 `irify`，保留 `yakit` 和 `memfit`。已核实路径总数仍为 559 条，其他页面和直接视图没有以该页为来源的入口。
- **结果**　IRify 社区版的独立页从 37 个减到 36 个，仅非菜单入口从 14 个减到 13 个。其他五版不变。[清单复验](PLAN-03.md#清单复验)通过。正式拆版时由页面负责人检查不同宽度的菜单和工作区跳转，客户端和安装包留待开发后验证。

## SCOPE-23 增量复核

2026-12-25 · [产品最新要求](../records/product-questions.md#scope-23-复核)替代 SCOPE-22，IRify 社区版保留 [B07 DNSLog 独立页](../records/review-ab.md#b07-复核记录)和现有跳转。源码基线 `3000410f7` 到 `2d809b97d` 及本地工作区均无业务改动。

- **入口与影响**　[共用菜单路径](../../knowledge-base/edition-split/entry-points.md#dnslog-独立页)恢复 `irify`，仍与 `yakit`、`memfit` 共用。当时已核实路由入口仍为 559 条。后续回归有记录时的“详情”和窄屏下的“查看访问记录”。
- **结果**　IRify 社区版可达独立页恢复到 37 个，仅非菜单入口恢复到 14 个。其他五版不变。[清单复验](PLAN-03.md#清单复验)通过，未运行客户端。

## I02 内嵌 AI 入口复核

2026-12-25 · 对照 `3000410f7`、`2d809b97d` 和本地工作区，业务源码未变。Yakit、Yakit EE 和 Memfit 共用一条从 Web Fuzzer 内嵌 AI 发包统计卡片打开独立流量分析器的路径。补录后入口从 559 条增至 560 条，页面归属和产品决定不变。

- 用模拟的页面状态和运行记录调用[两处点击处理函数](../../knowledge-base/edition-split/entry-points.md#ai-工作区与-http-流量)。结果区「流量分析」展开当前页面板。主窗口中，AI 卡片「查看详情」携带本次运行 ID 请求打开独立标签页。缺少 ID 或在子窗口时没有打开独立页。
- 已完成[清单复验](PLAN-03.md#清单复验)。未启动客户端。后续用实际会产生发包统计卡片的任务核对卡片显示和流量筛选。

## 逐项确认记录 <a id="待核实逐项确认计划"></a>

以下为已验收的证据索引。主进度只统计[七个步骤](#步骤)。有新变化时按[增量复核](../README.md#基线与增量复核)回查受影响的编号，产品范围变化仍需确认。

### 逐项清单

展开分组，点击编号旁的结论查看证据。勾选表示结论已确认，包括排除和有条件可达。E01 和 [H02](../records/review-h.md#h02-复核记录) 已退出范围，保留原编号。 <a id="h02-复核记录"></a>

| 按主题查记录 | 需要注意的结论 |
| --- | --- |
| [A、B · 简易版弹窗、菜单与工具](../records/review-ab.md) | Memfit 的菜单内嵌 Codec 和独立页面分别判断。 |
| [C · 审计与 AI](../records/review-c.md) | [C02～C06 独立页仅两版 IRify 保留](../records/review-c.md#scope-07-审计独立页范围确认)。 |
| [D、F · 端口、网站树与账号](../records/review-df.md) | Memfit 保留端口与域名资产表，去掉三处菜单中的弱口令和漏洞检测操作。 |
| [G、I · MITM 与 Web Fuzzer 关联页面](../records/review-gi.md) | MITM V1 六版下线，V2 仅 yakit、yakitEE 保留。Web Fuzzer 和 HTTP History 独立页另含 Memfit。 |
| [H · 打开路径](../records/review-h.md) | [H01 首次打开项目未自动进入安全检测](../records/review-h.md#h01-复核记录)。[H04](../records/review-h.md#h04-复核记录) 和 [H11～H14](../records/review-h.md#scope-08-首屏与分享导入) 已按代码复核，H11、H12 按 SCOPE-18 排除。 |

<details>
<summary>A · 简易版弹窗（已确认 3/3）</summary>

- [x] A01 CVE 数据库更新弹窗 `DatabaseUpdateModal` · yakitSE · [已确认不可达](../records/review-ab.md#a01-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#cve-数据库更新弹窗) <a id="a01-复核记录"></a>
- [x] A02 项目加密导出/另存弹窗 `NewProjectAndFolder` · yakitSE · [已确认不可达](../records/review-ab.md#a02-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#项目加密导出与另存) <a id="a02-复核记录"></a>
- [x] A03 项目明文导出弹窗 `TransferProject` · yakitSE · [已确认不可达](../records/review-ab.md#a03-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#明文导出与传输进度) <a id="a03-复核记录"></a>

</details>

<details>
<summary>B · 菜单与工具（已确认 12/12）</summary>

[查看 B01～B12 二次复核对照表](../records/review-ab.md#b01b12-二次复核) <a id="b01b12-二次复核"></a>

- [x] B01 Codec `Codec` · yakitSE、memfit · [已确认不可达](../records/review-ab.md#b01-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#codec-独立页与菜单内工具) <a id="b01-复核记录"></a>
- [x] B02 Yak Runner `YakScript` · yakitSE、irify、irifyEE · [已确认不可达](../records/review-ab.md#b02-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#yak-runner-独立页) <a id="b02-复核记录"></a>
- [x] B03 域名 `DB_Domain` · yakitSE、irify、irifyEE · [已确认不可达](../records/review-ab.md#b03-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#域名资产页) <a id="b03-复核记录"></a>
- [x] B04 CVE 管理 `DB_CVE` · yakitSE、irify、irifyEE · [已确认不可达](../records/review-ab.md#b04-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#cve-管理页) <a id="b04-复核记录"></a>
- [x] B05 空间引擎 `Space_Engine` · yakitSE、irify、irifyEE、memfit · [已确认不可达](../records/review-ab.md#b05-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#空间引擎页) <a id="b05-复核记录"></a>
- [x] B06 指纹库 `FingerprintManage` · yakitSE、irify、irifyEE · [已确认不可达](../records/review-ab.md#b06-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#指纹库页) <a id="b06-复核记录"></a>
- [x] B07 DNSLog `DNSLog` · [yakitSE、irifyEE 无入口](../records/review-ab.md#b07-复核记录) · [irify 保留](#scope-23-增量复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#dnslog-独立页) <a id="b07-复核记录"></a>
- [x] B08 ICMP-SizeLog `ICMPSizeLog` · yakitSE、irify、irifyEE、memfit · [已确认不可达](../records/review-ab.md#b08-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#icmp-sizelog-页) <a id="b08-复核记录"></a>
- [x] B09 TCP-PortLog `TCPPortLog` · yakitSE、irify、irifyEE、memfit · [已确认不可达](../records/review-ab.md#b09-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#tcp-portlog-页) <a id="b09-复核记录"></a>
- [x] B10 反连服务器 `ReverseServer_New` · yakitSE、irify、irifyEE、memfit · [已确认不可达](../records/review-ab.md#b10-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#反连服务器页) <a id="b10-复核记录"></a>
- [x] B11 端口监听器 `ShellReceiver` · yakitSE、irify、irifyEE、memfit · [已确认不可达](../records/review-ab.md#b11-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#端口监听器页) <a id="b11-复核记录"></a>
- [x] B12 Yso-Java Hack `PayloadGenerater_New` · yakitSE、irify、irifyEE、memfit · [已确认不可达](../records/review-ab.md#b12-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#yso-java-hack-独立页) <a id="b12-复核记录"></a>

</details>

<details>
<summary>C · 审计与 AI（已确认 10/10）</summary>

[查看 C01～C10 二次复核对照表](../records/review-c.md#c01c10-二次复核) <a id="c01c10-二次复核"></a>

- [x] C01 审计项目管理 `YakRunner_Project_Manager` · [仅 irify、irifyEE 保留](#scope-14-增量复核) · [原复核依据](../records/review-c.md#c01-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#审计项目管理页) <a id="c01-复核记录"></a>
- [x] C02 代码扫描 `YakRunner_Code_Scan` · 仅 irify、irifyEE 保留 · [复核依据](../records/review-c.md#c02-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#代码扫描页) <a id="c02-复核记录"></a><a id="scope-07-审计独立页范围确认"></a>
- [x] C03 代码审计 `YakRunner_Audit_Code` · 仅 irify、irifyEE 保留 · [复核依据](../records/review-c.md#c03-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#代码审计页) <a id="c03-复核记录"></a>
- [x] C04 项目历史 `YakRunner_ScanHistory` · 仅 irify、irifyEE 保留 · [复核依据](../records/review-c.md#c04-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#项目历史页) <a id="c04-复核记录"></a>
- [x] C05 规则管理 `Rule_Management` · 仅 irify、irifyEE 保留 · [复核依据](../records/review-c.md#c05-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#规则管理页) · [历史风险复核](../records/review-c.md#c05-历史风险复核) <a id="c05-复核记录"></a><a id="c05-历史风险复核"></a>
- [x] C06 审计漏洞 `YakRunner_Audit_Hole` · 仅 irify、irifyEE 保留 · [复核依据](../records/review-c.md#c06-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#审计漏洞页) <a id="c06-复核记录"></a>
- [x] C07 SSA 审计风险详情弹窗 `YakitAuditRiskDetails` · yakitSE · [已确认不可达](../records/review-c.md#c07-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#ssa-审计风险详情) <a id="c07-复核记录"></a>
- [x] C08 AI代码审计 `Irify_AI_Code_Audit` · [仅 irify、irifyEE 保留](#scope-14-增量复核) · [原复核依据](../records/review-c.md#c08-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#ai-代码审计页) <a id="c08-复核记录"></a>
- [x] C09 AIAgent `AI_Agent` · [yakit、yakitEE 排除独立会话](#scope-15-增量复核) · [yakitSE 已确认不可达](../records/review-c.md#c09-复核记录) · [知识条目](../../knowledge-base/edition-split/ai-resources.md#简易版-ai-agent) <a id="c09-复核记录"></a>
- [x] C10 Java 反编译 `Yak_Java_Decompiler` · [仅 irify、irifyEE 保留](#scope-14-增量复核) · [原复核依据](../records/review-c.md#c10-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#java-反编译页) <a id="c10-复核记录"></a>

</details>

<details>
<summary>D · 端口与网站树（已确认 3/3）</summary>

[查看 D/F 二次复核](../records/review-df.md#df-二次复核) <a id="df-二次复核"></a>

- [x] D01 端口 `DB_Ports` · irify、irifyEE · [已确认不可达](../records/review-df.md#d01-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#端口资产页) <a id="d01-复核记录"></a>
- [x] D02 端口/指纹扫描 `Mod_ScanPort` · yakitSE、irify、irifyEE、memfit · [已确认不可达](../records/review-df.md#d02-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#端口扫描页) <a id="d02-复核记录"></a>
- [x] D03 弱口令检测 `Mod_Brute` · irify、irifyEE 不可达，memfit [产品确认排除](../records/review-df.md#d03-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#弱口令检测页) <a id="d03-复核记录"></a>

</details>

<details>
<summary>F · 账号菜单（已确认 8/8）</summary>

[查看 D/F 二次复核](../records/review-df.md#df-二次复核)

- [x] F01 用户管理 `AccountAdminPage` · yakit、irify、memfit · [已确认不可达](../records/review-df.md#f01-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单用户管理) <a id="f01-复核记录"></a>
- [x] F02 角色管理 `RoleAdminPage` · yakit、irify、memfit · [已确认不可达](../records/review-df.md#f02-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单角色管理) <a id="f02-复核记录"></a>
- [x] F03 远程管理 `ControlAdminPage` · yakit、yakitSE、irify、memfit · [已确认不可达](../records/review-df.md#f03-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单远程管理) <a id="f03-复核记录"></a>
- [x] F04 用户管理 `TrustListPage` · yakitEE、yakitSE、irifyEE · [已确认不可达](../records/review-df.md#f04-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单平台用户管理) <a id="f04-复核记录"></a>
- [x] F05 License管理 `LicenseAdminPage` · yakitEE、yakitSE、irifyEE · [已确认不可达](../records/review-df.md#f05-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单license管理) <a id="f05-复核记录"></a>
- [x] F06 数据统计 `Data_Statistics` · yakitEE、yakitSE、irifyEE · [已确认不可达](../records/review-df.md#f06-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单数据统计) <a id="f06-复核记录"></a>
- [x] F07 误报记录 `Misstatement` · yakitSE · [已确认不可达](../records/review-df.md#f07-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单误报记录) <a id="f07-复核记录"></a>
- [x] F08 插件管理 `Plugin_Audit` · irify · [已确认不可达](../records/review-df.md#f08-复核记录) · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单插件管理) <a id="f08-复核记录"></a>

</details>

<details>
<summary>G · MITM 页面归属（已确认 2/2）</summary>

[查看 G01、G02 二次复核](../records/review-gi.md#g01g02-二次复核) <a id="g01g02-二次复核"></a>

- [x] G01 MITM 交互式劫持 v1 `HTTPHacker` · [SCOPE-18 六版全部下线](../records/review-gi.md#g01-复核记录) · [二次复核](../records/review-gi.md#g01g02-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发) <a id="g01-复核记录"></a>
- [x] G02 MITM 交互式劫持 `MITMHacker` · yakitSE、irify、irifyEE、memfit · [产品确认四版排除](../records/review-gi.md#g02-复核记录) · [二次复核](../records/review-gi.md#g01g02-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发) <a id="g02-复核记录"></a>

</details>

<details>
<summary>H · 打开路径（已确认 24/24）</summary>

**启动与标签恢复**

- [x] H01 简易版首屏 → SimpleDetect · [实测首次打开项目未自动打开](../records/review-h.md#h01-复核记录) · [知识条目](../../knowledge-base/edition-split/startup.md#simpledetect-自动打开) <a id="h01-复核记录"></a><a id="scope-08-首屏与分享导入"></a>
- [x] H03 历史标签恢复 → HTTPFuzzer · [三版已核实](../records/review-h.md#h03-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#httpfuzzer-历史标签恢复) <a id="h03-复核记录"></a>
- [x] H04 工作区交接恢复 → HTTPFuzzer · [两版有条件可达](../records/review-h.md#h04-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#httpfuzzer-工作区交接恢复) <a id="h04-复核记录"></a>

**旧组件跳转（关联 D 组）**

- [x] H05 旧网站树 → Mod_ScanPort · [已确认排除](../records/review-h.md#h05h10-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#旧网站树与旧端口表) <a id="h05h10-复核记录"></a>
- [x] H06 旧网站树 → Mod_Brute · [已确认排除](../records/review-h.md#h05h10-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#旧网站树与旧端口表)
- [x] H07 旧网站树 → PoC · [已确认排除](../records/review-h.md#h05h10-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#旧网站树与旧端口表)
- [x] H08 旧端口表 → DB_Ports · [已确认排除](../records/review-h.md#h05h10-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#旧网站树与旧端口表)
- [x] H09 旧端口表 → Mod_Brute · [已确认排除](../records/review-h.md#h05h10-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#旧网站树与旧端口表)
- [x] H10 旧端口表 → PoC · [已确认排除](../records/review-h.md#h05h10-复核记录) · [知识条目](../../knowledge-base/edition-split/entry-points.md#旧网站树与旧端口表)

**分享导入（关联 G 组）**

- [x] H11 资源导入 → HTTPHacker · [SCOPE-18 六版排除旧版跳转](../records/review-h.md#h11-复核记录) · [二次复核](../records/review-h.md#h11h14-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发) <a id="h11-复核记录"></a><a id="h11h14-二次复核"></a>
- [x] H12 Web Fuzzer 导入 → HTTPHacker · [SCOPE-18 六版排除旧版跳转](../records/review-h.md#h12-复核记录) · [二次复核](../records/review-h.md#h11h14-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发) <a id="h12-复核记录"></a>
- [x] H13 资源导入 → MITMHacker · [两版代码有条件可达](../records/review-h.md#h13-复核记录) · [二次复核](../records/review-h.md#h11h14-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发) <a id="h13-复核记录"></a>
- [x] H14 Web Fuzzer 导入 → MITMHacker · [两版代码有条件可达](../records/review-h.md#h14-复核记录) · [二次复核](../records/review-h.md#h11h14-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发) <a id="h14-复核记录"></a>

**编辑器与业务跳转**

- [x] H15 报文编辑器 → HTTPFuzzer · [三版已核实](../records/review-h.md#h15-复核记录) · [二次复核](../records/review-h.md#h15h23-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#报文编辑器发送到-web-fuzzer) <a id="h15-复核记录"></a><a id="h15h23-二次复核"></a>
- [x] H16 报文编辑器 → WebsocketFuzzer · [SCOPE-11 三版保留](#q03q05-增量复核) · [六版原始入口](../records/review-h.md#h16-复核记录) · [二次复核](../records/review-h.md#h15h23-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#报文编辑器发送到-websocket-fuzzer) <a id="h16-复核记录"></a>
- [x] H17 报文编辑器 → DataCompare · [六版已核实](../records/review-h.md#h17-复核记录) · [二次复核](../records/review-h.md#h15h23-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#报文编辑器发送到对比器) <a id="h17-复核记录"></a>
- [x] H18 报文编辑器 → Modify_Notepad · [六版已核实](../records/review-h.md#h18-复核记录) · [二次复核](../records/review-h.md#h15h23-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#报文编辑器复制到笔记) <a id="h18-复核记录"></a>
- [x] H19 请求参数或迷你流量表 → HTTPFuzzer · [三版已核实](../records/review-h.md#h19-复核记录) · [二次复核](../records/review-h.md#h15h23-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#请求参数发送到-web-fuzzer) <a id="h19-复核记录"></a>
- [x] H20 编辑器插件 → Plugin_OP · [六版已核实](../records/review-h.md#h20-复核记录) · [二次复核](../records/review-h.md#h15h23-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#编辑器插件打开单插件执行) <a id="h20-复核记录"></a>
- [x] H21 编辑器插件 → ContextMenuResult · [六版已核实](../records/review-h.md#h21-复核记录) · [二次复核](../records/review-h.md#h15h23-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#编辑器插件打开右键插件结果) <a id="h21-复核记录"></a>
- [x] H22 编辑器插件管理 → Settings · [六版已核实](../records/review-h.md#h22-复核记录) · [二次复核](../records/review-h.md#h15h23-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#编辑器插件管理打开设置) <a id="h22-复核记录"></a>
- [x] H23 AI 模型选择器 → Settings · [两版 Yakit 保留内嵌 AI](#scope-15-增量复核) · [原验收记录](../records/review-h.md#h23-复核记录) · [二次复核](../records/review-h.md#h15h23-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#ai-模型选择器打开设置) <a id="h23-复核记录"></a>

**消息与事件**

- [x] H24 聊天消息 → BatchExecutorPage · [已确认排除](../records/review-h.md#h24-复核记录) · [二次复核](../records/review-h.md#h24h25-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#聊天消息打开批量执行) <a id="h24-复核记录"></a><a id="h24h25-二次复核"></a>
- [x] H25 引擎事件 → HTTPFuzzer · [三版已核实](../records/review-h.md#h25-复核记录) · [二次复核](../records/review-h.md#h24h25-二次复核) · [知识条目](../../knowledge-base/edition-split/entry-points.md#引擎事件打开-web-fuzzer) <a id="h25-复核记录"></a>

</details>

<details>
<summary>I · Web Fuzzer 范围联动（已确认 3/3）</summary>

- [x] I01 HTTP History `DB_HTTPHistory` · yakitSE、irify、irifyEE · [产品确认排除](../records/review-gi.md#i01i03-范围联动复核) · [知识条目](../../knowledge-base/edition-split/inventory.md#拆分实施约束) <a id="i01i03-范围联动复核"></a>
- [x] I02 独立流量分析器 `DB_HTTPHistoryAnalysis` · [SCOPE-12 两版 IRify 保留](#q03q05-增量复核) · yakitSE · [确认排除](../records/review-gi.md#i01i03-范围联动复核) · [知识条目](../../knowledge-base/edition-split/inventory.md#拆分实施约束)
- [x] I03 字典管理 `PayloadManager` · irify、irifyEE · [产品确认排除](../records/review-gi.md#i01i03-范围联动复核) · [知识条目](../../knowledge-base/edition-split/inventory.md#拆分实施约束)

</details>
