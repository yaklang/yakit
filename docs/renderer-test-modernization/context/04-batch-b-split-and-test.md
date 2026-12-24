# P2 专题：B 类先拆后测模式与重点清单（297 个）

## 1. 四种标准拆分模式

| 模式 | 文件数 | 问题特征 | 拆分刀法 | 拆后测什么 |
| :--- | ---: | :--- | :--- | :--- |
| **B1 · 重型控件+业务混写** | 51 | Monaco / CodeMirror / Xterm / ECharts / 虚拟表 与统计聚合、查询构建、补全规则混写 | 将 ECharts `option` 生成器、统计聚合、查询构造、词法/补全纯计算抽到 `*.helpers.ts`，控件挂载壳留薄 | 纯函数高覆盖 Vitest 单测；控件真实渲染/滚动/布局交给 E2E 或后续 Browser Mode |
| **B2 · UI 与 IPC/gRPC 强耦合** | 145 | 超大页面直调 `ipcRenderer` / `yakitBridge` / gRPC，同时塞入数十个 `useState`/`useEffect` | 四刀法：① 参数校验/筛选映射 → `*.utils.ts`；② IPC/gRPC → 可注入 `*.service.ts`；③ 弹窗/步骤/Tab 状态机 → `useXxxController.ts`；④ 表单/卡片 → 受控子组件 | 纯转换单测 + Adapter 错误/重试单测 + `renderHook` 状态机测试 + 子组件 RTL 交互测试 |
| **B3 · 超大组件/Hook 密集** | 88 | 无强 IPC 或重型控件，但行数 ≥ 350 或 Hook ≥ 12，职责过多 | 按视觉/业务区块拆出受控子组件，表单校验和数据结构变换外提纯函数 | 校验纯单测 + 受控子组件 RTL + `userEvent` 交互断言 |
| **B4 · 大体积副作用 Hook/Service** | 13 | 流式订阅、批处理合帧、节流调度、导出/提取与 React 生命周期或文件 IO 纠缠 | 把缓冲队列、批处理合帧、节流/重试状态机、格式转换抽成纯类/纯函数，Hook 只做订阅与清理 | 配合 `vi.useFakeTimers()` 确定性测乱序、背压、超时、取消订阅与清理 |

## 2. B 类未测 Top 30 最大文件明细

| 路径 | 行数 | 子分类 | IPC | 重型控件 | Hook |
| :--- | ---: | :--- | ---: | ---: | ---: |
| `pages/payloadManager/newPayload.tsx` | 4598 | B2_UI与IPC/gRPC强耦合 | 88 | 0 | 130 |
| `components/yakChat/chatCS.tsx` | 3361 | B2_UI与IPC/gRPC强耦合 | 4 | 0 | 89 |
| `pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx` | 3283 | B2_UI与IPC/gRPC强耦合 | 12 | 0 | 103 |
| `pages/yakRunnerCodeScan/YakRunnerCodeScan.tsx` | 2957 | B2_UI与IPC/gRPC强耦合 | 18 | 0 | 88 |
| `pages/ruleManagement/template.tsx` | 2708 | B2_UI与IPC/gRPC强耦合 | 33 | 1 | 108 |
| `pages/codec/NewCodec.tsx` | 2540 | B2_UI与IPC/gRPC强耦合 | 11 | 0 | 49 |
| `pages/plugins/manage/PluginManage.tsx` | 1995 | B2_UI与IPC/gRPC强耦合 | 13 | 0 | 72 |
| `pages/plugins/funcTemplate.tsx` | 1939 | B2_UI与IPC/gRPC强耦合 | 3 | 1 | 64 |
| `pages/yakRunnerAuditCode/RunnerTabs/RunnerTabs.tsx` | 1841 | B1_重型控件+业务混写 | 14 | 4 | 41 |
| `pages/fingerprintManage/FingerprintManage.tsx` | 1832 | B2_UI与IPC/gRPC强耦合 | 39 | 0 | 64 |
| `pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx` | 1832 | B2_UI与IPC/gRPC强耦合 | 18 | 0 | 55 |
| `pages/hTTPHistoryAnalysis/HTTPHistoryAnalysis.tsx` | 1782 | B1_重型控件+业务混写 | 7 | 2 | 71 |
| `pages/fuzzer/HttpQueryAdvancedConfig/HttpQueryAdvancedConfig.tsx` | 1757 | B1_重型控件+业务混写 | 2 | 2 | 33 |
| `pages/mitm/MITMManual/MITMManual.tsx` | 1714 | B2_UI与IPC/gRPC强耦合 | 24 | 0 | 44 |
| `pages/plugins/utils.ts` | 1698 | B2_UI与IPC/gRPC强耦合 | 32 | 0 | 0 |
| `pages/aiForge/forgeEditor/ForgeEditor.tsx` | 1688 | B1_重型控件+业务混写 | 20 | 12 | 57 |
| `pages/yakRunner/RunnerTabs/RunnerTabs.tsx` | 1594 | B2_UI与IPC/gRPC强耦合 | 12 | 0 | 43 |
| `pages/dataStatistics/DataStatistics.tsx` | 1587 | B1_重型控件+业务混写 | 0 | 49 | 54 |
| `pages/loginOperationMenu/AccountAdminPage.tsx` | 1559 | B3_超大组件/Hook密集 | 0 | 0 | 34 |
| `pages/pluginHub/pluginHubList/HubListLocal.tsx` | 1555 | B2_UI与IPC/gRPC强耦合 | 7 | 0 | 54 |
| `pages/fuzzer/MatcherAndExtractionCard/MatcherAndExtractionCard.tsx` | 1510 | B2_UI与IPC/gRPC强耦合 | 4 | 0 | 28 |
| `pages/pluginHub/pluginHubList/funcTemplate.tsx` | 1480 | B3_超大组件/Hook密集 | 2 | 1 | 36 |
| `pages/customizeMenu/CustomizeMenu.tsx` | 1427 | B2_UI与IPC/gRPC强耦合 | 8 | 0 | 42 |
| `pages/payloadGenerater/NewJavaPayloadPage.tsx` | 1346 | B2_UI与IPC/gRPC强耦合 | 26 | 0 | 36 |
| `pages/yakRunner/FileTree/icon.ts` | 1323 | B4_大体积副作用Hook/Service（注：实为静态图标映射表+极薄辅助逻辑，可忽略拆分） | 0 | 0 | 0 |
| `pages/yakRunner/YakRunner.tsx` | 1320 | B2_UI与IPC/gRPC强耦合 | 15 | 0 | 40 |
| `pages/securityTool/yakPoC/YakPoC.tsx` | 1278 | B3_超大组件/Hook密集 | 0 | 0 | 55 |
| `pages/ruleManagement/RuleManagement.tsx` | 1268 | B2_UI与IPC/gRPC强耦合 | 10 | 0 | 52 |
| `pages/memoryBase/MemoryBase.tsx` | 1221 | B2_UI与IPC/gRPC强耦合 | 10 | 0 | 28 |
| `pages/irifyAiCodeAudit/YakRunnerIrifyAiCodeAudit.tsx` | 1167 | B2_UI与IPC/gRPC强耦合 | 16 | 0 | 30 |

## 3. 超级巨石预警 Top 15（≥1,000 行，含已直接/间接覆盖文件）

> 这些文件即便当前显示“已测（直接/间接）”，体量依然过大、测试粒度偏粗。后续涉及相关需求时顺手按 B1~B4 渐进拆分。

| 路径 | 行数 | 测试状态 | 子分类 | IPC | 重型控件 | Hook |
| :--- | ---: | :--- | :--- | ---: | ---: | ---: |
| `pages/layout/mainOperatorContent/MainOperatorContent.tsx` | 7649 | 直接 | 已存在直接测试 | 25 | 1 | 87 |
| `pages/fuzzer/HTTPFuzzerPage.tsx` | 6018 | 直接 | 已存在直接测试 | 43 | 1 | 202 |
| `pages/payloadManager/newPayload.tsx` | 4598 | 未测 | B2_UI与IPC/gRPC强耦合 | 88 | 0 | 130 |
| `components/HTTPFlowTable/HTTPFlowTable.tsx` | 3839 | 仅间接 | 仅被间接引用 | 20 | 0 | 143 |
| `components/layout/FuncDomain.tsx` | 3580 | 直接 | 已存在直接测试 | 22 | 4 | 104 |
| `pages/fuzzer/FuzzerSequence/FuzzerSequence.tsx` | 3373 | 直接 | 已存在直接测试 | 16 | 0 | 114 |
| `components/yakChat/chatCS.tsx` | 3361 | 未测 | B2_UI与IPC/gRPC强耦合 | 4 | 0 | 89 |
| `pages/risks/YakitRiskTable/YakitRiskTable.tsx` | 3288 | 仅间接 | 仅被间接引用 | 6 | 0 | 65 |
| `pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx` | 3283 | 未测 | B2_UI与IPC/gRPC强耦合 | 12 | 0 | 103 |
| `services/swagger/resposeType.ts` | 3004 | 仅间接 | 仅被间接引用 | 0 | 1 | 0 |
| `pages/hTTPHistoryAnalysis/HTTPHistory/HTTPHistoryFilter.tsx` | 2986 | 直接 | 已存在直接测试 | 12 | 0 | 66 |
| `pages/yakRunnerCodeScan/YakRunnerCodeScan.tsx` | 2957 | 未测 | B2_UI与IPC/gRPC强耦合 | 18 | 0 | 88 |
| `pages/softwareSettings/ProjectManage.tsx` | 2750 | 直接 | 已存在直接测试 | 34 | 0 | 54 |
| `pages/ai-re-act/hooks/ChatMultiSessionController.ts` | 2747 | 仅间接 | 仅被间接引用 | 47 | 0 | 0 |
| `components/TableVirtualResize/TableVirtualResize.tsx` | 2745 | 直接 | 已存在直接测试 | 0 | 13 | 72 |

## 4. 顶层目录与未测业务 Top 35 模块参考

| 顶层目录 | 总文件 | 已有测试（直/间） | A 直接测 | B 先拆后测 | C 跳过 | 最大行数 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `pages` | 1367 | 521 (324/197) | 366 | 225 | 255 | 7649 |
| `components` | 396 | 146 (97/49) | 141 | 52 | 57 | 3839 |
| `utils` | 145 | 49 (27/22) | 51 | 9 | 36 | 1504 |
| `alibaba` | 89 | 0 (0/0) | 0 | 0 | 89 | 2728 |
| `engineLinkStartup` | 40 | 19 (13/6) | 9 | 3 | 9 | 1363 |
| `store` | 30 | 16 (7/9) | 14 | 0 | 0 | 981 |
| `hook` | 29 | 6 (3/3) | 13 | 5 | 5 | 932 |
| `defaultConstants` | 24 | 4 (0/4) | 1 | 0 | 19 | 2592 |
| `enums` | 22 | 7 (0/7) | 0 | 0 | 15 | 145 |
| `auxWindow` | 20 | 2 (1/1) | 13 | 1 | 4 | 144 |
| `demoComponents` | 9 | 0 (0/0) | 3 | 1 | 5 | 219 |
| `models` | 6 | 0 (0/0) | 1 | 0 | 5 | 88 |
| `services` | 6 | 3 (0/3) | 2 | 0 | 1 | 3004 |
| `i18n` | 5 | 3 (1/2) | 1 | 0 | 1 | 229 |
| `(root)` | 5 | 1 (0/1) | 1 | 0 | 3 | 172 |
| `routes` | 5 | 1 (0/1) | 1 | 0 | 3 | 2485 |
| `types` | 4 | 0 (0/0) | 0 | 0 | 4 | 1222 |
| `apiUtils` | 3 | 2 (2/0) | 0 | 0 | 1 | 280 |
| `reportExport` | 3 | 3 (3/0) | 0 | 0 | 0 | 375 |
| `constants` | 2 | 1 (0/1) | 0 | 0 | 1 | 69 |
| `newApp` | 2 | 1 (1/0) | 0 | 1 | 0 | 336 |
| `theme` | 1 | 1 (1/0) | 0 | 0 | 0 | 130 |

未测业务数（A+B）Top 35 模块（不含 `alibaba/`）：

| 模块 | 总文件 | 已有测试（直/间） | A 直接测 | B 先拆后测 | C 跳过 | 最大行数 | 巨石数 | 业务测试率 |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `pages/ai-agent` | 469 | 235 (146/89) | 123 | 18 | 93 | 1101 | 2 | 62.5% |
| `utils` | 145 | 49 (27/22) | 51 | 9 | 36 | 1504 | 2 | 45.0% |
| `components/yakitUI` | 110 | 34 (15/19) | 34 | 11 | 31 | 2004 | 3 | 43.0% |
| `pages/fuzzer` | 77 | 25 (22/3) | 24 | 18 | 10 | 6018 | 6 | 37.3% |
| `components/MilkdownEditor` | 38 | 3 (1/2) | 23 | 9 | 3 | 586 | 0 | 8.6% |
| `pages/ai-re-act` | 135 | 94 (39/55) | 27 | 2 | 12 | 2747 | 2 | 76.4% |
| `pages/pluginHub` | 32 | 0 (0/0) | 9 | 18 | 5 | 1555 | 2 | 0.0% |
| `pages/plugins` | 44 | 2 (0/2) | 12 | 15 | 15 | 1995 | 5 | 6.9% |
| `pages/KnowledgeBase` | 32 | 3 (2/1) | 13 | 14 | 2 | 1063 | 1 | 10.0% |
| `components/playground` | 34 | 2 (2/0) | 14 | 11 | 7 | 933 | 0 | 7.4% |
| `pages/yakRunner` | 43 | 10 (5/5) | 14 | 7 | 12 | 1594 | 4 | 32.3% |
| `pages/mitm` | 52 | 24 (15/9) | 9 | 11 | 8 | 1714 | 7 | 54.5% |
| `components/HTTPFlowTable` | 51 | 25 (15/10) | 16 | 4 | 6 | 3839 | 3 | 55.6% |
| `pages/yakRunnerAuditCode` | 39 | 8 (6/2) | 12 | 7 | 12 | 3283 | 4 | 29.6% |
| `pages/irifyAiCodeAudit` | 31 | 5 (3/2) | 14 | 5 | 7 | 1694 | 2 | 20.8% |
| `hook` | 29 | 6 (3/3) | 13 | 5 | 5 | 932 | 0 | 25.0% |
| `pages/notepadManage` | 26 | 2 (2/0) | 5 | 9 | 10 | 575 | 0 | 12.5% |
| `auxWindow` | 20 | 2 (1/1) | 13 | 1 | 4 | 144 | 0 | 12.5% |
| `store` | 30 | 16 (7/9) | 14 | 0 | 0 | 981 | 0 | 53.3% |
| `components` | 24 | 11 (7/4) | 10 | 3 | 0 | 2365 | 2 | 45.8% |
| `pages/yakJavaDecompiler` | 20 | 0 (0/0) | 7 | 5 | 8 | 1022 | 1 | 0.0% |
| `engineLinkStartup` | 40 | 19 (13/6) | 9 | 3 | 9 | 1363 | 1 | 61.3% |
| `pages/webShell` | 13 | 0 (0/0) | 4 | 7 | 2 | 582 | 0 | 0.0% |
| `components/layout` | 31 | 19 (17/2) | 6 | 5 | 1 | 3580 | 3 | 63.3% |
| `pages/layout` | 42 | 27 (17/10) | 6 | 4 | 5 | 7649 | 2 | 73.0% |
| `pages/pluginEditor` | 13 | 1 (1/0) | 3 | 6 | 3 | 1123 | 1 | 10.0% |
| `pages/robotControl` | 10 | 1 (1/0) | 8 | 1 | 0 | 682 | 0 | 10.0% |
| `pages/securityTool` | 11 | 0 (0/0) | 3 | 5 | 3 | 1278 | 1 | 0.0% |
| `pages/yakitStore` | 8 | 0 (0/0) | 5 | 3 | 0 | 708 | 0 | 0.0% |
| `pages/assetViewer` | 19 | 10 (9/1) | 2 | 4 | 3 | 975 | 0 | 62.5% |
| `components/configNetwork` | 8 | 2 (2/0) | 3 | 3 | 0 | 1628 | 2 | 25.0% |
| `pages/invoker` | 15 | 1 (0/1) | 3 | 3 | 8 | 460 | 0 | 14.3% |
| `pages/yakRunnerAuditHole` | 10 | 0 (0/0) | 3 | 3 | 4 | 1832 | 1 | 0.0% |
| `pages/yakRunnerCodeScan` | 7 | 0 (0/0) | 3 | 3 | 1 | 2957 | 1 | 0.0% |
| `pages/payloadManager` | 5 | 0 (0/0) | 1 | 4 | 0 | 4598 | 1 | 0.0% |

## 5. 小步无破坏拆分 Checklist（每个模块 PR 通用）

- [ ] 若模块拆分方案超过 100 行，先创建 `context/modules/<module-name>.md` 并在 `00-index.md` 登记。
- [ ] 保持原组件/模块对外 props 与导出签名 100% 兼容，不顺手改业务行为。
- [ ] 优先抽出零副作用纯函数（`*.utils.ts` / `*.helpers.ts`）并立刻补齐单测。
- [ ] 将 IPC/gRPC 依赖收敛为可注入参数/轻量 service，覆盖失败/超时/空返回边界。
- [ ] 验证：对应模块 Vitest + `yarn ci:tsc` + `yarn ci:eslint`；若涉及启动/Link/核心主流程，补跑 `yarn test:e2e:electron:smoke`（参考仓库 `AGENTS.md`）。
