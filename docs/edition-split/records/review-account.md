# DEV-01 账号操作复核

[返回任务卡](../tasks/DEV-01.md#还要核对什么) · [启动与工作区清单](../inventory/index.html#startup)

## L01 修改密码

**已确认** · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单修改密码)　基线 `3000410f7`。本项核对当前用户修改自己的密码。按正常登录路径判断，单独记录自动弹窗条件。

| 版本 | 头像菜单手动修改 | 首次登录强制修改 | 按天数到期强制修改 |
| --- | --- | --- | --- |
| yakitEE、irifyEE | 有，企业账号各角色均可 | 有 | 有，须满足企业配置 |
| yakitSE | 有，企业账号各角色均可 | 有 | 无，当前登录流程未取回该配置 |
| yakit、irify、memfit | 无 | 无 | 无 |

### 手动修改

- [连接引擎后加载顶栏](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1928)。离开授权和项目管理界面并登录后，[头像菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L393) 按账号平台分流。返回的 [平台为 company](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L97) 时，[简易版管理员](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L329)、[其他企业管理员](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L344)和[非管理员](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L376)都保留修改密码，远程连接状态不改变此项。[点击](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L686)打开可关闭的弹窗。
- [社区系正常登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)走 GitHub 或微信，[非企业账号菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L421)没有此项，超级管理员也一样。菜单判断看账号平台。若将来[登录回调](../../../app/main/handlers/userInfo.js#L53)或[自动登录](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L196)在社区系返回 company，需重新核对。
- [主工作区的另一份 SetPassword](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L555) 初始关闭，仅找到关闭操作，未找到打开操作，不计为独立入口。

### 自动弹窗

[启动登录](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110)和[工作台企业登录](../../../app/renderer/src/main/src/pages/Login.tsx#L81)共用 ConfigPrivateDomain。登录流程执行到以下判断时，任一条件满足就请求弹窗。

1. [首次登录](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L125)以返回的 `loginTime` 为空或 0 等假值为准。三版企业系均适用，不依赖到期策略。仅在本机首次启动客户端不能说明一定触发。
2. [到期策略](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L131)要求企业账号、开启 `forceChangePwd`、天数转为数字后非零、存在 `updatedAt`，且距该时间严格超过配置天数。刚好到界不触发。[读取系统配置](../../../app/renderer/src/main/src/components/layout/utils.ts#L143)只覆盖 [yakitEE、irifyEE](../../../app/renderer/src/main/src/utils/envfile.tsx#L56)。[简易版返回空配置](../../../app/renderer/src/main/src/components/layout/utils.ts#L189)，所以只有首次登录分支能主动请求改密。

[主进程转发](../../../app/main/handlers/userInfo.js#L401)后，[共用监听](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L623)打开[同一个弹窗](../../../app/renderer/src/main/src/components/layout/userMenu/UserMenuModals.tsx#L164)并隐藏关闭按钮，遮罩与 [Esc](../../../app/renderer/src/main/src/components/yakitUI/YakitModal/YakitModal.tsx#L94) 均不能关闭。[弹窗挂载](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L514)在头像显示条件之外。仅有监听不能证明社区系存在触发入口。

### 拆版影响与验证

- 保留企业系的手动入口与首次登录通知，回归配置开启、关闭、到期边界和简易版无配置。调整企业登录或系统配置读取时，一起核对 [J02](../../knowledge-base/edition-split/startup.md#企业域配置与登录)。
- [提交成功](../../../app/renderer/src/main/src/pages/SetPassword.tsx#L46)后关闭弹窗，普通会话退出登录，动态控制分支请求退出远程并注销。修改接口与[头像更新](../../../app/renderer/src/main/src/components/layout/userMenu/SetUserInfo.tsx#L63)共用，回归时区分字段。[管理员重置他人密码](../../../app/renderer/src/main/src/pages/loginOperationMenu/AccountAdminPage.tsx#L996)属于 [F01 用户管理](../../knowledge-base/edition-split/views.md#账号菜单用户管理)，单独核对。
- 离线提取菜单、版本及登录判断，模拟 216 组版本、平台、角色与远程状态组合，另测企业系 21 组自动弹窗条件。组合用于验证代码分支。7 个相关测试文件共 120 项通过。未启动客户端、连接真实账号或实际修改密码。

## L02 上传数据

**已确认** · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单上传数据)　基线 `3000410f7`。本项只核对「头像 → 上传数据」打开的 SelectUpload 弹窗。用户选一个项目，客户端导出该项目文件并分片上传。

| 版本 | 建议判定 | 原因 |
| --- | --- | --- |
| yakitEE、irifyEE | 有 | 企业账号的[管理员](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L338)和[其他角色](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L373)都包含上传项。远程连接状态及 IRify 菜单过滤不移除它。 |
| yakitSE | 无 | [管理员专用列表](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L323)未加入上传项，[非管理员列表](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L395)明确移除它。 |
| yakit、irify、memfit | 无 | [正常登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)使用 GitHub 或微信。[非企业账号菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L421)各角色均无此项。 |

### 从头像到项目上传

1. [工作台头像](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L393)要求已登录、不处于授权或项目管理界面。分流依据是账号平台 `company`，平台来源同 [L01](#l01-修改密码)。[点击菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L690)后由 [FuncDomain](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L531) 控制[上传弹窗](../../../app/renderer/src/main/src/components/layout/userMenu/UserMenuModals.tsx#L180)。只找到这一处打开 SelectUpload 的业务入口。
2. [项目列表](../../../app/renderer/src/main/src/pages/SelectUpload.tsx#L193)和[子目录](../../../app/renderer/src/main/src/pages/SelectUpload.tsx#L157)都只请求第一页，每次最多 1000 条。可展开文件夹，选中[项目节点](../../../app/renderer/src/main/src/pages/SelectUpload.tsx#L240)后按其 ID [导出项目](../../../app/renderer/src/main/src/pages/SelectUpload.tsx#L142)。手动列表未按当前项目名主动排除，实际可选项取决于引擎返回。
3. [导出流](../../../app/main/handlers/project.js#L195)传回文件路径，报错后结束不会继续上传。[正常结束](../../../app/renderer/src/main/src/pages/SelectUpload.tsx#L115)后按 [Project 类型](../../../app/renderer/src/main/src/pages/SelectUpload.tsx#L47)向[当前服务地址](../../../app/main/httpServer.js#L74)的 `/api/fragment/upload` 分片上传。[主进程](../../../app/main/api/upload.js#L188)拒绝超过 5 GiB 的文件。弹窗收到 `TaskStatus` 成功结果才提示成功并关闭。

### 拆版影响与验证

- [登录时自动上传项目](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L296)由[企业配置](../../../app/renderer/src/main/src/components/layout/utils.ts#L178)触发，另行筛选项目并排除与当前项目同名的记录。[风险表同名操作](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L1646)上传的是风险数据。两者都不计入此弹窗。简易版没有手动入口，仍需保留其[登录数据同步](../../../app/renderer/src/main/src/components/layout/utils.ts#L189)。
- [点取消](../../../app/renderer/src/main/src/pages/SelectUpload.tsx#L101)会请求取消导出和分片上传。[关闭弹窗](../../../app/renderer/src/main/src/pages/SelectUpload.tsx#L134)卸载时只取消导出、清理监听，已开始的上传可能继续。主进程[取消标志](../../../app/main/api/upload.js#L235)在[普通文件上传之间共享](../../../app/main/api/upload.js#L135)，未按任务区分。回归手动与[自动上传](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L356)、[插件库上传](../../../app/renderer/src/main/src/pages/plugins/manage/PluginManage.tsx#L992)并发时的取消行为。
- 离线模拟六版共 216 组平台、角色与远程状态组合。用模拟数据验证选择子目录项目后成功、导出失败、上传失败、导出中取消、上传中取消及上传中关闭共 6 种情况。7 个相关测试文件共 133 项通过。未启动客户端，未导出或上传真实项目，未验证服务端权限和并发效果。

## L03 发起远程

**已确认** · [知识条目](../../knowledge-base/edition-split/views.md#账号菜单发起远程)　基线 `3000410f7`。本项核对「头像 → 发起远程」能否打开角色选择弹窗，以及连接状态变化时的退出入口。按当前正常登录路径判定。

| 版本 | 建议判定 | 账号与角色条件 |
| --- | --- | --- |
| yakitEE、irifyEE | 有 | 企业账号的 [admin](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L336) 和[其他角色](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L371)都保留该项。IRify 的额外菜单过滤不影响它。 |
| yakitSE | 有条件 | [admin 专用列表](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L323)没有发起或退出远程。非 admin 走共用列表，[简易版过滤](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L395)只去掉上传数据和误报记录，仍可发起远程。 |
| yakit、irify、memfit | 无 | [正常登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)使用 GitHub 或微信。[非企业账号菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L421)各角色均无此项。 |

### 发起与退出

- [头像菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L393)要求已登录且不在授权或项目管理界面。企业菜单取决于 [company 平台](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)，登录平台变化时按 [L01](#l01-修改密码)复核。上表的 admin 指代码中的角色值 `admin`。
- 未作为控制端连上远程时，[点击发起远程](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L715)打开[角色选择弹窗](../../../app/renderer/src/main/src/components/layout/userMenu/UserMenuModals.tsx#L225)。可选[受控端或控制端](../../../app/renderer/src/main/src/pages/dynamicControl/DynamicControl.tsx#L317)，两个子弹窗都可以[返回选择](../../../app/renderer/src/main/src/components/layout/userMenu/UserMenuModals.tsx#L248)。这里的两种角色指本次远程会话中的身份，与企业账号权限分开。
- **控制端**　[连接成功](../../../app/renderer/src/main/src/components/layout/YaklangEngineWatchDog.tsx#L65)后，[头像菜单读取 isDynamicStatus](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L234)，[admin](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L356) 和[其他角色](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L401)在原有入口上将「发起远程」替换成「退出远程」。仅打开弹窗或普通远程引擎连接不会触发这一切换。[点击退出](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L718)请求[切回本地](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L910)，不主动注销账号。
- **受控端**　[工作区检测到受控](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L234)后使用独立的 `isDynamicSelfStatus`，收起受控端弹窗并[显示远程控制中界面](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L602)。该界面有[自己的退出按钮](../../../app/renderer/src/main/src/pages/dynamicControl/DynamicControl.tsx#L54)。不能把控制端头像菜单的切换条件套到受控端。

### 拆版影响与验证

[远程管理](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L706)打开管理页，沿用 [F03](../../knowledge-base/edition-split/views.md#账号菜单远程管理) 的结论，仅 yakitEE、irifyEE 的企业 admin 可从头像进入。管理页和会话弹窗共用 DynamicControl.tsx。简易版排除管理页时，须保留非 admin 的弹窗和受控状态界面。回归两种账号角色、两个会话身份、取消返回、连接失败和退出，另与 [L01 改密后的注销](#l01-修改密码)区分。

离线提取六版菜单与弹窗分支，验证 216 组平台、角色与控制端状态组合，并模拟 34 次选择会话身份及返回。组合用于检查分支，不代表各版实际提供所有账号角色。9 个相关测试文件共 192 项通过。未启动客户端或建立真实远程会话，服务端权限及实际连接结果未验证。

## L04 账号用量与充值

**已确认** · [知识条目](../../knowledge-base/edition-split/views.md#账号用量与充值)　基线 `3000410f7`。核对「AI 使用情况」与「充值」弹窗的正常界面入口。按能否打开弹窗判定，实际支付及到账未验证。

| 版本 | 建议判定 | 依据 |
| --- | --- | --- |
| yakit、irify、memfit | 有条件可达 | 社区账号各角色均有机会看到额度卡片。查看用量需要登录并取得用量详情，充值还可从 AI 额度耗尽提示进入。 |
| yakitEE、yakitSE、irifyEE | 正常操作不可达 | [企业登录](../../../app/renderer/src/main/src/pages/Login.tsx#L81)后，company 账号走[企业头像菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)。三版不拉取社区额度，AI 侧栏和聊天提示也不提供社区充值按钮。 |

### 哪些地方能打开

| 入口 | 查看用量 | 充值 |
| --- | --- | --- |
| [工作台头像](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L393) | 登录非 company 账号后，[有 API Key 数据才显示卡片](../../../app/renderer/src/main/src/components/CeUserMenu/CeUserMenu.tsx#L137)。[点击卡片](../../../app/renderer/src/main/src/components/CeUserMenu/CeUserMenu.tsx#L102)还要有用量详情。 | [卡片内的充值按钮](../../../app/renderer/src/main/src/components/CeUserMenu/CeUserTokenQuota.tsx#L28)单独响应，详情未返回也能打开。兑换另走独立弹窗。 |
| [AI 右侧栏展开时](../../../app/renderer/src/main/src/pages/ai-re-act/aiRightPanel/AIRightPanel.tsx#L442) | [社区系登录后有额度卡片](../../../app/renderer/src/main/src/pages/ai-re-act/aiRightPanel/AIContextSummaries/AIContextSummaries.tsx#L239)才可点击。侧栏发送查看事件，[顶栏拿到详情](../../../app/renderer/src/main/src/components/layout/userMenu/UserMenuModals.tsx#L142)才挂载弹窗。未登录显示「登录查看余额」。 | 侧栏卡片点击充值后[通知顶栏](../../../app/renderer/src/main/src/pages/ai-re-act/aiRightPanel/AIContextSummaries/AIContextSummaries.tsx#L167)。[使用情况弹窗内](../../../app/renderer/src/main/src/components/CeUserMenu/CeUsageStatisticsModal.tsx#L208)也有充值按钮，点击会[关闭统计并打开充值](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L523)。 |
| [AI 聊天额度耗尽提示](../../../app/renderer/src/main/src/pages/ai-re-act/aiReActChat/AIReActChat.tsx#L353) | 不直接打开用量弹窗。 | 社区系收到[有内容的实时额度耗尽通知](../../../app/renderer/src/main/src/pages/ai-re-act/hooks/grpcStreamHandler/aiOther.ts#L347)才显示[充值按钮](../../../app/renderer/src/main/src/pages/ai-re-act/aiReActChat/AIReActChat.tsx#L378)，普通限流不显示。已登录直接打开，未登录先登录，[成功后继续、取消后清除本次意图](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L113)。 |

### 拆版影响与验证

- [F06 数据统计页](../../knowledge-base/edition-split/views.md#账号菜单数据统计)另有角色限制。这里的[账号卡片](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L423)不要求管理员或操作员权限。顶栏共用[充值弹窗](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L549)及事件监听，监听本身没有版本判断。新增事件发送方时需复核企业系入口。
- [仅社区系拉取额度](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L588)。模拟新账号首次查询为空时，[头像菜单创建 API Key 后仅取用量详情](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L539)，可能要等[再次打开菜单刷新](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L470)才出现卡片。[AI 侧栏创建后立即重新查询](../../../app/renderer/src/main/src/pages/ai-re-act/aiRightPanel/AIContextSummaries/AIContextSummaries.tsx#L115)。回归新账号、详情缺失、登录取消、额度耗尽与普通限流，以及[充值或兑换成功后两处余额刷新](../../../app/renderer/src/main/src/pages/ai-re-act/aiRightPanel/AIContextSummaries/AIContextSummaries.tsx#L143)。
- 离线提取六版源码，模拟 432 组菜单条件、24 组侧栏条件和 96 组通知条件，并用模拟响应复核新账号首次加载和刷新。组合用于检查分支。9 个相关测试文件共 269 项通过。未启动客户端、调用真实账号接口、创建真实 API Key 或发起交易。
