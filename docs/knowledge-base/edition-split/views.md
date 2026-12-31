# 设置与窗口分发

来源为 [DEV-01 0.5](../../edition-split/archive/step-0.md#05-补齐页面实现弹窗与窗口)、[0.6](../../edition-split/archive/step-0.md#06-合并结果复核争议项)。源码基线为 `3000410f7`，静态核对，未运行客户端。

## Settings 与历史入口

- [ShortcutKey](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1094) 通过 `anchor="shortcut-key"` 打开设置。修改设置分组键时，要同时验证普通设置导航和快捷键入口能否定位到 [ShortcutKeySettings](../../../app/renderer/src/main/src/pages/settings/settingsContent/SettingsContent.tsx#L27)。
- 右键插件管理使用设置内的 [RightClickPluginsSettings](../../../app/renderer/src/main/src/pages/settings/settingsContent/SettingsContent.tsx#L33)。旧 `ManageRightClickPlugins` 仍有[打开分支](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1050)和[恢复分支](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2350)。修改路由或缓存格式时分别核对当前入口和历史标签恢复。
- [DEV-01 H22](../../edition-split/records/review-h.md#h22-复核记录) 已核实六版。编辑器右键「管理右键插件」会打开设置页的 `right-click-plugins` 面板，并定位到数据包右键分组。改设置锚点或右键插件面板时，同时回归编辑器管理入口、流量表管理入口和顶栏设置。
- [DEV-01 H23](../../edition-split/records/review-h.md#h23-复核记录) 已确认。AI 模型选择器的管理模型会打开设置页的 `ai-model` 面板。SCOPE-15 后独立 AI 会话仅计两版 IRify 和 Memfit。两版 Yakit 和 Memfit 仍可从 Web Fuzzer AI 面板进入。改设置锚点或 AI 模型面板时，同时回归这两处选择器和顶栏设置。
- [DEV-01 H15～H23 二次复核](../../edition-split/records/review-h.md#h15h23-二次复核) 保留当时的交互问题。[Web Fuzzer](entry-points.md#报文编辑器发送到-web-fuzzer) 和 [WebSocket Fuzzer](entry-points.md#报文编辑器发送到-websocket-fuzzer) 仅 yakit、yakitEE、memfit 保留。回归 [H22 引擎版本检查](entry-points.md#编辑器插件管理打开设置)和 [H23 无模型提示](entry-points.md#ai-模型选择器打开设置)时按各自的现行入口验证。
- [DEV-01 H24～H25 二次复核](../../edition-split/records/review-h.md#h24h25-二次复核) 中 H24 旧聊天入口仍排除。[H25 引擎事件](entry-points.md#引擎事件打开-web-fuzzer)仅计上述三个版本，其他三版验证跳转限制。缓存初始化可能覆盖 `openFlag`，创建失败后仍可能切页。

## CVE 数据库更新弹窗

[DEV-01 A01](../../edition-split/records/review-ab.md#a01-复核记录) 已确认。基线 `3000410f7`，静态核对。简易版 `yakitSE` 的正常操作不可达，其他五版可达。顶栏共用代码挂载了 `DatabaseUpdateModal`，能否显示取决于 [visible](../../../app/renderer/src/main/src/pages/cve/CVETable.tsx#L705)。不能按菜单是否可见来删除共用组件。

| 入口 | 影响范围和回归检查 |
| --- | --- |
| [顶栏设置](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1356) | [简易版设置](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)没有 CVE 分组，缓存管理不触发更新。新增 `onUIOpSettingMenuSelect` 发送方时检查是否能绕过菜单触发弹窗。其他五版检查全量和增量选项。 |
| [DB_CVE → CVEViewer](../../../app/renderer/src/main/src/pages/cve/CVEViewer.tsx#L62) | 已证实 yakit、yakitEE、memfit 可从管理页打开同一弹窗。数据库就绪时查[更新按钮](../../../app/renderer/src/main/src/pages/cve/CVETable.tsx#L428)，未就绪时查[初始化按钮](../../../app/renderer/src/main/src/pages/cve/CVETable.tsx#L481)。 |

[B04](../../edition-split/records/review-ab.md#b04-复核记录) 已确认 yakitSE、irify、irifyEE 不能进入 CVE 管理页。A01 的简易版不可达结论保持不变。irify、irifyEE 仍可从顶栏打开更新弹窗。管理页入口见 [CVE 管理页](entry-points.md#cve-管理页)。

## 项目加密导出与另存

[DEV-01 A02](../../edition-split/records/review-ab.md#a02-复核记录) 已确认。基线 `3000410f7`，静态核对。两项操作都复用 `NewProjectAndFolder`。简易版 `yakitSE` 的[专用菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)没有项目分组，[连接后跳过项目管理](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1748)，也[隐藏返回按钮](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1827)，两项操作均不可达。

| 打开方式 | 受影响版本和回归检查 |
| --- | --- |
| 工作区 → 顶栏设置 → 项目 → 加密导出 | 除简易版外的五版。检查 [encryptionProject](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L608) 使用当前项目 ID，打开导出表单。 |
| 项目管理 → 已有项目 → 导出 → 加密导出 | 同样五版。[列表操作](../../../app/renderer/src/main/src/pages/softwareSettings/ProjectManage.tsx#L720)使用选中项目的 ID。改共用组件时要验证列表和工作区两个实例。 |
| 工作区 → 顶栏设置 → 项目 → 保存为新项目 | yakit、yakitEE。检查 [canSaveTemporaryProject](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1148) 要求当前项目与临时项目 ID 匹配。普通项目不显示该选项。分别回归[仅保存和保存后进入](../../../app/renderer/src/main/src/pages/softwareSettings/ProjectManage.tsx#L2391)。 |

另存条件本身未排除简易版，实际限制来自菜单。若新增项目入口、修改启动分流或增加事件发送方，应重查简易版。改动表单还需检查[创建和导入](../../../app/renderer/src/main/src/pages/softwareSettings/ProjectManage.tsx#L714)。加密导出提交后也会使用 [TransferProject](../../../app/renderer/src/main/src/pages/softwareSettings/ProjectManage.tsx#L2408)，不能仅凭该组件出现就认定明文导出可达。

## 明文导出与传输进度

[DEV-01 A03](../../edition-split/records/review-ab.md#a03-复核记录) 已确认。基线 `3000410f7`，静态核对。简易版没有项目菜单，跳过项目管理，明文导出弹窗不可达。若更改项目管理入口、启动分流或菜单事件，同时复核 [A02](#项目加密导出与另存)。

- 其他五版可从[工作区顶栏](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L628)导出当前项目，或从[项目管理页](../../../app/renderer/src/main/src/pages/softwareSettings/ProjectManage.tsx#L728)导出选中项目。回归时分别核对项目 ID、进度和取消操作。
- [TransferProject](../../../app/renderer/src/main/src/pages/softwareSettings/ProjectManage.tsx#L2438) 还显示加密导出和导入进度。修改取消逻辑时检查 [usedBy 分支](../../../app/renderer/src/main/src/pages/softwareSettings/ProjectManage.tsx#L2538)，避免加密导出取消时误触发临时项目清理。
- [手动上传](../../../app/renderer/src/main/src/pages/SelectUpload.tsx#L148)和[自动同步](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L377)调用导出接口，不打开此弹窗。改接口时也要回归这两条流程。

## Electron 窗口

多个窗口共用 HTML 或渲染入口。修改加载页、查询参数或初始化逻辑时，按下表检查各调用方。窗口创建成功后还要确认进入了预期视图。

| 改动点 | 可能影响的已有流程 | 回归检查 |
| --- | --- | --- |
| [主进程加载地址](../../../app/main/index.js#L227) | Link 使用 `engine-link.html`，[主窗口](../../../app/main/index.js#L295)加载主渲染端 | 分别检查引擎连接页与主界面，开发地址和打包文件都要考虑 |
| [aux-bootstrap.ts](../../../app/renderer/src/main/src/auxWindow/aux-bootstrap.ts#L2) | 普通 Aux 启动 `aux-entry`，Child 借用 `yakit-aux.html?mode=child-loading` 作为占位 | 检查 Aux 内容正常，Child 发出 `ready-to-load-child` 后[切换到正式页面](../../../app/main/handlers/openNewChildWindow/index.js#L127)，不滞留在加载提示 |
| [index.tsx 的 windowType 分发](../../../app/renderer/src/main/src/index.tsx#L94) | 默认 `NewApp`、`window=child` 的 `ChildNewApp`、`window=markdown-pdf-print` 的 `MarkdownPdfPrintPage` | 回归主界面、独立子窗口和 [Markdown PDF 打印](../../../app/main/handlers/assets.js#L1046)，防止取错视图 |

报告模板 PDF 和导出资源各有自己的加载点。详见[窗口配对](../../edition-split/archive/step-0.md#弹窗与窗口配对)。版本范围按实际发起方核对，不能仅凭共用窗口推断六版均有业务入口。

## 账号菜单用户管理

[DEV-01 F01](../../edition-split/records/review-df.md#f01-复核记录) 已确认。基线 `3000410f7`，静态核对。企业账号用户管理页是 [YakitRoute.AccountAdminPage → AccountAdminPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1022)。yakit、irify、memfit 当前正常操作不可达。yakitEE、yakitSE、irifyEE 保持可达。同名的平台用户管理页是 `TrustListPage`，见 [F04](#账号菜单平台用户管理)。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [Login 的企业/社区分流](../../../app/renderer/src/main/src/pages/Login.tsx#L81)、[GitHub 登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)、[微信登录](../../../app/renderer/src/main/src/pages/Login.tsx#L122) | 三版社区版的本页 | 确认社区版登录框仍只有 GitHub 或微信。企业版仍走企业域登录。 |
| [头像菜单 platform 分支](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)、[CE 管理员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L462)、[account-admin 打开本页](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L694) | 六版头像菜单 | 非 company 账号不应出现用户管理。company 且 admin 时应能打开本页。不要把管理员结果套用给其他角色。 |
| [OAuth 回调写入 from_platform](../../../app/main/handlers/userInfo.js#L53)、[社区版 token 恢复](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L196) | 三版社区版的本页 | 若 GitHub、微信回调或 token 恢复返回 `from_platform=company` 且角色为 admin，回查 F01。 |

改登录分流、头像菜单或 `from_platform` 写入时，同时检查 F02 角色管理、F04 平台用户管理和 F08 插件管理。F 组不可达依赖登录平台和角色，不是版本硬限制。实际裁剪前见[拆分实施约束](inventory.md#拆分实施约束)。

## 账号菜单修改密码

[DEV-01 L01](../../edition-split/tasks/DEV-01.md#还要核对什么) · [源码与六版复核](../../edition-split/records/review-account.md#l01-修改密码) · [J02 企业域登录](startup.md#企业域配置与登录) · [F01 用户管理](#账号菜单用户管理)

- yakitEE、yakitSE、irifyEE 的 company 账号各角色都能从头像菜单修改自己的密码。yakit、irify、memfit 正常登录没有手动或自动入口。平台来自登录结果，改登录回调或自动登录时回归菜单分流。
- 企业登录的 loginTime 为空或 0 时，三版都强制改密。仅 yakitEE、irifyEE 会在登录时读取 forceChangePwd，开启后严格超过配置天数才触发。简易版无该配置，保留首次登录判断。
- 手动打开 SetPassword 可关闭，强制通知打开时关闭按钮、遮罩和 Esc 均不可用。回归改密成功后的普通注销和动态控制退出。修改用户资料接口时同时检查头像更新，管理员重置他人密码另见 F01。

## 账号菜单上传数据

[DEV-01 L02](../../edition-split/tasks/DEV-01.md#还要核对什么) · [源码与六版复核](../../edition-split/records/review-account.md#l02-上传数据) · [J02 企业域登录](startup.md#企业域配置与登录)

- 仅 yakitEE、irifyEE 的 company 账号各角色都能从头像菜单打开 SelectUpload。简易版管理员菜单没有该项，其他角色会过滤它。yakit、irify、memfit 正常登录也没有这个入口。
- 手动选择单个项目，ExportProject 导出成功后调用 split-upload 分片上传。登录时自动上传有独立的配置和项目筛选，风险表上传另计。简易版仍需保留登录数据同步。
- 回归子目录选择、导出和上传失败、文件大小限制、取消与直接关闭。关闭弹窗未请求取消分片上传。主进程的取消标志由多个任务共用，同时回归自动上传项目、手动上传项目和插件库上传并发时的表现。

## 账号菜单角色管理

[DEV-01 F02](../../edition-split/records/review-df.md#f02-复核记录) 已确认。基线 `3000410f7`，静态核对。角色管理页是 [YakitRoute.RoleAdminPage → RoleAdminPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1024)。yakit、irify、memfit 当前正常操作不可达。yakitEE、yakitSE、irifyEE 保持可达。登录分流与 [F01](#账号菜单用户管理) 相同。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [Login 的企业/社区分流](../../../app/renderer/src/main/src/pages/Login.tsx#L81)、[GitHub 登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)、[微信登录](../../../app/renderer/src/main/src/pages/Login.tsx#L122) | 三版社区版的本页 | 确认社区版登录框仍只有 GitHub 或微信。企业版仍走企业域登录。 |
| [头像菜单 platform 分支](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)、[CE 管理员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L462)、[role-admin 打开本页](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L691) | 六版头像菜单 | 非 company 账号不应出现角色管理。company 且 admin 时应能打开本页。不要把管理员结果套用给其他角色。 |
| [OAuth 回调写入 from_platform](../../../app/main/handlers/userInfo.js#L53)、[社区版 token 恢复](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L196) | 三版社区版的本页 | 若 GitHub、微信回调或 token 恢复返回 `from_platform=company` 且角色为 admin，回查 F02。 |

改登录分流、头像菜单或 `from_platform` 写入时，同时检查 F01 用户管理、F04 平台用户管理和 F08 插件管理。

## 账号菜单远程管理

[DEV-01 F03](../../edition-split/records/review-df.md#f03-复核记录) 已确认。基线 `3000410f7`，静态核对。远程管理页是 [YakitRoute.ControlAdminPage → ControlAdminPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1032)。yakit、yakitSE、irify、memfit 当前正常操作不可达。yakitEE、irifyEE 保持可达。头像菜单里的「发起远程」打开弹窗，不是本页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [Login 的企业/社区分流](../../../app/renderer/src/main/src/pages/Login.tsx#L81)、[GitHub 登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)、[微信登录](../../../app/renderer/src/main/src/pages/Login.tsx#L122) | 三版社区版的本页 | 确认社区版登录框仍只有 GitHub 或微信。企业版仍走企业域登录。 |
| [简易版 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L323)、[非简易版 company admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L340)、[control-admin 打开本页](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L706) | 六版头像菜单 | 简易版 admin 不应出现远程管理。非简易版 company 且 admin 时应能打开本页。发起远程仍只打开弹窗。 |
| [OAuth 回调写入 from_platform](../../../app/main/handlers/userInfo.js#L53)、[社区版 token 恢复](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L196) | 三版社区版的本页 | 若 GitHub、微信回调或 token 恢复返回 `from_platform=company` 且角色为 admin，回查 F03。 |

改登录分流、头像菜单或 `from_platform` 写入时，同时检查 F01、F02、F04 和 F08。`ControlAdminPage` 与发起远程弹窗同在 [DynamicControl.tsx](../../../app/renderer/src/main/src/pages/dynamicControl/DynamicControl.tsx#L352)，[UserMenuModals](../../../app/renderer/src/main/src/components/layout/userMenu/UserMenuModals.tsx#L20) 和 [MainOperator](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L45) 都会用到该文件。本页不可达时不要整文件剔除。

## 账号菜单发起远程

[DEV-01 L03](../../edition-split/tasks/DEV-01.md#还要核对什么) · [源码与六版复核](../../edition-split/records/review-account.md#l03-发起远程) · [F03 远程管理](#账号菜单远程管理) · [L01 修改密码](#账号菜单修改密码)

- yakitEE、irifyEE 的 company 账号各角色均可发起远程。yakitSE 仅非 admin 可用，admin 没有发起和退出两项。yakit、irify、memfit 正常登录无入口。
- 发起远程打开角色选择弹窗。控制端连接成功后，头像菜单按 isDynamicStatus 显示退出远程，退出时切回本地并保留登录。受控端按 isDynamicSelfStatus 记录状态，在「远程控制中」界面退出。
- 简易版排除 F03 远程管理页时保留 DynamicControl.tsx 中的会话弹窗及受控界面。回归 admin 与非 admin 菜单、选择身份后返回、连接失败、两端退出和改密后注销。

## 账号菜单平台用户管理

[DEV-01 F04](../../edition-split/records/review-df.md#f04-复核记录) 已确认。基线 `3000410f7`，静态核对。平台用户管理页是 [YakitRoute.TrustListPage → TrustListPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1030)。yakitEE、yakitSE、irifyEE 当前正常操作不可达。yakit、irify、memfit 保持可达。同名的企业账号用户管理页是 `AccountAdminPage`，见 [F01](#账号菜单用户管理)。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [Login 的企业/社区分流](../../../app/renderer/src/main/src/pages/Login.tsx#L81)、[企业登录](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110)、[urm/login 写入 from_platform](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L97) | 三个企业系版本的本页 | 确认企业版仍走企业域登录。企业登录返回 company 时不应出现平台用户管理。 |
| [头像菜单 platform 分支](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)、[CE 超管菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L441)、[trust-list 打开本页](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L684) | 六版头像菜单 | company 账号不应出现平台用户管理。非 company 且 superAdmin 时应能打开本页。不要把超管结果套用给其他角色。 |
| [company-sign-in 写入 from_platform](../../../app/main/handlers/userInfo.js#L293)、[企业登录跳过](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L358) | 三个企业系版本的本页 | 若企业登录返回非 company 且角色为 superAdmin，回查 F04。跳过登录后不应出现已登录超管菜单。 |

改登录分流、头像菜单或 `from_platform` 写入时，同时检查 F01 用户管理、F02 角色管理、F03 远程管理、F05 License 管理、F07 误报记录和 F08 插件管理。

## 账号菜单License管理

批量激活沿用本页的版本和角色条件。依据 `8b358e45548` 和本地修订，以下流程已用 Vitest 模拟请求验证。实际服务端额度变化及 Electron 文件对话框仍需联调。

- [单条与批量激活](../../../app/renderer/src/main/src/pages/loginOperationMenu/LicenseAdminPage.tsx) 共用企业摘要。普通搜索每页 20 条，只采用最新结果，滚动到末页后停止加载。行内生成及批量结果未知时用完整企业名称核验，仅请求首页 100 条，按 ID 匹配。
- 核验正常返回空列表或未命中时，保留原企业并隐藏旧额度，允许继续操作。单条生成沿用原记录的 `maxUser`，批量由服务端读取配置。请求失败或数据异常需重试。同名不同 ID 且未命中原 ID 时阻止提交，行内入口需刷新列表再选，批量入口保留文件供重新选择企业。实际分页上限和服务端对旧授权用户数的处理需联调。
- [申请码文件](../../../app/renderer/src/main/src/pages/loginOperationMenu/BatchLicenseFile.tsx) 在选择和拖入时检查文件名。回归时用含双引号或反斜杠的文件名检查重命名提示，再选择合法文件恢复提交。
- 排除鉴权错误后，HTTP 209 或 200 返回 `ok: false` 时依次使用有效的 `reason`、`message` 或通用失败提示，不新增重试确认。批量结果未知时刷新列表并核验所选企业额度。在同一弹窗再次提交原企业 ID 或原名称仍需确认，回归时覆盖切换企业、核验未命中和企业更名。
- [主进程上传](../../../app/main/licenseActivationBatch.js) 通过 `license-activation-batch` 调用 `license/activation/batch`。回归时用真实工作簿、截断文件、普通 ZIP 和 JSON 业务错误检查响应处理。客户端检查工作簿结构，行级错误见返回文件。
- 批量弹窗挂载期间拦截当前配置的 `removePage` 快捷键。处理和保存期间禁止关闭，有未保存结果时先确认放弃，重新保存复用原结果。弹窗卸载时移除监听。隔离浏览器验证遮罩能阻止鼠标点击底层标签、关闭按钮和唤起标签右键菜单。程序直接移除页面或强退不受弹窗保护。

[DEV-01 F05](../../edition-split/records/review-df.md#f05-复核记录) 已确认。基线 `3000410f7`，静态核对。License 管理页是 [YakitRoute.LicenseAdminPage → LicenseAdminPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1028)。yakitEE、yakitSE、irifyEE 当前正常操作不可达。yakit、irify、memfit 保持可达。企业激活页是 [LicensePage](../../../app/renderer/src/main/src/pages/LicensePage.tsx#L22)，属于启动登录流程，不是本页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [Login 的企业/社区分流](../../../app/renderer/src/main/src/pages/Login.tsx#L81)、[企业登录](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110)、[企业激活页](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L117)、[urm/login 写入 from_platform](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L97) | 六版清单中的三个企业系版本 | 确认企业版仍走企业域登录。启动时的激活条件见 [J01 企业授权激活](startup.md#企业授权激活)。企业登录返回 company 时不应出现 License 管理。 |
| [头像菜单 platform 分支](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)、[CE 超管菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L441)、[CE licenseAdmin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L491)、[license-admin 打开本页](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L698) | 六版头像菜单 | company 账号不应出现 License 管理。非 company 且 superAdmin 或 licenseAdmin 时应能打开本页。不要把超管结果套用给其他角色。 |
| [company-sign-in 写入 from_platform](../../../app/main/handlers/userInfo.js#L293)、[企业登录跳过](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L358) | 六版清单中的三个企业系版本 | 若企业登录返回非 company 且角色为 superAdmin 或 licenseAdmin，回查 F05。跳过登录后不应出现已登录超管或 licenseAdmin 菜单。 |

改登录分流、头像菜单或 `from_platform` 写入时，同时检查 F01 用户管理、F02 角色管理、F03 远程管理、F04 平台用户管理、F06 数据统计、F07 误报记录和 F08 插件管理。

## 账号菜单数据统计

[DEV-01 F06](../../edition-split/records/review-df.md#f06-复核记录) 已确认。基线 `3000410f7`，静态核对。数据统计页是 [YakitRoute.Data_Statistics → DataStatistics](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1060)。yakitEE、yakitSE、irifyEE 当前正常操作不可达。yakit、irify、memfit 保持可达。CE 头像里的用量统计打开的是 [CeUsageStatisticsModal](../../../app/renderer/src/main/src/components/layout/userMenu/UserMenuModals.tsx#L142)，不是本页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [Login 的企业/社区分流](../../../app/renderer/src/main/src/pages/Login.tsx#L81)、[企业登录](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110)、[urm/login 写入 from_platform](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L97) | 三个企业系版本的本页 | 确认企业版仍走企业域登录。企业登录返回 company 时不应出现数据统计页。 |
| [头像菜单 platform 分支](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L311)、[CE 超管菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L441)、[CE 管理员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L462)、[CE 操作员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L479)、[data-statistics 打开本页](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L710) | 六版头像菜单 | company 账号不应出现数据统计页。非 company 且 admin、superAdmin 或 operate 时应能打开本页。不要把管理员结果套用给其他角色。用量统计弹窗仍应单独打开。 |
| [company-sign-in 写入 from_platform](../../../app/main/handlers/userInfo.js#L293)、[企业登录跳过](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L358)、[未登录关闭本页](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2970) | 三个企业系版本的本页 | 若企业登录返回非 company 且角色为 admin、superAdmin 或 operate，回查 F06。跳过登录后不应出现已登录对应角色菜单。 |

改登录分流、头像菜单或 `from_platform` 写入时，同时检查 F01 用户管理、F02 角色管理、F03 远程管理、F04 平台用户管理、F05 License 管理、F07 误报记录和 F08 插件管理。

## 账号用量与充值

[DEV-01 L04](../../edition-split/tasks/DEV-01.md#还要核对什么) · [源码与六版复核](../../edition-split/records/review-account.md#l04-账号用量与充值) · [F06 数据统计](#账号菜单数据统计) · [J04 AI 工作台](startup.md#ai-工作台外壳)

- yakit、irify、memfit 的社区账号各角色均可使用。头像和 AI 右侧栏有额度数据时显示卡片，可充值或兑换。打开「AI 使用情况」还需要顶栏取得用量详情。F06 数据统计页有独立的角色限制。
- AI 聊天收到额度耗尽提示可直接请求充值。未登录时先登录，登录成功后继续，取消则清除本次意图。普通限流不触发。企业系三版无正常入口，仍有共用弹窗和监听，增加事件发送方时复核版本条件。
- 回归新账号首次创建 API Key、详情加载失败、登录取消、额度耗尽、从用量弹窗充值、充值或兑换后两处余额刷新。新账号可能需要重新打开头像菜单才显示卡片，AI 侧栏创建成功后立即再查。

## 账号菜单误报记录

[DEV-01 F07](../../edition-split/records/review-df.md#f07-复核记录) 已确认。基线 `3000410f7`，静态核对。误报记录页是 [YakitRoute.Misstatement → Misstatement](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1008)。yakitSE 当前正常操作不可达。yakit、yakitEE、irify、irifyEE、memfit 保持可达。风险表和审计漏洞表的误报反馈只提交记录，不打开本页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [Login 的企业/社区分流](../../../app/renderer/src/main/src/pages/Login.tsx#L81)、[企业登录](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L110)、[urm/login 写入 from_platform](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L97) | 简易版的本页 | 确认简易版仍走企业域登录。企业登录返回 company 时不应出现误报记录。 |
| [简易版 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L323)、[非 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L369)、[简易版过滤](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L395)、[misstatement 打开本页](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L722) | 六版头像菜单 | 简易版 admin 与非 admin 都不应出现误报记录。非简易版 company 且 admin、superAdmin 或 auditor 时应能打开本页。不要把管理员结果套用给其他角色。误报反馈仍只提交记录。 |
| [company-sign-in 写入 from_platform](../../../app/main/handlers/userInfo.js#L293)、[企业登录跳过](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L358)、[风险表误报反馈](../../../app/renderer/src/main/src/pages/risks/YakitRiskTable/YakitRiskTable.tsx#L820)、[审计漏洞表误报反馈](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L451) | 简易版的本页 | 若企业登录返回非 company 且角色为 admin、superAdmin 或 auditor，回查 F07。跳过登录后不应出现已登录对应角色菜单。 |

改登录分流、头像菜单或 `from_platform` 写入时，同时检查 F01 用户管理、F02 角色管理、F03 远程管理、F04 平台用户管理、F05 License 管理、F06 数据统计和 F08 插件管理。

## 账号菜单插件管理

[DEV-01 F08](../../edition-split/records/review-df.md#f08-复核记录) 已确认。基线 `3000410f7`，静态核对。插件管理页是 [YakitRoute.Plugin_Audit → OnlineJudgment / PluginManage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1050)。irify 当前正常操作不可达。yakit、yakitEE、yakitSE、irifyEE、memfit 保持可达。插件商店 `Plugin_Hub` 是另一页。插件商店里的 `OnlineJudgment` 只做登录判断，不打开本页。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [Login 的企业/社区分流](../../../app/renderer/src/main/src/pages/Login.tsx#L81)、[GitHub 登录](../../../app/renderer/src/main/src/pages/Login.tsx#L115)、[微信登录](../../../app/renderer/src/main/src/pages/Login.tsx#L122) | IRify 社区版的本页 | 确认 IRify 社区版登录框仍只有 GitHub 或微信。企业版仍走企业域登录。 |
| [CE 超管菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L442)、[CE 管理员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L462)、[CE 审核员菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L503)、[IRify 过滤](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L456)、[plugin-audit 打开本页](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L701) | 六版头像菜单 | IRify 社区版非 company 且超管、管理员或审核员时不应出现插件管理。社区版和 Memfit 对应角色时应能打开本页。IRify 企业版 company 且 auditor 时应能打开本页。不要把管理员结果套用给其他角色。 |
| [OAuth 回调写入 from_platform](../../../app/main/handlers/userInfo.js#L53)、[社区版 token 恢复](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L196)、[company 非 admin 菜单](../../../app/renderer/src/main/src/components/layout/userMenu/useUserMenu.tsx#L369) | IRify 社区版的本页 | 若 GitHub、微信回调或 token 恢复返回 `from_platform=company` 且角色为 auditor，回查 F08。company 且 admin 时 IRify 仍应去掉插件管理。 |

改登录分流、头像菜单或 `from_platform` 写入时，同时检查 F01 用户管理、F02 角色管理、F03 远程管理、F04 平台用户管理、F05 License 管理、F06 数据统计和 F07 误报记录。[OnlineJudgment](../../../app/renderer/src/main/src/pages/plugins/onlineJudgment/OnlineJudgment.tsx#L19) 还被插件商店和笔记页用作登录判断，本页不可达时不要整文件剔除。

## SSA 审计风险详情

[DEV-01 C07](../../edition-split/records/review-c.md#c07-复核记录) 已确认。基线 `3000410f7`，静态核对。组件是 [YakitAuditRiskDetails](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1375)。SCOPE-10 后仅 irify、irifyEE 有已核实入口。该组件会作为审计漏洞表的右侧详情、IRify 顶栏详情弹窗，以及 SSA 结果对比页的底部详情出现。顶栏代码扫描风险详情 `YakitCodeScanRiskDetails`、普通风险详情 `YakitRiskDetails`、代码审计页漏洞详情 `RightBugAuditResult`、误报详情 `MisstatementAuditRiskDetails` 是另外的组件。审计漏洞页、代码扫描页、规则管理页、SSA 结果对比页是另外的页面。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| [简易版顶栏 UIOpRisk](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L455)、[IRify 顶栏挂载条件](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L457)、[简易版设置菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L877)、[启动时请求打开 SimpleDetect](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980) | yakitSE 的本组件 | 简易版顶栏若收到[符合条件的普通风险](entry-points.md#c05-简易版历史风险)，点击后显示代码扫描风险详情。IRify 顶栏审计风险仍只在 IRify 挂载。简易版设置菜单仍没有 SSA 结果对比。 |
| SimpleDetect 的 [普通 risk 标签](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L153)、[ssa-risk 标签](../../../app/renderer/src/main/src/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult.tsx#L173)、[审计漏洞表](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1187) | yakitSE 的本组件 | 确认 SimpleDetect 默认结果仍用普通风险表。若结果出现 `ssa-risk` 标签，选中记录会展示本组件。 |
| IRify 顶栏审计风险、SSA 结果对比、审计漏洞表选中记录 | irify、irifyEE 的本组件 | 按各版已核实入口打开本组件。顶栏与审计漏洞独立页的入口仅计两版 IRify。顶栏需有 SSA 风险记录。从结果对比进入时需有对比结果。 |

[C01～C10 二次复核](../../edition-split/records/review-c.md#c01c10-二次复核)已分别登记审计漏洞页、代码扫描结果和规则编辑结果中的表内详情。验证 [C07 附加操作](../../../app/renderer/src/main/src/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable.tsx#L1559)时，分别检查进入代码审计的条件与 AI 按钮。简易版顶栏挂载的是 [YakitCodeScanRiskDetails](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L2977)，未传 `isShowExtra`。若异常恢复或切库后能通过扫描规则进入 C05，需再验证规则结果中的 C07。


SCOPE-03：Web Fuzzer 仅 yakit、yakitEE、memfit。其它三版原有 Web Fuzzer 页内调用仅作拆版回归依据，独立页面与共享组件按真实调用方判断。


SCOPE-07 已排除非 IRify 的代码扫描、规则管理和独立审计漏洞路径。[SCOPE-10](../../edition-split/records/product-questions.md#scope-10-复核) 再移除三个版本的 SSA 结果对比，Yakit 社区版、企业版和 Memfit 的 C07 随之失去最后一条已核实入口。此为依赖推演，仅调整视图归属。保留共用组件和其他风险视图。
