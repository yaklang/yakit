# PLAN-04 完善持续开发期间的增量复核机制

**🟢 已验收 · 3/3**　[任务总览](../README.md#任务总览) · [汇报阶段 02 方案评审](../progress-brief.md) · [现有复核规则](../README.md#基线与增量复核)

负责人为发起人，分支为 `split-edition-1`。目标是让日常业务和拆版并行时，开发人员与 Agent 能发现影响其他版本的变化并及时交接。

## 当前交接

- **为什么做**　盘点只反映复核时的代码。新页面、共用组件或历史菜单的修改都可能改变结论。
- **已确认**　继续使用现有[知识库规则](../../knowledge-base/README.md#开发前查影响)和[协调分工](../README.md#自动识别角色)，保留初始基线。参考 [v3 渐进式合并建议](../draft-v3.md#渐进式合并-pr)。
- **当前进度**　2026-12-24 发起人已验收[分工和基线规则](../README.md#基线与增量复核)及[两个案例走查](#走查结果)。完整复核基线仍为 `3000410f7`。
- **下一步**　相关任务按规则复核，后续讨论回到 [PLAN-01](PLAN-01.md#当前交接)。本卡不启动业务开发。

## 步骤

- [x] 1. [核对六个场景的已有规则和缺口](#规则核对)，对照[知识库维护要求](../../knowledge-base/README.md#完成小任务后维护)。
- [x] 2. 补充[个人分支与汇总分支的分工](../README.md#基线与增量复核)、冲突处理和[清单更新](../../knowledge-base/edition-split/inventory.md#清单更新)，按本次要求随整卡交验。
- [x] 3. 走查[跨版新增入口及多人修改同一功能](#走查结果)，核对 [MCP](../../knowledge-base/edition-split/entry-points.md#mcp-调用历史) 和[资产菜单](../../knowledge-base/edition-split/entry-points.md#弱口令检测页)的影响版本、责任人和回归项。

## 规则核对

| 场景 | 已有规则 | 本轮补充 |
| --- | --- | --- |
| 日常开发、拆版接手 | 查知识库、源码和本地改动 | 页面归属未变也查入口及共用方，产品决定单独核对。 |
| PR 合并前后 | 各分支维护自己的任务，协调 Agent 汇总 | 合并前双向比较，合并后按实际结果复查。不同文件影响同一功能也要交接。 |
| 正式开工、拆版发布前 | 正式开工前核对全部变化 | 明确实际检查的提交、全量基线写入条件和发布前需要的运行与构建证据。 |

## 走查结果

以下两例基于 `3000410f7` 的源码和[已验收清单](PLAN-03.md#验收)，在内存中模拟改动。没有合并真实 PR、改业务代码或变更产品决定。

### 例一　共用设置新增历史快捷入口

假设业务 PR 在[通用设置](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1129)新增直达 [MCP 调用历史](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1074)的按钮。[原入口](../../../app/renderer/src/main/src/pages/settings/settingsContent/yakMcp/YakMcpSettings.tsx#L515)在 Yak MCP 面板内。

- **发现**　对照六版，`Settings` 六版可达，`MCP_History` 只保留五版。新增入口会在简易版绕开面板限制。按 [SCOPE-16、17](../../knowledge-base/edition-split/entry-points.md#mcp-调用历史)保留排除决定。
- **交接**　业务 PR 负责人核对新按钮的版本条件，清单写入者补入口和依据。若需求要求简易版也能打开，交发起人找产品确认，原决定继续有效。
- **回归**　简易版应保留通用设置，检查搜索、旧标签、直接跳转和目标路由。其他五版核对历史入口。若本次仅改按钮，原面板和旧路径仍要追踪。

### 例二　两人同时改资产菜单

假设甲按 [Q06](../records/product-questions.md#q06-资产操作复核)过滤 Memfit 的发送操作，乙将端口批量菜单独立出来。现有[行右键](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L412)和[批量操作](../../../app/renderer/src/main/src/pages/assetViewer/PortTable/PortTable.tsx#L534)共用菜单，[域名批量](../../../app/renderer/src/main/src/pages/assetViewer/DomainAssetPage.tsx#L358)另有定义。

- **发现**　模拟甲过滤原菜单后，三处均符合要求。叠加乙的新菜单后，端口批量会重新出现“发送到爆破”和“发送到漏洞检测”。即使 Git 没报冲突，也要核对最终行为。
- **交接**　甲乙各自回链 PR 和证据，协调 Agent 约定一位清单写入者。后合入方核对新菜单的版本条件，合并负责人复查最终三处，写入者再同步[清单与知识库](../../knowledge-base/edition-split/entry-points.md#弱口令检测页)。只验证一处时保留待复核项。
- **回归**　Memfit 三处均无这两项，查询、导出和[数据包扫描进入 PoC](../../../app/renderer/src/main/src/pages/packetScanner/PacketScanner.tsx#L43)仍可用。两版 Yakit 保留原操作，简易版保留端口行右键，批量仍隐藏。两版 IRify 原无这两张独立资产页，检查共用改动未新增入口。

## 验收

- **已自检**　基线与 HEAD 均为 `3000410f7`，业务源码无本地变化。用本地相邻提交验证差异命令，按六版清单核对两个模拟场景。完整基线、清单和既有验收结论均未改动。
- **发起人已确认（2026-12-24）**　个人分支查自己改动及关联影响，合并后复查最终行为，协调 Agent 汇总。局部复核不推进完整基线，涉及产品取舍由发起人协调确认。
- **边界**　规则在 Agent 接手相关工作时执行。本轮仅更新协作和知识库说明，未接入 CI、启动客户端或实施拆版。
