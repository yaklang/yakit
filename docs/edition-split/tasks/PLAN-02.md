# PLAN-02 产品范围与源码差异专项复核

**🟢 已验收 · 3/3**　[查看七组答复](../records/product-questions.md#答复记录) · [任务总览](../README.md#任务总览) · [汇报阶段 02 方案评审](../progress-brief.md) · [上游 PLAN-01](PLAN-01.md#当前交接)

负责人为发起人，分支为 `split-edition-1`。Agent 对照 [DEV-01 验收结果](DEV-01.md#交付检查)、[公共决策记录中最新生效的范围决定](../README.md#公共决策记录)和 [v3 讨论稿](../draft-v3.md)，供发起人与产品确认六版功能边界。

## 当前交接

- **为什么做**　清单中标为不可达的页面，有些仍能从按钮、历史菜单或消息打开。需要分清产品要求和代码现状。
- **已确认**　[Q01～Q07 均已确认](../records/product-questions.md#答复记录)。[SCOPE-20](../records/product-questions.md#q06-资产操作复核) 确认 Memfit 端口行右键、端口批量、域名批量均去掉“发送到爆破”和“发送到漏洞检测”。保留资产表和专项漏洞检测的其他入口。
- **当前进度**　2026-12-25 按 [SCOPE-21](../records/product-questions.md#scope-21-复核) 和 [SCOPE-23](../records/product-questions.md#scope-23-复核) 同步[清单和知识库](DEV-01.md#scope-23-增量复核)。2026-12-28 已补录 [SCOPE-24 工作树](../records/product-questions.md#scope-24-复核)。本轮无待答项。发起人已验收问题清单和 [DEV-01 的 SCOPE-10～20 增量复核](DEV-01.md#交付检查)。
- **后续交付**　[PLAN-03](PLAN-03.md#当前交接) 的拆版对照列出产品要求和拆版处理，点开详情查看当前源码。[Q07](../records/product-questions.md#scope-19-复核) 只规定不支持的 MITM 分享如何处理，HTTP History 另按 SCOPE-04 回归。后续范围变更按新决定复核。

## 步骤

- [x] 1. 对照[清单读取规则](../../knowledge-base/edition-split/inventory.md#页面实现和入口)，逐版核对[已排除的页面](../records/product-questions.md#已排除的页面)和保留的关联功能。
- [x] 2. 复查[上游入口](../../knowledge-base/edition-split/entry-points.md#只有一条已知上游路径时)、[AI 会话](../../knowledge-base/edition-split/ai-resources.md#移除审计入口对-ai-会话的影响)及[客户菜单](../../knowledge-base/edition-split/menu.md#企业菜单读写)，列出触发条件、影响和回归范围。
- [x] 3. 整理[问题与答复位置](../records/product-questions.md#答复记录)，区分[开发验证项](../records/product-questions.md#已有结论留给开发验证)，复查证据及链接。

## 结果与证据

- **覆盖范围**　初次核对时 `baseline.projectCommit` 与 HEAD 均为 `3000410f7`，业务源码无本地改动。按 [pages.json](../inventory/pages.json) 中各版的 `review.decision` 逐格比对，Q02 答复前为 12 个路由、38 格。Q02、Q03、Q01 共增加 14 格，[MCP 调用历史](../../knowledge-base/edition-split/entry-points.md#mcp-调用历史)另增加 1 格，[MITM V1](../../knowledge-base/edition-split/entry-points.md#分享导入与工作区分发)增加 2 格，当时共 20 个路由、55 格。SCOPE-21 增加 2 个路由、2 格，SCOPE-22 曾增加 1 个路由、1 格，SCOPE-23 撤销这项排除，SCOPE-24 增加工作树 1 个路由、3 格，现有 23 个路由、60 格，与[排除表](../records/product-questions.md#已排除的页面)一致。SCOPE-01 和 SCOPE-08 的版本与启动事项另查。判定依据及确认人按[公共决策](../README.md#公共决策记录)追溯。
- **联动检查**　初次复核按版本读取 561 条已核实路由入口，从工作区等外部入口沿 `paths[].from` 追踪，已有标签内的自循环不能单独证明可以首次打开。逐个模拟移除相关上游，回查受影响的菜单、事件、按钮和组件。重点见[Q01～Q07 证据](../records/product-questions.md#哪些选择会影响其他功能)。模拟只反映清单中已有的路径。
- **Q02 补查**　当前两版 Yakit 可从审计操作打开 AIAgent。按 SCOPE-07、10、14 去掉相关上游后，未找到首次打开的其他正常入口。菜单、会话导航、内嵌聊天和缓存相关的 7 个测试文件共 117 项通过（首次有 1 项菜单测试超时，单项超时放宽到 20 秒后全量复跑通过）。未用真实引擎和审计数据走完整流程。
- **MCP 补查**　[便携版设置限制](../../knowledge-base/edition-split/entry-points.md#mcp-调用历史)不增加独立路由排除数。设置、布局和自启动 8 个测试文件共 118 项通过。另测 Memfit 侧栏时，默认环境 29 项中 3 项失败。Vitest 指定了 `memfit`，版本判断从 `process` 兼容层读到空值。仅在复测进程中让 `envfile.tsx` 读取测试的 `process` 后，29 项全部通过。仓库配置未改。以上测试覆盖当前行为，拆版后还需复测面板限制和升级场景。
- **Q06 补查**　[端口表和域名表](../../knowledge-base/edition-split/entry-points.md#弱口令检测页)共三处菜单，SCOPE-20 同时去掉两项发送操作，替代原先仅去掉“发送到爆破”的建议。已核对流量记录和 Web Fuzzer 仍可进入 `PoC`。工作区、菜单及流量表的 4 个测试文件共 168 项通过，覆盖现有行为。三处菜单按源码静态复核，拆版后再回归。
- **Q07 补查**　[六版下线 V1](DEV-01.md#scope-18-增量复核)后核对首页、分享、工作区及 V2 共用依赖。仓库根目录下首页、菜单、分享导入导出、MITM 和工作区的 7 个测试文件共 174 项通过，覆盖当前行为。V1 下线及旧分享数据处理仍需开发后验证。
- **复核边界**　7 组问题均有对应答复行。未用真实客户菜单、旧分享或运行中的引擎验证。已按 Q01～Q07 及补充答复更新清单及联动项。页面归属及本轮产品问题均无待确认项。
- **入口数量**　[当前共 565 条已核实路由入口](DEV-01.md#六版结果)。[SCOPE-21](DEV-01.md#scope-21-增量复核) 后为 559 条。[SCOPE-23](DEV-01.md#scope-23-增量复核) 恢复 IRify 社区版的 DNSLog 入口时沿用了已有共用路径，因此当时仍为 559 条。随后[复核 I02](DEV-01.md#i02-内嵌-ai-入口复核)时，补录了从 Web Fuzzer 内嵌 AI 发包统计卡片打开独立流量分析器的路径。Yakit、Yakit EE 和 Memfit 共用这条路径，只计 1 条，合计 560 条。[SCOPE-24](DEV-01.md#工作树入口复核) 再补录 3 条工作树入口和 2 条回到 AI 会话的路径。

## 验收

发起人确认问题是否完整、表述是否准确。问题整理验收和产品实际答复分开记录。未收到答复时继续沿用原范围，涉及变化的决定按[公共决策规则](../README.md#公共决策记录)处理。

本卡可写任务卡、问题清单及相关知识条目和索引。共享总览和汇报由协调 Agent 维护。已确认的范围变更按原规则同步六版清单。暂不改业务代码、源码基线或正式执行计划，不启动项目。
