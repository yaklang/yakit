# MITM 规则云端同步

基线为 `76f8e95733`。协议见 [grpc.proto](../../app/protos/grpc.proto) 和后端 Swagger 的 /mitm/replacer/rules 接口。客户端和引擎应指向相同的私有域，修改主进程 IPC 后需重启 Electron。

## 内容规则配置

按 [SCOPE-02 和 SCOPE-18](../edition-split/README.md#公共决策记录)，MITM V2 独立页适用于 yakit、yakitEE。入口沿用 [MITMPage](../../app/renderer/src/main/src/pages/mitm/MITMPage.tsx) 中的 [MITMRule](../../app/renderer/src/main/src/pages/mitm/MITMRule/MITMRule.tsx) 抽屉，未改路由或版本条件。[历史流量分析](../../app/renderer/src/main/src/pages/hTTPHistoryAnalysis/HTTPHistoryAnalysis.tsx) 以 `ruleUse="historyAnalysis"` 复用表格，保留原有搜索和保存方式，不显示云端操作。

| 改动点 | 影响范围 | 如何回归 |
| --- | --- | --- |
| 登录与[云端读写](../../app/renderer/src/main/src/pages/mitm/MITMRule/mitmRuleCloud.ts) | 仅 MITM 中 `userInfo.isLogin` 且 `user_id` 非空时显示双页签、单条和批量同步。列表按位置升序读取所有页，保存或下载前复查列表是否变化 | 登出后清除云端弹窗和选择。只删除时提交原位置给 delete，其他编辑提交完整数组给 edit。保存后重读 list，服务端限制 200 条 |
| [云端 JSON 配置](../../app/renderer/src/main/src/pages/mitm/MITMRule/MITMRuleConfigure/cloudRuleConfig.ts) | 导入导出沿用本地弹窗文案和通知。导入默认追加，可覆盖。校验整个数组后只改云端草稿，点「保存」才提交。导出包含筛选前完整草稿，排除行 ID、禁用状态和白名单 | 追加内置配置后预览导出，覆盖再放弃应恢复云端原数据。非法配置保留原草稿和输入。检查本地、历史流量分析、MITM 启动表单和 WebShell 自定义编解码仍走原引擎导入导出 |
| [同步预览](../../app/renderer/src/main/src/pages/mitm/MITMRule/RuleSyncModal.tsx) 和 [判重](../../app/renderer/src/main/src/pages/mitm/MITMRule/mitmRuleSync.ts) | 按 Rule、Result、VerboseName 匹配。仅白名单不同也算更新，缺省和空数组等价。选中项同键时禁止提交，合并时命中多条目标也禁止提交，覆盖忽略目标列表 | 筛选后只同步选中项。先保存两端草稿。下载提交期间锁定模式，失败后改用更新模式重试应发送 `Overwrite: false` |
| 工作台切页与本地读取 | `MITMPage` 分开传递抽屉开关和页面可见性。切页保留两端草稿，主动离开云端仍需确认放弃修改。本地读取期间或失败后隐藏旧行、禁用本地编辑和保存 | 修改两端后切页返回，确认仍停在云端且保留修改。切页期间返回的上传预览只在回到 MITM 后显示。读取失败后重试可恢复编辑，云端草稿仍可独立编辑。历史流量分析共用本地读取保护 |
| [主进程](../../app/main/handlers/mitm.js) | UploadMITMReplacerRulesToOnline 用原始 Indexes，DownloadMITMReplacerRules 用云端 Ids 和 Overwrite。两者使用当前账号 Token | 确认上传包含规则中的白名单。下载立即写入数据库并重新读取 GetCurrentRules，覆盖会移除本地独有规则。运行中的劫持不主动热更新 |
| 本地保存 | 空闲时调用 SetCurrentRules，运行时调用 grpcMITMContentReplacers | 云端保存不会调用任一本地写入接口 |

回归命令为 `yarn test:vitest app/renderer/src/main/src/pages/mitm/ app/renderer/src/main/src/pages/hTTPHistoryAnalysis/ app/main/__test__/mitmRuleSyncIpc.test.js app/main/__test__/mitmTrafficGuardIpc.test.js app/main/__test__/mitmTrafficGuardProtocol.test.js app/main/__test__/mitmBoringFailProtocol.test.js app/main/__test__/mitmEmudhraProtocol.test.js app/main/__test__/mitmV2Diagnostics.test.js app/main/__test__/mitmV2LargeRequestUpload.test.js --run --maxWorkers=2`。隔离联调使用临时 YAKIT_HOME 和独立 dev 引擎，对本机 HTTP 测试服务验证上传、合并与覆盖后的数据。真实环境须先确认登录域和测试账号，避免覆盖已有配置。

Yakit 浅色和深色主题均在隔离的 Electron 渲染窗口完成点击回归。使用实际规则表格和弹窗，模拟本地引擎、云端接口和工作台切页，验证读取失败重试、切页保留草稿、延迟预览、白名单更新、批量取消、目标冲突和登出。覆盖下载期间仍显示当前选中模式，失败后切换到更新模式重试，确认请求中的 `Overwrite` 从 `true` 变为 `false`。

私有域联调已验证空列表、导入单条标记规则、云端保存和重新读取。单条合并下载后，本地新增一条，反向上传预览为重复。关闭云端该规则的 Header 匹配并保存后，上传预览为更新。确认上传，再次预览恢复为重复。若列表可用但新 IPC 未注册，检查 Electron 启动时间，主进程代码变更需要重启开发客户端。

确认同步前重读引擎，避免预览期间本地顺序变化导致上传错行或覆盖新数据。已验证仅删除云端最后一条规则并保存后，重新打开列表为空，本地仍保留该规则。再从本地按名称筛选、删除并保存，重新读取两端均恢复测试前的条数。

Windows 开发版实测：批量合并下载后本地 55 → 57 条，反向批量上传识别更新；删除云端 B 后保留 A，随后清理两端测试规则，恢复本地 55 条、云端 0 条。从打开的云端页签退出登录后，自动切回原本地规则列表，隐藏云端页签及同步入口；本地查询无测试规则残留，清空关键字重新搜索后列表恢复。覆盖下载仅在隔离引擎中执行，真实配置未覆盖。
