# 启动、首页与 Memfit 试验性菜单

来源为 [0.5](../../edition-split/archive/step-0.md#05-补齐页面实现弹窗与窗口) 和 [0.7](../../edition-split/tasks/DEV-01.md#还要核对什么)。源码基线为 `3000410f7`，静态核对，未运行客户端。

## NewHome

[启动时选择项目](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L1717)与进入项目后的首页分发是两个环节。开发环境和 Memfit 会尝试自动选择默认项目。按 [v3 的测量建议](../../edition-split/draft-v3.md#两个目标分开衡量)，用正式构建分别对比 Yakit 社区版的项目管理页、Memfit 的 AI 工作区，记录首屏可见与可操作时间。

进入项目后的首页由 [newRoute.tsx 中的 NewHome 分支](../../../app/renderer/src/main/src/routes/newRoute.tsx#L935)选择实现。两个 IRify 版本走 `IRifyHome`，其余版本如果进入该分支则使用 `Home`。是否会进入还取决于版本和模式，不能从分支默认值推断所有其他版本都显示首页。

- 改首页分发或 `isIRify()` 时，回归普通首页与 IRify 首页。改首页快捷按钮时，还要查以 `NewHome` 为起点的后续跳转。
- 改 [getDefaultFixedTabs](../../../app/renderer/src/main/src/routes/newRoute.tsx#L671) 时，同时核对 [getInitPageCache](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L528)。检查首次进入项目和切换模式后的标签。Yakit 经典模式与专家模式不同，Memfit 固定标签还涉及 [AI 会话与资源](ai-resources.md)。

## DB_ChaosMaker

**[SCOPE-21](../../edition-split/records/product-questions.md#scope-21-复核) · 2026-12-25**　Memfit 去掉 BAS 实验室和插件编辑器两个独立页。新决定取代了 SCOPE-01 中保留 BAS 实验室的要求。独立 BreachTrace 仍在本轮范围外，其[启动分支](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3006)不计入六版入口。

当前源码中两项都在顶栏设置的“试验性功能”下。[菜单键](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L859)和[版本过滤](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1014)表明六版中仅 Memfit 显示。拆版时需移除菜单项并限制工作区打开和恢复这两页。仅从 Memfit 专属键集合中删掉两个键，会让其他使用该菜单的版本也看到入口。

| 独立页 | 当前入口和工作区 | 拆版后回归 |
| --- | --- | --- |
| BAS 实验室 `DB_ChaosMaker` | [菜单](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L977) → [消息](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1366) → [工作区](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1658) → [ChaosMakerPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1040) | 六版都不能从菜单或旧标签打开该页。保留其他功能仍使用的[结果组件](../../../app/renderer/src/main/src/pages/chaosmaker/ChaosMakerRunningSteps.tsx#L162)。 |
| 插件编辑器 `Beta_DebugMonacoEditor` | [菜单名“(DEV)调试Playground”](../../../app/renderer/src/main/src/locales/zh/layout.json#L492) → [消息](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1369) → [工作区](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L1659) → [DebugMonacoEditorPage](../../../app/renderer/src/main/src/routes/newRoute.tsx#L1044) | 六版均不提供该独立页。Memfit 仍能[新建插件](../../../app/renderer/src/main/src/pages/pluginEditor/addYakitPlugin/AddYakitPlugin.tsx#L62)和[编辑代码](../../../app/renderer/src/main/src/pages/pluginEditor/editorCode/EditorCode.tsx#L566)。 |

[试验页](../../../app/renderer/src/main/src/pages/debugMonaco/DebugMonacoEditorPage.tsx#L100)和新建插件共用 `YakitEditor`。另有[弹窗容器](../../../app/renderer/src/main/src/components/playground/thirdPartyBinary/ThirdPartyBinaryManager.tsx#L392)使用试验页路由键定位挂载点，不算打开页面的入口。删除路由键前复查该引用。静态复核结果见 [DEV-01](../../edition-split/tasks/DEV-01.md#scope-21-增量复核)。

调整初始化顺序还可能影响简易版启动时对 `SimpleDetect` 的打开请求。检查自动打开与手动菜单时分别记录结果，见 [H01 复核记录](../../edition-split/records/review-h.md#h01-复核记录)。

## SimpleDetect 自动打开

[DEV-01 H01](../../edition-split/records/review-h.md#h01-复核记录) 发起人实测，简易版首次打开项目时未自动打开「安全检测」。可从简易菜单手动打开。此前提出的自动打开要求尚未在这一场景实现。

基线 `3000410f7`。简易版挂载时[发出打开请求](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2980)。随后 [softMode 初始化](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3033)会清空数据并[重写标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3047)，可能覆盖这次请求。具体原因未确认。再次打开项目的行为需单独验证。

| 改动点 | 可能影响的已有功能和版本 | 如何回归 |
| --- | --- | --- |
| 自动打开、extraOpenMenuPage、多开写入 | yakitSE 的 SimpleDetect 首屏 | 首次打开项目后不点击菜单，等初始化完成，检查是否出现并选中安全检测标签。与重新打开项目分开记录。 |
| [企业版初始化清空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3039)、[重写标签](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L3047)、[默认空列表](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L567) | yakitSE 的 SimpleDetect 首屏 | 改初始化顺序或默认标签时，检查简易版 SimpleDetect。 |
| [简易菜单安全检测](../../../app/renderer/src/main/src/routes/newRoute.tsx#L2433) | yakitSE 的 SimpleDetect 页面 | 从简易菜单手动打开，确认标签可见且选中。 |

## 企业授权激活

[DEV-01 J01](../../edition-split/tasks/DEV-01.md#还要核对什么) · [六版复核记录](../../edition-split/records/review-startup.md#j01-企业授权激活) · [F05 头像菜单中的 License 管理](views.md#账号菜单license管理)

- 主窗口连接引擎后，[UILayout](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L2049) 根据[版本初值](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L964)选择启动流程。[yakit、irify、memfit](../../../app/renderer/src/main/src/utils/envfile.tsx#L79) 不进入企业授权流程，启动时不显示 LicensePage。
- yakitEE、yakitSE、irifyEE 在正式环境启用授权校验时，[没有授权缓存或校验失败](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L62)会显示[激活页](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L117)。校验通过后再处理[J02 企业域配置与登录](#企业域配置与登录)。授权通过和账号已登录是两个独立状态。
- 改版本判断、授权校验或[退出通知](../../../app/main/handlers/userInfo.js#L357)时，回归六版首次启动和退出后的表现，企业系另测无缓存、失效、有效三种授权状态。开发环境的初始激活状态与正式环境有差异。

## 企业域配置与登录

[DEV-01 J02](../../edition-split/tasks/DEV-01.md#还要核对什么) · [六版复核记录](../../edition-split/records/review-startup.md#j02-企业域配置与登录) · [J01 企业授权激活](#企业授权激活)

- [主窗口连接引擎后](../../../app/renderer/src/main/src/components/layout/UILayout.tsx#L2049)，yakit、irify、memfit 不显示企业域登录表单。yakitEE、yakitSE、irifyEE [手动激活成功](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L80)后显示表单。缓存授权有效时，[主进程已登录](../../../app/renderer/src/main/src/pages/EnterpriseJudgeLogin.tsx#L38)会直接继续，未登录则显示表单。
- [主进程初始状态](../../../app/main/state.js#L4)为未登录。[启动时自动恢复账号](../../../app/renderer/src/main/src/newApp/NewApp.tsx#L174)只用于社区系。企业系完全退出后重启，即使[回填了账号](../../../app/renderer/src/main/src/components/ConfigPrivateDomain/ConfigPrivateDomain.tsx#L217)也要重新登录。
- 改启动流程时，分别回归首次激活、完全重启、主进程已登录时重新进入。改 ConfigPrivateDomain 时，同时检查[工作台登录](../../../app/renderer/src/main/src/pages/Login.tsx#L81)复用的企业表单和其余三版的 GitHub、微信分流。改地址存储时，另测[通用设置里的插件源](../../../app/renderer/src/main/src/pages/settings/settingsContent/general/GeneralSettings.tsx#L272)。

## 插件下载提示

[DEV-01 J03](../../edition-split/tasks/DEV-01.md#还要核对什么) · [六版复核记录](../../edition-split/records/review-startup.md#j03-插件下载提示) · [H01 安全检测首屏](#simpledetect-自动打开)

- 只有 yakitSE 在[工作台挂载时](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2978)查询 `yak`、`mitm`、`codec`、`context-menu`、`packet-hack`、`port-scan` 六类插件并据此自动弹窗。[查询成功且 Data 为空](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L2989)才显示「导入插件」。引擎可能自带插件，首次安装不一定弹窗。其他五版不触发此弹窗。
- [一键导入](../../../app/renderer/src/main/src/pages/simpleDetect/SimpleDetect.tsx#L980)由用户点击，未登录先提示登录，已登录才请求下载。[全局状态栏](../../../app/renderer/src/main/src/components/layout/GlobalState.tsx#L178)单独按总数判断，简易版少于 100 个时可提示。改数量条件时，用空结果和少量匹配插件分别回归两处提示。
- [工作台从 SimpleDetect 模块加载弹窗](../../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L95)。拆分模块或调整工作台初始化时，分别检查安全检测标签与弹窗，后者不依赖前者成功打开。另查其余五版是否误弹，打包时再核对模块归属。

## AI 工作台外壳

[DEV-01 J04](../../edition-split/tasks/DEV-01.md#还要核对什么) · [六版复核记录](../../edition-split/records/review-startup.md#j04-ai-工作台外壳) · [C09 独立 AI 会话页](ai-resources.md#简易版-ai-agent)

- [MainOperator](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L545) 只在 [memfit](../../../app/renderer/src/main/src/utils/envfile.tsx#L107) 用 MemfitWorkspace 包住主工作区。[左侧 AI 侧栏](../../../app/renderer/src/main/src/pages/MemfitWorkspace/MemfitWorkspace.tsx#L127)与右侧页面同时保留。irify、irifyEE 能打开独立 AI 会话页，yakit、yakitEE 按 SCOPE-15 去掉独立会话、保留内嵌 AI。这四版均无 Memfit 布局。yakitSE 两者均不可达。
- 分栏时[读取展开偏好](../../../app/renderer/src/main/src/pages/MemfitWorkspace/MemfitWorkspace.tsx#L46)，收起仍保留[标签栏](../../../app/renderer/src/main/src/pages/ai-agent/AIAgentSideList.tsx#L103)。[宽度不足](../../../app/renderer/src/main/src/pages/MemfitWorkspace/MemfitWorkspace.tsx#L75)时切换为浮层，浮层开关不改写分栏偏好。改布局时回归展开、收起、自动隐藏、宽窄屏切换及右侧页面状态。
- 共享工作台[静态导入外壳](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L31)。拆分时检查其他五版不渲染该侧栏，按 C09 回归会话入口，并另查构建产物是否包含相关模块。

### 工作区文件发送到对话

Memfit 左侧的 [AIWorkspace](../../../app/renderer/src/main/src/pages/ai-agent/aiWorkspace/AIWorkspace.tsx) 从当前会话草稿读取 `addedFilePaths`。[FileTreeSystemItem](../../../app/renderer/src/main/src/pages/ai-agent/components/aiFileSystemList/FileTreeSystemItem/FileTreeSystemIem.tsx) 在支持自由对话的页面为未引用的文件和文件夹显示悬浮按钮，与右键菜单共用 `sendToChat`，将路径作为引用插入输入框。双勾表示草稿已引用该路径，悬浮可取消。

来源为文件树悬浮发送需求，基于 `3641cd002` 和本地未提交修改。[组件测试](../../../app/renderer/src/main/src/pages/ai-agent/components/aiFileSystemList/FileTreeSystemItem/__test__/FileTreeSystemIem.test.tsx) 覆盖页面切换、编辑态和点击不触发节点选择。无头 Chrome 验证了移入显示、移出隐藏和根目录搜索可独立点击。

### 侧栏新建会话的工作区

Memfit 的 [SessionSpace](../../../app/renderer/src/main/src/pages/ai-agent/aiWorkspace/SessionSpace/SessionSpace.tsx) 在「本空间」下新建时沿用当前工作区。点击「全部」只筛选列表，在该范围点击新建才[切到未绑定工作区](../../../app/renderer/src/main/src/pages/ai-agent/aiWorkspace/alignCurrentWorkspace.ts)。工具栏、紧凑菜单和空列表共用此操作。飞书、钉钉筛选沿用原行为。

[useStartAIChat](../../../app/renderer/src/main/src/pages/ai-re-act/hooks/useStartAIChat.ts) 在普通会话首次发送时读取当前工作区，未绑定时 `WorkSpaceId` 为 0。发送前手动切换工作区会改变归属。编程模式仍要求选择含源目录的工作区。

来源为「全部」下新建会话默认未绑定的需求，基于 `9064584de` 和本地未提交修改。[侧栏测试](../../../app/renderer/src/main/src/pages/ai-agent/aiWorkspace/SessionSpace/__test__/SessionSpace.test.tsx) 验证点击新建前后的工作区，[首次发送测试](../../../app/renderer/src/main/src/pages/ai-re-act/hooks/__test__/useStartAIChat.test.tsx) 验证连接成功后保留提交时的归属。

### 会话工作区选择器

Memfit 侧栏的活跃会话和历史会话通过 [useSessionWorkspaceModal](../../../app/renderer/src/main/src/pages/ai-agent/aiWorkspace/SessionSpace/useSessionMenu.tsx) 共用 [WorkspacePicker](../../../app/renderer/src/main/src/pages/ai-agent/aiWorkspace/SessionSpace/WorkspacePicker/WorkspacePicker.tsx)。添加和移动会话时，[搜索框与选项高亮](../../../app/renderer/src/main/src/pages/ai-agent/aiWorkspace/SessionSpace/WorkspacePicker/WorkspacePicker.module.scss)左右各留 20px。虚拟列表在右侧额外预留 [8px 滚动条](../../../app/renderer/src/main/src/theme/scrollbar.scss)和 4px 间距。

来源为边距对齐需求，基于 `b7fad9d81` 和本地未提交修改。无头 Chrome 使用项目样式和 Virtuoso 实测，1 项切换到 30 项再回到 1 项，两侧偏差均为 0px。回归时检查搜索过滤前后高亮边缘不移动，带路径的选项保持 38px 行高。

## 项目数据迁移

[DEV-01 J05](../../edition-split/tasks/DEV-01.md#还要核对什么) · [六版复核记录](../../edition-split/records/review-startup.md#j05-项目数据迁移) · [C01 审计项目管理页](entry-points.md#审计项目管理页)

- 仅 irify、irifyEE 在[工作台挂载时](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L480)用 `ProjectIds: [0]` 查询旧 SSA 编译记录。结果非空才提示，[确认后发起迁移](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L634)。取消只关闭本次提示，再次挂载会重新查询。
- [顶栏设置 → 试验性功能](../../../app/renderer/src/main/src/components/layout/FuncDomain.tsx#L1011)中的 [SSA 项目编译历史](../../../app/renderer/src/main/src/pages/ssaCompileHistory/SSACompileHistory.tsx#L397)在原代码中对除 yakitSE 外的五版提供手动迁移。[SCOPE-10](../../edition-split/records/product-questions.md#scope-10-复核) 后仅两版 IRify 保留此页。[SCOPE-14](../../edition-split/records/product-questions.md#scope-14-复核) 又排除 yakitEE 的[审计项目管理](../../../app/renderer/src/main/src/pages/yakRunnerAuditCode/AuditCode/AuditCode.tsx#L3040)。两处手动入口都仅两版 IRify 保留。yakit、yakitEE、memfit 失去已知的手动入口，yakitSE 原未找到正常入口。
- [共用迁移窗口](../../../app/renderer/src/main/src/pages/YakRunnerProjectManager/YakRunnerProjectManager.tsx#L105)显示时立即请求迁移，手动入口不经过启动提示。拆分时按仍有入口的版本保留依赖，不清理旧数据。改动后用测试数据检查空结果、取消后再进入、确认、手动发起及停止。[请求](../../../app/protos/grpc.proto#L10310)不带所选行 ID，实际迁移范围和结果需结合引擎验证。

## 版本更新说明

[DEV-01 J06](../../edition-split/tasks/DEV-01.md#还要核对什么) · [六版复核记录](../../edition-split/records/review-startup.md#j06-版本更新说明)

- 只有 memfit 在[工作台](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L663)挂载 MemfitWhatsNewModal。[配置](../../../app/renderer/src/main/src/components/layout/whatsNew/memfitWhatsNewConfig.ts#L22)启用且内容非空时，客户端达到目标版本、本机未确认该版或更高版本才[自动展示](../../../app/renderer/src/main/src/components/layout/whatsNew/memfitWhatsNewConfig.ts#L88)。当前目标为 `1.1.1-1030`，共三页。
- [末页「知道了」](../../../app/renderer/src/main/src/components/layout/whatsNew/MemfitWhatsNewModal.tsx#L45)把目标版本写入本地 `WhatsNewAckVersion`。保留确认记录时，只改文案或升级客户端不会重弹。旧 AI 标题栏入口已删除，当前未找到手动重开入口。[软件升级提示](../../../app/renderer/src/main/src/components/layout/update/UpdateYakitAndYaklang.tsx#L224)单独判断。
- 改动后回归低版本、跨版本首次查看、确认后再进入、其余五版不展示。拆分时检查[静态导入](../../../app/renderer/src/main/src/pages/MainOperator.tsx#L65)及图片归属。改 GuideFooter 时同步回归[知识库引导](../../../app/renderer/src/main/src/pages/KnowledgeBase/compoment/KnowledgeBaseContent.tsx#L606)。
