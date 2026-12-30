# DEV-01 G、I 组 · MITM 页面与 Web Fuzzer 关联页面

[返回任务卡](../tasks/00-前期准备/DEV-01-六版页面盘点.md#逐项清单) · [页面清单](../inventory/index.html) · [公共决策](decisions.md#产品范围决策)

G01、G02、I01～I03。[SCOPE-18](product-questions.md#scope-18-复核) 已确认六版均下线 V1，V2 仅保留在 yakit、yakitEE。分享导入另见 [H11～H14](review-h.md#scope-08-首屏与分享导入)。

下文记录当时的判断和依据。最新结果看[交付检查](../tasks/00-前期准备/DEV-01-六版页面盘点.md#交付检查)，范围以公共决策为准。当时查了多少处引用、还有多少项待查，见[历史统计](../archive/step-0.md#逐项复核时的统计)。

[I01～I03 范围联动复核](#i01i03-范围联动复核) · [G01](#g01-复核记录) · [G02](#g02-复核记录) · [G01、G02 复查](#g01g02-二次复核)

### I01～I03 范围联动复核

> 2026-12-24 [SCOPE-11、12](../tasks/00-前期准备/DEV-01-六版页面盘点.md#q03q05-增量复核) 更新了下文范围。两版 IRify 保留 AI 发包统计详情打开流量分析器的入口（I02），但和简易版一样排除两种 Fuzzer。下文保留原始源码复核记录。

**I03 最新产品决定：** 2026-12-23 产品确认（SCOPE-06 / I03）：IRify 社区版及企业版不提供独立字典管理（PayloadManager）；yakit、yakitEE、yakitSE、memfit 保留。 两版 IRify 原唯一已核实入口依赖已排除的 Web Fuzzer 字典选择器；共享字典选择器、数据接口和其他宿主依赖按真实调用方保留，拆分时核对历史菜单和非支持版本的目标路由。

**I02 最新决定：** 2026-12-23 确认（SCOPE-05 / I02）：简易版不提供独立流量分析器 DB_HTTPHistoryAnalysis；其余五版原判定不变。 简易版原唯一已核实入口依赖已排除的 HTTP History；独立页面不等于流量分析相关共用组件，保留其他版本及宿主依赖，实际拆分回归目标路由。

**I01 最新产品决定：** 2026-12-23 产品确认（SCOPE-04 / I01）：HTTP History（DB_HTTPHistory）独立页面仅 yakit、yakitEE、memfit 保留，简易版、IRify 社区版、IRify 企业版不提供。 保留公共 HTTP 流量、流量表、详情组件及其它宿主的导入依赖；独立页与内嵌组件分别判断，后续拆分需限制非支持版本通过旧分享或旧导航打开目标路由。简易版独立流量分析器 I02 已另行确认排除。

2026-12-23 产品确认（SCOPE-03）：Web Fuzzer（HTTPFuzzer）独立页仅 yakit、yakitEE、memfit 保留；yakitSE、irify、irifyEE 不需要。WebsocketFuzzer 另计。 源码当前仍有报文编辑器、插件结果、风险详情、引擎推送及导入等打开入口。产品范围排除不代表代码已限制；实际拆分应阻止非支持版创建或恢复 Web Fuzzer 标签，保留共享报文编辑器、流量展示、IPC 和通用功能。 本轮仅更新文档与清单，不改变运行代码。

按已核实入口逐级计算，以下三项失去唯一已核实入口。**I01 按 SCOPE-04、I02 按 SCOPE-05、I03 按 SCOPE-06 确认，全部勾选。**

| 编号 | 影响版本 | 缺失证据 | 下一步 |
| --- | --- | --- | --- |
| I01 DB_HTTPHistory | yakitSE、irify、irifyEE | 原唯一已核实入口为 Web Fuzzer/序列的历史流量分享导入；三版 Web Fuzzer 产品范围排除后，没有其他已核实入口。 | 产品已确认三版不需要独立 HTTP History；拆分需限制旧分享、历史导航等目标路由，保留公共流量组件。 |
| I02 DB_HTTPHistoryAnalysis | yakitSE | 简易版原独立流量分析器入口依赖 HTTP History，而其唯一已核实入口又依赖 Web Fuzzer。两版 IRify 仍有其他已核实入口，保留。 | 简易版确认不提供独立流量分析器；内嵌分析和共用组件按实际依赖保留。 |
| I03 PayloadManager | irify、irifyEE | 两版 IRify 原唯一已核实入口是 Web Fuzzer 请求编辑器字典选择器的齿轮。去除宿主页后入口失效；简易版仍有字典管理菜单。 | 产品确认两版 IRify 不提供独立字典管理；旧导航和共用字典组件按真实依赖回归。 |

**当时的结论**　WebSocket Fuzzer、数据对比、插件执行、设置、批量执行等仍有独立已核实入口，原页面归属保留，只排除三版来自 Web Fuzzer 或已失去宿主的路径。内嵌组件与独立页面分别判断。保留 H15～H25 的原缺陷记录。

> [SCOPE-11](product-questions.md#q03q05-复核) 已替代上段对 WebSocket Fuzzer 的判定。独立页仅 yakit、yakitEE、memfit 保留，其他三版保留 WebSocket 记录和详情。

### G01 复核记录

**当前产品判定（SCOPE-18）**　2026-12-24 产品确认六版均下线 MITM V1。原 SCOPE-02、08 对两版 Yakit 的保留结论已替代。首页旧版按钮和 H11、H12 只保留为源码证据，详见[拆版回归](review-h.md#h11h14-二次复核)。

以下为范围确认前的历史源码复核，原始证据保留；页面归属现在以产品决定为准。

按 `3000410f7` 核对 [YakitRoute.HTTPHacker 对应的 HTTPHacker](../../../app/renderer/src/main/src/routes/newRoute.tsx#L937)。本项只判断用户能否打开旧版 MITM 页。**本人已确认 yakitSE、irify、irifyEE、memfit 暂缓，四版保持待核实，并保留兼容分支。** yakit、yakitEE 保持可达。当前 MITM 页是 `MITMHacker`，属于 G02。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L937) 会直接挂载。当前正常操作打不开本页；导入端仍兼容协议值 `httpHacker`，真实服务端可达性未实测，因此不能勾选。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | [简易菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库 | 当前正常操作不能。旧分享仍待核实 | 启动后[使用简易菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)，[顶栏额外工具隐藏](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)，随后打开[安全检测](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980)。[NewHome 不可达](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)，首页[旧版按钮](../../../app/renderer/src/main/src/pages/home/Home.tsx#L1178)到不了。非社区版没有标签栏加号。Web Fuzzer 可达，[导入分享](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L110)仍兼容本模块。当前生成点只有 `fuzzer` 和 `DB_HTTPHistory`。真实服务端是否仍返回 `httpHacker` 未实测。 | 保持待核实 |
| irify | [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1264)只有代码审计和数据库 | 当前正常操作不能。旧分享仍待核实 | [NewHome 渲染 IRifyHome](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)，[快捷入口](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L443)打开审计页。顶栏导入分享只在 [isYakit 或 Memfit](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L155) 显示。标签栏搜索来自 IRify 菜单，不含本页。Web Fuzzer 可达，导入兼容分支仍在。 | 保持待核实 |
| irifyEE | [IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2224)同样只有代码审计和数据库报告 | 当前正常操作不能。旧分享仍待核实 | 启动时[直接使用内置专家菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L156)，[自定义菜单隐藏](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L736)。顶栏导入分享同样不显示。非社区版没有标签栏加号。企业版初始化会清空标签再写入默认首页。Web Fuzzer 可达。 | 保持待核实 |
| memfit | [Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)只有 AI、插件和数据库 | 当前正常操作不能。旧分享仍待核实 | [默认打开 AI 工作台](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L543)。NewHome 不可达。额外工具只有 Yak Runner。标签栏搜索来自 Memfit 菜单。顶栏[导入分享](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L139)和 Web Fuzzer 导入都在，兼容分支仍在。 | 保持待核实 |

**已核实的打开方式（对照）**　yakit、yakitEE 可从普通首页非扫描布局的[旧版按钮](../../../app/renderer/src/main/src/pages/home/Home.tsx#L1178)进入。当前菜单、标签栏搜索、安全专家左侧按钮和默认标签打开的是 `MITMHacker`。

**分享兼容**　[ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L110) 按枚举 [YakitRoute.HTTPHacker](../../../app/renderer/src/main/src/enums/yakitRoute.ts#L6) 的协议值 `httpHacker` 匹配 `res.module`，再走 [HTTPFlowsExtract](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L144)，并经 `send-to-tab` 打开本页。当前生成分享的只有 [Web Fuzzer](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3954) 的 `fuzzer` 和 [HTTP 流量表](../../../app/renderer/src/main/src/components/HTTPFlowTable/HTTPFlowTable.tsx#L2908) 的 `DB_HTTPHistory`。四版都能打开 Web Fuzzer，因此导入入口在。H11、H12 仍待查。

**其他路径**　`openPage` 当前发送方没有打开本路由。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。

**irifyEE  限制**　[PrivateAllMenus 仍登记 MITMHacker](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2001)，未登记 HTTPHacker。当前界面不能把本页加入菜单。

**验证与后续**　已核对五版菜单、首页、默认标签、顶栏导入、Web Fuzzer 导入、当前分享生成点和事件发送方。未启动客户端，未访问分享服务。

**范围调整前**　四版仍标待核实，并写入复核缺口。取得协议值 `httpHacker` 的旧分享后，按 H11、H12 回查。G01 未勾选。[二次复核](#g01g02-二次复核)已更正待核实理由和验收方式。

### G02 复核记录

**当前产品判定（SCOPE-02）**　MITM V2 仅 yakit、yakitEE 保留。其余四版限制目标路由，检查旧分享和 irifyEE 历史导航。V1 下线不影响 V2。

以下为范围确认前的历史源码复核，原始证据保留；页面归属现在以产品决定为准。

按 `3000410f7` 核对 [YakitRoute.MITMHacker 对应的 MITMHacker](../../../app/renderer/src/main/src/routes/newRoute.tsx#L943)。本项只判断用户能否打开当前 MITM 页。**本人已确认 yakitSE、irify、irifyEE、memfit 暂缓，四版保持待核实，并保留兼容分支。** yakit、yakitEE 保持可达。旧版页是 `HTTPHacker`，属于 G01。本页没有版本守卫，[RouteToPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L943) 会挂载 [MITMHacker](../../../app/renderer/src/main/src/pages/mitm/MITMHacker/MITMHacker.tsx#L14)，版本为 V2。当前正常操作打不开本页；导入端仍兼容协议值 `mitm-hijack`，真实服务端可达性未实测，因此不能勾选。

| 版本 | 从哪里打开 | 能否打开 | 依据或缺什么 | 建议 |
| --- | --- | --- | --- | --- |
| yakitSE | [简易菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2426)只有安全检测、插件和数据库 | 当前正常操作不能。旧分享仍待核实 | 启动后[使用简易菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L144)，[顶栏额外工具隐藏](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L733)。[默认标签为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567)，随后打开[安全检测](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980)。[NewHome 不可达](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)，首页[MITM 卡片](../../../app/renderer/src/main/src/pages/home/Home.tsx#L1166)到不了。非社区版没有标签栏加号。Web Fuzzer 可达，[导入分享](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L111)仍兼容本模块。当前生成点只有 `fuzzer` 和 `DB_HTTPHistory`。真实服务端是否仍返回 `mitm-hijack` 未实测。 | 保持待核实 |
| irify | [IRify 社区菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1264)只有代码审计和数据库 | 当前正常操作不能。旧分享仍待核实 | [NewHome 渲染 IRifyHome](../../../app/renderer/src/main/src/routes/newRoute.tsx#L936)，[快捷入口](../../../app/renderer/src/main/src/pages/irifyHome/IRifyHome.tsx#L443)打开审计页。展开菜单的 [MITM 项](../../../app/renderer/src/main/src/pages/layout/publicMenu/MenuMode.tsx#L81)只在一级菜单为「渗透测试」时渲染。顶栏导入分享只在 [isYakit 或 Memfit](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L155) 显示。标签栏搜索来自 IRify 菜单，不含本页。Web Fuzzer 可达，导入兼容分支仍在。 | 保持待核实 |
| irifyEE | [IRify 企业专家菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2224)同样只有代码审计和数据库报告 | 当前正常操作不能。旧分享仍待核实 | 启动时[直接使用内置专家菜单](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L156)，[自定义菜单隐藏](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L736)。顶栏导入分享同样不显示。非社区版没有标签栏加号。企业版初始化会[清空标签再写入默认首页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3039)。Web Fuzzer 可达。 | 保持待核实 |
| memfit | [Memfit 菜单](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1309)只有 AI、插件和数据库 | 当前正常操作不能。旧分享仍待核实 | [默认打开 AI 工作台](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L543)。NewHome 不可达。[额外工具只有 Yak Runner](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1723)。标签栏搜索来自 Memfit 菜单。顶栏[导入分享](../../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx#L139)和 Web Fuzzer 导入都在，兼容分支仍在。 | 保持待核实 |

**已核实的打开方式（对照）**　社区版可从经典、扫描、安全专家菜单、标签栏搜索、左侧 MITM 按钮和普通首页进入。企业版 可从专家或扫描菜单、自定义系统功能进入。安全专家模式默认打开本页。旧版启动表单可切到本页，但 G01 已确认四版当前打不开旧版页。

**分享兼容**　[ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L111) 按枚举 [YakitRoute.MITMHacker](../../../app/renderer/src/main/src/enums/yakitRoute.ts#L8) 的协议值 `mitm-hijack` 匹配 `res.module`，再走 [HTTPFlowsExtract](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L144)，并经 `send-to-tab` 打开本页。当前生成分享的只有 [Web Fuzzer](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L3954) 的 `fuzzer` 和 [HTTP 流量表](../../../app/renderer/src/main/src/components/HTTPFlowTable/HTTPFlowTable.tsx#L2908) 的 `DB_HTTPHistory`。四版都能打开 Web Fuzzer，因此导入入口在。Memfit 还可从顶栏导入。[H13](review-h.md#h13-复核记录)、[H14](review-h.md#h14-复核记录) 已确认保持待核实。

**其他路径**　[toMITMHacker](../../../app/renderer/src/main/src/pages/hacker/httpHacker.tsx#L33) 的当前发送方是普通首页、安全专家左侧按钮和旧版启动表单，四版当前都到不了。[MITM 快捷键](../../../app/renderer/src/main/src/utils/globalShortcutKey/events/page/mitm.ts#L7)只在本页已打开后生效。[复制标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L274)只支持 HTTPFuzzer 和 Codec。[历史恢复](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L6023)目前只覆盖 Web Fuzzer。社区菜单的已保存导航只更新常用插件。

**irifyEE 限制**　[PrivateAllMenus 仍登记本路由](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2002)。[插件下载](../../../app/renderer/src/main/src/pages/plugins/utils.ts#L457)和顶栏[刷新菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1025)都会刷新企业菜单，随后 [init](../../../app/renderer/src/main/src/pages/layout/HeardMenu/HeardMenu.tsx#L192) 会读取已保存导航。当前界面不能把本页加入菜单。若本机导航库里已有该项，刷新后可能出现。本次按当前可见入口确认暂缓。

**验证与后续**　已核对四版菜单、展开菜单、额外工具、标签栏搜索、首页、默认标签、顶栏导入、Web Fuzzer 导入、当前分享生成点和事件发送方。未启动客户端，未访问分享服务。

**范围调整前**　四版仍标待核实，并写入复核缺口。取得协议值 `mitm-hijack` 的旧分享后，按 H13、H14 回查。G02 未勾选。G 组两项均已确认暂缓。[二次复核](#g01g02-二次复核)已更正待核实理由和验收方式。

### G01、G02 二次复核

**最终结论**　基线 `3000410f7`。SCOPE-18 后，G01、G02 共两格可达、十格不可达。V1 从所有版本排除。V2 的分享入口见 [H13、H14](review-h.md#scope-08-首屏与分享导入)。

| 项目 | 可达 | 产品排除 |
| --- | --- | --- |
| G01 旧版 MITM | 无 | 六版全部排除（SCOPE-18） |
| G02 当前 MITM | yakit、yakitEE | yakitSE、irify、irifyEE、memfit |

| 编号 | 结论 | 依据 | 对现有判定的影响 |
| --- | --- | --- | --- |
| G01 历史 | 历史上确实生成过旧分享，但不建议继续寻找 2023 年的分享 ID。 | 提交 `89db50198`（作者日期 2023-08-09，提交说明「导入分享数据跳转至 History」）把流量表分享生成类型从 `YakitRoute.HTTPHacker` 改为 `DB_HTTPHistory`，并保留旧类型导入。父版本有效期选项最长只有 1 天。若服务端按原有效期执行，当年的分享本应早已失效。 | 六版排除 V1 独立页。历史格式存在，不等于今天仍有有效分享。 |
| G02 历史 | 兼容分支存在，历史生成证据不足。 | 提交 `0d2165cb3`（2025-06-05）新增 V2 分享接收分支。当前分支历史未找到对应的 V2 分享生成点。当前两种分享仍走统一接收逻辑，没有版本级守卫。 | 四版排除独立页，保留共用导入流程。 |
| 协议值 | 应区分枚举名称与实际协议值。 | [YakitRoute.HTTPHacker](../../../app/renderer/src/main/src/enums/yakitRoute.ts#L6) 的值是 `httpHacker`。[YakitRoute.MITMHacker](../../../app/renderer/src/main/src/enums/yakitRoute.ts#L8) 的值是 `mitm-hijack`。导入和工作区接收都按这些字符串比较。 | 后续测试不要用枚举名当 `module`。 |
| 验收 | 不再把搜集旧分享 ID 作为唯一验收前提。 | 按 [SCOPE-19](product-questions.md#scope-19-复核) 模拟两类分享，检查支持时正常导入，不支持时提示并停止。真实服务端可达性仍标待核实。 | G01、G02 已确认。真实服务联调另行验证。 |
| P1 历史菜单 | irifyEE 的 G02 与 D 组三项一样，手动刷新菜单也会读取旧导航。 | [PrivateAllMenus 仍登记 MITMHacker](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2002)。G01 的 `HTTPHacker` 未登记，没有这条历史菜单恢复入口。 | irifyEE 已排除 G02，拆版时回归旧导航。 |
| P1 共享模块 | MITM 不能按目录整块剔除。 | V1、V2 都挂载 [MITMPage](../../../app/renderer/src/main/src/pages/hacker/httpHacker.tsx#L11)。[HTTPFuzzerPage](../../../app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx#L229) 和 [RuleManagement](../../../app/renderer/src/main/src/pages/ruleManagement/RuleManagement.tsx#L58) 直接引用 `pages/mitm` 内公共组件。Web Fuzzer、HTTP 流量表、插件管理、AI 配置也有同类引用。 | 独立页排除不能作为删除共用组件的依据。 |
| 导入展示 | 分享导入成功后会发送历史页定位事件，当前源码找不到对应接收方。 | [ShareImport](../../../app/renderer/src/main/src/pages/fuzzer/components/ShareImport/index.tsx#L154) 调用 `send-positioning-http-history`。[主进程](../../../app/main/handlers/communication.js#L83)转发 `fetch-positioning-http-history`。渲染端未找到接收方。 | 后续验收不要只检查页面是否打开，也要检查导入后的数据展示。 |

**当时的验证**　盘点生成器校验通过。复核时 76 个路由、2,257 处源码位置。矩阵状态未改，只更新了待核实缺口。未运行实际引擎或访问分享服务。
