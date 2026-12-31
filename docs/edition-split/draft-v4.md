# Yakit 六版拆分与首屏优化 · v4 技术设计讨论稿

[拆版首页](README.md) · [任务总览](README.md#任务总览) · [六版清单](inventory/index.html#review) · [公共决策](records/decisions.md) · [本稿维护分工](README.md#公共文档由谁维护)

**设计目标**　六版继续共用一套源码。构建时每版只选一次功能，菜单、搜索、标签和路由共用这份选择。运行时再根据用户、项目和权限展示工作区。

> **当前实现**　[A2](#版本入口) 接入六版构建入口和 Memfit 更新弹窗。[A4](#34-按版本装配菜单与内容区--a4) 由各版入口选择工作区，工作区决定菜单组件、传参和布局。标签栏与页面仍共用[原有内容区](#当前路径)。后文的目录、接口和 PR 划分是设计建议，产品范围以[生效决定](records/decisions.md#产品范围决策)为准。

| 我想知道 | 从这里读 |
| --- | --- |
| 为什么拆，拆到什么程度 | [一、设计目标与基本原则](#设计目标) |
| 哪些任务可以并行，先合入哪些 PR，何时验收 | [1.3 整体拆版计划](#整体拆版计划) |
| 代码放在哪里，谁调用谁 | [二、整体技术架构](#整体技术架构) |
| 接手一个框架或路由 PR，具体要改什么 | [三、第一阶段技术设计](#第一阶段技术设计) |
| 怎样查公共区域和业务页面中的版本差异与依赖 | [四、业务功能拆分与依赖治理](#第二阶段技术设计) |
| 怎样证明改动有效，还能正常发版 | [五、构建、性能与验证方案](#构建性能与验证方案) |
| 哪些做法还需要用实际结果确认 | [六、待验证的技术问题](#待验证的技术问题) |

<a id="设计目标"></a>

## 一、设计目标与基本原则

### 1.1 为什么要拆版

Yakit 社区版、企业版、简易版，IRify 社区版、企业版和 Memfit 共用一套代码。现在改一个版本的功能，经常要同时查好几个地方。

- A4 调整前，改 Memfit 分栏要在公共工作区里找版本判断，其他五版也可能受影响。
- 删掉一个菜单，搜索、分享和旧标签仍可能打开该页面。页面即使打不开，其他组件也可能把它带进安装包。
- 如果启动时提前加载暂时用不到的功能，用户就可能要多等一会儿才能操作。

### 1.2 最终希望达到什么效果

| 开发同事要做的事 | 希望改完后怎样做 |
| --- | --- |
| 修一个公共功能 | 修改一份实现，回归使用它的版本。 |
| 调整某一版的菜单或工作区布局 | 从该版入口找到差异，其他版本沿用原有配置。 |
| 给已有页面增加入口 | 引用现有页面 ID，复用打开逻辑，无需再登记一套路由。 |
| 减少包体积、加快启动 | 移除无用依赖，推迟加载暂时用不到的功能，分别测量效果。 |
| 拆版期间修问题、发版本 | 沿用日常命令，每次合入后都能独立构建和发版。 |

<a id="整体拆版计划"></a>

### 1.3 整体拆版计划

| 阶段 | 解决什么问题 | 怎么验收 |
| --- | --- | --- |
| 第一阶段 · 框架与路由 | 各版进入项目后，如何装配菜单与内容区、选择功能和打开页面 | 先用旧路由验收[六版工作区](#第一次验收--六版工作区)，再验收[六版新路由](#第二次验收--六版新路由)、自动检查和回退。 |
| [第二阶段 · 业务功能拆分与依赖治理](#第二阶段) | 公共区域和业务页面里，哪些功能要分版，哪些依赖可以共用 | 逐项核对处理结论，复测自动操作和手动入口，检查专属模块隔离和共用功能，实测包体积和启动耗时。 |

第一阶段暂列 **20 个候选 PR**，含暂缓的 A1。[A3](#33-项目启动流程--a3) 保留编号，移到第二阶段再评估。D1、D2 已并入前面的任务，D3 分四次合入。已合入的任务查 `master` 上的 [README 任务总览](README.md#任务总览)，在做的任务查对应分支或 PR 中的开发卡。

第一阶段各任务开工前确认负责人、范围和验收方式，平时只[复核本任务及关联影响](README.md#基线与增量复核)，见 [A2 示例](tasks/A2-六版构建入口/开发.md#结果与证据)。影响本次功能、权限或数据保存的问题随当前改动解决。其余业务差异和依赖按[第二阶段交接与验收](README.md#第二阶段交接与验收)记录。

**读图**　实线表示建议的合入顺序，虚线表示可提前准备。蓝色任务可与同一批的其他任务并行开发，绿色是验收节点，红色是六版一起切换路由的操作。

#### 第一次验收 · 六版工作区

**A、B、C 组共 15 个候选 PR。** 先用 Yakit 社区版和 Memfit 试点，再接入其余四版。验收时仍用旧路由，后续迁移延期也能正常发版。[查看分工](README.md#a-组)

```mermaid
flowchart TD
    start["对应任务的增量复核"] --> A1
    start --> A2
    subgraph windowGroup["窗口、版本入口与工作区"]
        A1["A1 公共顶栏（暂缓）"]
        A2["A2 构建时选版"] --> A4["A4 按版本装配菜单与内容区"]
    end
    A1 --> A5
    A4 --> A5
    subgraph configGroup["配置与跳转"]
        A5["A5 页面信息与参数"] --> A6["A6 版本功能清单"]
        A6 --> A7["A7 菜单与快捷入口"]
    end
    A7 --> A8["A8 业务跳转与标签恢复"]
    A7 --> B1
    A7 --> B3
    A7 --> B4
    subgraph pilotGroup["两版试点"]
        B1["B1 菜单与搜索"] --> B2["B2 菜单按钮"]
        B3["B3 快捷区与左栏"]
        B4["B4 拆分标签栏和页面内容"]
    end
    B2 --> pilot{"两版试点通过"}
    B3 --> pilot
    B4 --> pilot
    pilot --> C1["C1 IRify 社区版"]
    pilot --> C2["C2 Yakit 简易版"]
    pilot --> C3["C3 Yakit 企业版"]
    pilot --> C4["C4 IRify 企业版"]
    A8 --> check1
    C1 --> check1
    C2 --> check1
    C3 --> check1
    C4 --> check1
    check1{{"第一次验收 · 六版工作区"}}

    classDef parallel fill:#dbeafe,stroke:#3b82f6,color:#1e3a8a
    classDef gate fill:#dcfce7,stroke:#16a34a,color:#166534,stroke-width:2px
    class A8,B1,B3,B4,C1,C2,C3,C4 parallel
    style A1 fill:#fef3c7,stroke:#d97706,color:#92400e
    class check1 gate
```

| 什么时候可以开始 | 可开展的任务 | 合入时注意 |
| --- | --- | --- |
| 各自完成增量复核后 | A1、A2 | 两者互不依赖。A1 暂缓，A2 已合入。 |
| A2 合入后 | A4 按版本装配菜单与内容区 | 复用 A2 入口，不等 A1，不改项目启动和返回逻辑。 |
| A1、A2、A4 就绪后 | A5、A6 可先对齐字段 | 建议按 A5 → A6 → A7 合入。 |
| A7 稳定后 | A8、B1、B3、B4 | A8 与 B4 协调 `MainOperatorContent`。B1 先与 B3、B4 对齐搜索和「＋」弹层。 |
| B1 完成后 | B2 可与其他界面任务并行 | B1 先于 B2 合入。A8 可与试点分头推进，第一次验收前完成。 |
| 两版试点通过后 | C1～C4 | C2～C4 错开修改和合入 `HeardMenu`，保留各版角色与客户配置。 |

**验收时**逐版检查启动、项目切换、菜单与搜索、快捷区、标签恢复和带参跳转。企业版还要检查升级后的旧菜单、编辑保存和刷新行为。见[工作区验收用例](#试点与验证)。

#### 第二次验收 · 六版新路由

**D 组共 5 个 PR。** 分批迁移页面，最后一起切换。D3-1 至 D3-3 各自验证并合入，正式应用继续走旧路由。[查看分工](README.md#d-组)

```mermaid
flowchart TD
    check1{{"第一次验收通过"}} --> R1["D3-1 注册与校验机制"]
    R1 --> R2["D3-2 迁移普通页面"]
    R1 -. 可并行开发 .-> R3["D3-3 迁移带参及特殊页面"]
    R2 -->|先合入 D3-2| R3
    R3 --> ready{"六版切换前验证通过？"}
    ready -->|否| keep["保留旧路由，正常发版"]
    ready -->|是| switchAll["D3-4 六版统一切换新路由"]
    R1 -. 可提前准备规则 .-> D4["D4 接入 CI 自动检查"]
    switchAll -->|切换后启用| D4
    D4 --> check2{{"第二次验收 · 六版新路由"}}
    check2 --> review["六版整体增量复核和全局依赖扫描"]
    review -->|按功能交接| features["第二阶段 · 业务功能拆分与依赖治理"]
    features --> common["公共区域的业务逻辑"]
    common -->|其中一项| reassess["评估 A3 是否需要拆分"]
    features --> pages["业务页面及其依赖"]

    classDef parallel fill:#dbeafe,stroke:#3b82f6,color:#1e3a8a
    classDef gate fill:#dcfce7,stroke:#16a34a,color:#166534,stroke-width:2px
    class R2,R3,D4 parallel
    class check1,check2 gate
    style switchAll fill:#fee2e2,stroke:#ef4444,color:#991b1b,stroke-width:2px
```

| 任务 | 开发与合入要求 |
| --- | --- |
| D3-1 | 第一次验收后开始。新注册机制先用测试验证，正式应用仍用旧分发。 |
| D3-2、D3-3 | D3-1 接口稳定后可分头改不同页面，避免同时改同一个 `case`。先合普通页，再合特殊页，复用 A8 的入口测试。 |
| D3-4 | 前三项通过后单独评审、单独合入。切换前留好回退版本，查清同期新增、删除和调整的页面、路由及入口。任一版未通过就暂缓切换。 |
| D4 | 检查规则可提前准备。切换后再启用旧引用、重复注册和缺失实现检查。需要回退时先处理依赖新路由的检查，再撤回 D3-4。 |

**验收时**确认六版新路由生效、旧分发已移除，历史入口、参数、多开和权限符合预期，自动检查和回退方案可用。见[路由切换](#路由切换)、[验收用例](#试点与验证)和[发版与回退](#发版与回退)。

<a id="第二阶段"></a>

#### 第二阶段 · 业务功能拆分与依赖治理

第一阶段两次验收通过后、第二阶段开始前，按 [PLAN-01 第 5 项](tasks/00-前期准备/PLAN-01-整体拆版规划.md#验收)一起做[六版整体增量复核和全局依赖扫描](README.md#基线与增量复核)。结合两项结果和第一阶段遗留项，按功能分工。两个方向可以并行，同一份共用代码约定一人修改，各使用方分别验证。

| 方向 | 从哪里查 | 例子 |
| --- | --- | --- |
| 公共区域的业务逻辑 | 复评 [A3 项目启动流程](#33-项目启动流程--a3)，核对登录、项目切换、顶栏和工作台，包括没有独立页面的自动操作。 | IRify 进入工作台时检查旧数据，符合条件才提示迁移。 |
| 业务页面及其依赖 | 从页面追到按钮、弹窗、资源和其他调用方。 | Memfit 不提供 MITM 独立页，仍需保留快捷区的插件导入。 |

按[交接和验收规则](README.md#第二阶段交接与验收)逐项核对，参照[第二阶段技术设计](#第二阶段技术设计)判断哪些要拆、哪些可以共用。复测各版原有入口，检查正式产物，比较[安装包大小、首屏可操作时间和首次打开页面耗时](#两个目标分开衡量)。

### 1.4 开发过程中遵循的基本原则

1. **公共能力共用。** 多个版本共用一个功能时，保留一份实现，局部差异可以就近处理。
2. **构建时选版本。** 登录、角色、权限、项目、软件模式和客户偏好继续在运行时判断。
3. **大功能严格隔离，小差异允许共存。** 结合[实际依赖和维护成本](#版本差异的处理原则)决定哪些实现需要交给版本入口。
4. **同一份信息只维护一次。** 页面定义、版本选择、界面展示各有职责，菜单和路由复用选择结果。
5. **分开查功能、入口和产物。** 产品是否保留、用户能否打开、包里有没有代码，分别核实。
6. **按任务独立合入 `master`。** 保留业务目录、页面 ID、历史数据和调用方式。下一项推迟时，已合入的代码也能发版。
7. **用实际结果验证。** [A2 的自测](tasks/A2-六版构建入口/开发.md#验收)覆盖了六版渲染端，并核对了 Yakit 社区版和 Memfit 两个 Windows 安装包。其他版本的安装包、工作区、路由和首屏仍要分别验证。

<a id="版本差异的处理原则"></a>

### 1.5 哪些版本差异值得拆

先看其他版本会额外带入什么，再看拆开后要多维护多少配置和代码。

| 遇到的差异 | 建议做法 |
| --- | --- |
| 一处文案、按钮、轻量提示或几行逻辑 | 可以保留 `isMemfit()` 等局部判断，接受少量代码随其他版本一起打包。 |
| 多处重复的配置或行为 | 优先复用已有参数、回调或版本配置，避免到处写同样的判断。 |
| 版本专属的完整页面、复杂模块，或会额外带入大型依赖、大量图片的组件 | 只由需要的版本通过入口或路由引入。避免在公共默认配置里先导入再覆盖。 |

例如，Yakit 和 Memfit 共用任务列表，只有 Memfit 显示一条文字提示，可以写 `{isMemfit() && <MemfitTip />}`。如果静态导入了 `MemfitTip`，Yakit 即使不显示它，也可能带入它的代码。若提示又引入了 Yakit 原本不用的整套图表库，就应把图表实现交给 Memfit 入口，任务列表继续共用。

具体执行见[版本差异的开发与审查](README.md#版本差异的开发与审查)。

<a id="整体技术架构"></a>

## 二、整体技术架构

<a id="当前路径"></a>

### 2.1 现在从哪里打开页面

从 [NewApp](../../app/renderer/src/main/src/newApp/NewApp.tsx#L327) 进入主窗口后，普通标签沿这条路径显示页面。

```text
UILayout                         顶栏、进入项目
└─ MainOperator                  挂载本版工作区
   ├─ edition.Workspace          由本版工作区安排两个区域
   │  ├─ 菜单                    工作区选择组件并传参
   │  └─ content                 MainOperatorContent，Memfit 在外层增加 AI 分栏
   │     ├─ TabList              标签栏和「＋」搜索
   │     └─ TabChildren          通过 PageItem 和 newRoute.tsx 显示页面
   └─ edition.WhatsNewModal      A2 已接入
```

[MainOperator](../../app/renderer/src/main/src/pages/MainOperator.tsx) 通过 `edition.Workspace` 向各版提供打开页面、登记标签名、菜单显示状态和完整内容区。[PageItem](../../app/renderer/src/main/src/pages/layout/mainOperatorContent/PageItem/index.tsx) 仍调用 [newRoute.tsx](../../app/renderer/src/main/src/routes/newRoute.tsx) 的 `RouteToPageItem`。

### 2.2 拆完后各模块怎样配合

下图是 **D3-4 切换后的目标**。功能清单决定本版能提供什么，用户点击菜单或恢复旧标签时还要检查实际权限。箭头表示数据和请求的流向。

```mermaid
flowchart TD
  CLI["CLI -v"] --> Vite["Vite 选择一个版本入口"]
  Vite --> E["@/edition"]
  Common["公共默认配置"] --> E
  E -->|工作区和弹窗| Main["MainOperator"]
  Layout["UILayout（沿用现有项目流程）"] -->|进入工作区| Main
  Main --> Workspace["本版工作区"]
  Workspace --> UI["菜单、搜索、快捷区和标签"]
  E --> F["本版功能清单"]
  Info["页面 ID、名称和参数类型"] --> F
  F -->|展示和标签规则| UI
  F -->|选中的页面实现| Registry["本版路由注册表"]
  UI --> Open["解析目标，检查版本和权限"]
  Other["业务跳转、分享和标签恢复"] --> Open
  Registry -->|返回本版可用的目标| Open
  Open -->|通过后创建或复用标签| Item["PageItem"]
  Registry -->|提供页面实现| Item
  Item --> Page["业务页面和共用组件"]
```

### 2.3 源码放在哪里

从 `app/renderer/src/main/` 看起。`＋` 标出建议新增的文件或目录。每版已有 `index.ts`，其余文件有实际差异时再加。

```text
main/
├─ vite.config.mts                  主窗口构建配置
├─ editionAlias.mjs                 将 @/edition 指向一个版本入口
└─ src/
   ├─ edition.d.ts                  提供公共配置类型
   ├─ editions/
   │  ├─ base.ts                    配置类型和公共默认值
   │  ├─ PublicWorkspace.tsx         社区版工作区，Memfit 复用
   │  ├─ EnterpriseWorkspace.tsx     三个企业系版本共用
   │  ├─ DefaultWorkspaceLayout.tsx 菜单在上、内容在下的共用布局
   │  ├─ yakit/index.ts             Yakit 社区版
   │  ├─ yakitEE/index.ts           Yakit 企业版
   │  ├─ yakitSE/index.ts           Yakit 简易版
   │  ├─ irify/index.ts             IRify 社区版
   │  ├─ irifyEE/index.ts           IRify 企业版
   │  └─ memfit/
   │     ├─ index.ts                Memfit 配置和专属组件
   │     ├─ MemfitEditionWorkspace.tsx 在内容区外增加 AI 分栏
   │     └─ routes.ts            ＋ 选择功能，声明菜单和标签规则
   ├─ newApp/NewApp.tsx             应用入口
   ├─ components/layout/            顶栏、项目进入和公共窗口能力
   ├─ pages/
   │  ├─ MainOperator.tsx           挂载本版工作区并提供共用能力
   │  ├─ MemfitWorkspace/           Memfit 专属分栏
   │  ├─ layout/                    菜单、标签和内容区
   │  ├─ customizeMenu/             客户自定义菜单
   │  └─ …                          原有业务页面
   └─ routes/
      ├─ newRoute.tsx               迁移期间保留旧分发
      ├─ pageInfo.ts             ＋ 页面信息和参数类型
      ├─ openPage.ts             ＋ 工作区打开页面
      ├─ targets.ts              ＋ 识别跳转和恢复目标
      ├─ features/               ＋ 按功能组织页面渲染逻辑
      └─ registry.ts             ＋ 注册和查询当前版本的页面
```

### 2.4 改一个功能，要动哪些地方

下表适用于迁移后的代码。接手日常需求时，先查[任务总览](README.md#任务总览)和当前分支。页面还在用旧分发时，沿用现有入口，切换前再核对同期改动。

| 需求 | 从哪里改 | 依赖边界 |
| --- | --- | --- |
| 给共用组件加局部差异 | 原组件或调用方 | 按[版本差异的处理原则](#版本差异的处理原则)核对新增依赖。 |
| 替换本版菜单组件或参数 | 本版 `index.ts` 选用的 `Workspace` | 工作区负责传参。只有一版需要变化时，给该版单独装配，避免影响共用工作区的其他版本。 |
| 调整菜单和内容区的位置 | 本版工作区 | 可复用默认布局或自行排列。页面和标签状态由原内容区管理。 |
| 增加需要隔离的专属弹窗或侧栏 | 对应版本的入口或工作区 | 入口指定弹窗，工作区引入侧栏。公共配置不引入专属实现。 |
| 调整本版菜单顺序 | 本版功能清单 | 菜单和搜索读取同一来源。只取名称或图标时不用加载页面。 |
| 给已有页面增加跳转 | 工作区打开方法或业务目标解析 | 复用页面 ID 和参数。打开前检查版本范围和实际权限。 |
| 增加独立页面 | 定义页面信息和渲染实现，再由需要的版本选用 | 注册表读取本版选择。业务页面留在原目录，避免再手写一份全版本映射。 |
| 修改多个页面共用的组件 | 原组件和实际调用方 | 先反查使用方，逐版验证。公共组件避免从版本专属页面取工具。 |

<a id="第一阶段技术设计"></a>

## 三、第一阶段技术设计

**🔵 设计方案**　先用 Yakit 社区版和 Memfit 验证菜单、布局差异，再接入其余四版。合入顺序见[工作区流程图](#第一次验收--六版工作区)和[路由迁移流程图](#第二次验收--六版新路由)。

[A1、A2、A4 窗口与工作区](#窗口与选版) · [A5～A8 功能与跳转](#版本功能清单) · [B 组 菜单与标签](#菜单与标签) · [C 组 其余四版](#客户菜单) · [D 组 路由迁移](#路由切换)

<a id="窗口与选版"></a>

### 3.1 公共窗口与应用外壳 · A1

把 [UILayout](../../app/renderer/src/main/src/components/layout/UILayout.tsx) 两套顶栏重复的标题、功能区和状态显示放在一起。Windows 和 Linux 沿用原排列，macOS 保留自己的按钮位置和全屏行为。窗口拖动、双击、关闭和临时项目保存仍走原回调。

<a id="版本入口"></a>

### 3.2 构建时选择版本入口 · A2

**🟢 已有渲染端自测。** 六版日常命令保持不变。主窗口和入口检查共用 [CLI 版本列表](../../cli/env.mjs) `EDITION_VALUES`。按 [ARCH-08](records/decisions.md#arch-08)，指定 `breachtrace` 会报错。主窗口解析入口时未设置 `YAKIT_EDITION` 才默认选 Yakit。

```text
-v memfit → YAKIT_EDITION=memfit → 主窗口 Vite 配置调用 createEditionAlias()
          → @/edition 指向 src/editions/memfit/index.ts
          → MainOperator 读取 edition.Workspace 和 edition.WhatsNewModal
```

[base.ts](../../app/renderer/src/main/src/editions/base.ts) 定义工作区参数和版本配置，更新弹窗默认为 `null`。每个入口都要指定工作区。[Memfit](../../app/renderer/src/main/src/editions/memfit/index.ts) 选择带 AI 分栏的工作区，提供专属弹窗。

```ts
// editions/memfit/index.ts
import { MemfitWhatsNewModal } from '@/components/layout/whatsNew/MemfitWhatsNewModal'
import { baseEdition, type EditionConfig } from '../base'
import { MemfitEditionWorkspace } from './MemfitEditionWorkspace'

export const edition: EditionConfig = {
  ...baseEdition,
  Workspace: MemfitEditionWorkspace,
  WhatsNewModal: MemfitWhatsNewModal,
}
```

其他五版沿用弹窗默认值。[MainOperator](../../app/renderer/src/main/src/pages/MainOperator.tsx) 用 `import { edition } from '@/edition'` 读取配置，有弹窗时才挂载。

```tsx
{edition.WhatsNewModal && <edition.WhatsNewModal />}
```

- **构建时选组件。** 主窗口 Vite 和两套 Vitest 共用[入口解析](../../app/renderer/src/main/editionAlias.mjs)。[edition.d.ts](../../app/renderer/src/main/src/edition.d.ts) 只提供类型。六版自测中，仅 Memfit 主窗口带入了更新弹窗和图片，全部 Link 使用独立入口。
- **运行时决定是否显示。** 挂载后仍要检查当前版本是否为 Memfit、配置是否启用、内容是否为空、客户端版本和本机确认记录。已经确认过的说明不会因为重新构建就自动弹出。详见[展示条件](records/review-startup.md#j06-版本更新说明)。

<a id="查找组件实现"></a>

**怎么跳到组件源码**

从 [MainOperator.tsx](../../app/renderer/src/main/src/pages/MainOperator.tsx) 的 `edition.WhatsNewModal` 按 `F12` 可能只看到公共类型。打开目标版本的入口，例如 [memfit/index.ts](../../app/renderer/src/main/src/editions/memfit/index.ts)，在冒号右侧的 `MemfitWhatsNewModal` 上按 `F12`。查菜单时沿 `Workspace` 进入 `MemfitEditionWorkspace`，再看它复用的 `PublicWorkspace`。编辑器的跳转目标不会自动跟随启动参数 `-v` 切换。

[A2 计划](tasks/A2-六版构建入口/计划.md) · [入口与构建检查命令](#构建性能与验证方案) · [自测证据与未验证范围](tasks/A2-六版构建入口/开发.md#验收)

### 3.3 项目启动流程 · A3

**🟡 暂缓，第二阶段再评估。** 第一阶段保留 `UILayout` 的现有判断，A4 不接手启动逻辑，A5 及后续任务也无需等待 A3。第二阶段按[拆分原则](#版本差异的处理原则)评估维护成本和隔离收益，再决定是否抽取版本配置。见 [ARCH-05](records/decisions.md#arch-05)。

| 版本 | 正式环境完成连接和必要登录后 | 返回项目管理 |
| --- | --- | --- |
| Yakit 社区版、企业版和两版 IRify | 从项目管理选择项目，再进入工作区。 | 保留 |
| Yakit 简易版 | 直接进入工作区。 | 不提供 |
| Memfit | 尝试进入默认项目。设置当前项目失败时，按现有逻辑显示项目管理并提示错误。 | 保留 |

第一阶段回归 [UILayout](../../app/renderer/src/main/src/components/layout/UILayout.tsx) 中的进入项目（`onReady`）和顶栏返回（`headerNavigation`），以及 [FuncDomain](../../app/renderer/src/main/src/components/layout/FuncDomain.tsx) 中的设置菜单切换项目（`changeProject`）。开发环境下除简易版外都会尝试自动选项目，验收时用正式构建核对上表。

### 3.4 按版本装配菜单与内容区 · A4

**A4-01 菜单和传参**　按 [ARCH-09](records/decisions.md#arch-09)，六版各自在 `index.ts` 选择 `Workspace`。[MainOperator](../../app/renderer/src/main/src/pages/MainOperator.tsx) 通过 [WorkspaceProps](../../app/renderer/src/main/src/editions/base.ts) 提供 `openPage`、`registerLabels`、`menuVisible` 和 `content`。工作区决定怎么用，菜单组件可以有各自的参数。

| 版本 | 入口选择的工作区 | 菜单与传参 |
| --- | --- | --- |
| Yakit 社区版、IRify 社区版 | [PublicWorkspace](../../app/renderer/src/main/src/editions/PublicWorkspace.tsx) | 把 `openPage` 传给 `PublicMenu` 的 `onMenuSelect`。 |
| Yakit 企业版、简易版、IRify 企业版 | [EnterpriseWorkspace](../../app/renderer/src/main/src/editions/EnterpriseWorkspace.tsx) | 把 `openPage` 传给 `HeardMenu` 的 `onRouteMenuSelect`。 |
| Memfit | [MemfitEditionWorkspace](../../app/renderer/src/main/src/editions/memfit/MemfitEditionWorkspace.tsx) | 复用 `PublicWorkspace` 的菜单与传参，只给内容区加 AI 分栏。 |

菜单点击调用的 [openPage](../../app/renderer/src/main/src/pages/MainOperator.tsx) 仍发送 `menuOpenPage` 事件。两套菜单都通过 `setRouteToLabel` 回传标签名。以后若 Memfit 改用专属菜单，可在自己的工作区直接创建菜单并传入专属参数，继续复用默认布局。参见[只接收一个打开回调的 `CustomMenu` 示例](../../app/renderer/src/main/src/pages/__test__/MainOperator.test.tsx)。

**A4-02 布局**　六版共用[默认上下布局](../../app/renderer/src/main/src/editions/DefaultWorkspaceLayout.tsx)，用 `hidden` 控制整栏显隐。各版也能自行排列菜单和 `content`。后者是 [MainOperatorContent](../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx)，包含完整的标签栏和页面，拆分留到 [B4](#38-标签与内容区--b4)。见 [A4 计划](tasks/A4-按版本装配菜单与内容区/计划.md)。

切换侧栏、窄屏浮层或隐藏菜单时，原有页面实例和会话应继续保留。`menu-visible` 控制整栏显隐，企业菜单[自行读写](../../app/renderer/src/main/src/pages/layout/HeardMenu/useMenuExpand.ts)二级菜单的 `menu-expand`，沿用各自的[存储规则](records/review-menu.md#k02-菜单显示与隐藏)。

<a id="版本功能清单"></a>

### 3.5 页面信息与版本功能清单 · A5、A6

**以 HTTP History 为例。** A5 保留原页面 ID `db-http-request`，集中维护默认名称、翻译键、图标和参数类型。A6 只在提供 History 独立页的版本中选择该功能，声明菜单位置和标签行为。同一功能可以有多个入口，也可以没有菜单入口。

```ts
// Memfit 的建议写法，字段在开发时验证
const historyEntry = {
  feature: httpHistory,
  menu: { group: '数据库', order: 1 },
  tab: { defaultOpen: false, fixed: false, active: false, multiple: false },
}
```

| 场景 | 预期行为 |
| --- | --- |
| Memfit | 在「数据库」展示。无历史缓存时默认选中 AI 会话，保留知识库。首次打开 History 后，重复打开回到已有标签。 |
| Yakit 社区版经典模式 | 同一个页面可以默认打开并固定。 |
| Yakit 企业版客户删除菜单项 | 隐藏个人入口。有权限时仍可从其他页面跳转，固定标签规则不变。 |
| 简易版和两版 IRify | 不提供独立 History 页。新路由阻止旧标签或跳转重新打开它，保留业务需要的内嵌流量表。 |

菜单位置决定在哪里展示，版本选择决定有没有独立页，用户权限决定当前能否打开。A6 先提供功能选择，D3-2 和 D3-3 迁出对应实现，D3-4 再按同一份选择注册。只读名称和图标时不加载业务页面。产品依据见 [SCOPE-04](records/decisions.md#scope-04) 和 [SCOPE-12](records/decisions.md#scope-12)。

### 3.6 统一页面打开方式 · A7、A8

| 请求来自哪里 | 哪一步处理 | 需要保留的行为 |
| --- | --- | --- |
| 菜单、搜索、「＋」、快捷区 | A7 复用 [openMenuRoute](../../app/renderer/src/main/src/pages/layout/publicMenu/openMenuRoute.ts) | 普通页面传 ID。特殊操作保留参数、回调和执行顺序。HAR 导入成功才打开 History 并刷新，取消或失败时不打开。 |
| 业务消息、主进程事件、分享、历史标签 | A8 先解析实际目标和参数 | 保留原事件格式、设置分区、插件 ID 和恢复数据。导入前先识别目标，避免产生错误数据或空标签。 |

保留现有的 [menuOpenPage](../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L927) 和带参 [openPage](../../app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx#L947) 事件。A7 统一工作区调用方式，A8 识别业务目标，第一次验收仍走旧分发，保留原有登录和权限检查。

D3-4 再接入本版注册表，先核对目标和权限，再导入数据、创建或恢复标签。按 [SCOPE-18](records/decisions.md#scope-18) 和 [SCOPE-19](records/decisions.md#scope-19)，六版均拒绝 MITM V1 分享，V2 仅 Yakit 社区版和企业版支持。遇到不支持的分享时提示并停止，不导入流量、不跳转。

<a id="菜单与标签"></a>

### 3.7 菜单与快捷区 · B1～B3

- **B1**　`PublicMenu` 和 `FirstTabRouteMenu` 读取同一份功能清单。保留搜索特有的筛选、动态插件、额外入口和去重规则。专家模式搜索仍可用经典清单。合并默认菜单与已保存的菜单时，按 [A4 交接](tasks/A4-按版本装配菜单与内容区/开发.md#旧菜单兼容交接)区分页面下线、页面改名、插件和一级分组。
- **B2**　普通按钮按配置显示名称、图标和顺序，点击交给 A7。保留内嵌工具和特殊操作，例如打开数据对比前的重置。
- **B3**　右上快捷区和专家左栏从清单读取位置，复用现有按钮。导入等专用控件继续保留各自的交互。

### 3.8 标签与内容区 · B4

A6 决定默认打开、选中、固定和多开规则。B4 从 [A4-02](#34-按版本装配菜单与内容区--a4) 保留的 `content` 中拆分标签栏和页面展示区域，共用打开、关闭、缓存和恢复逻辑。同步处理标签外观、「＋」入口、内容留白和滚动。保留旧缓存恢复优先级、标签标识和登出关闭规则。一级和二级标签都要试选中、关闭、拖动及右键操作。

<a id="客户菜单"></a>

### 3.9 其他版本接入与兼容 · C1～C4

| 版本 | 接入时特别注意 |
| --- | --- |
| C1 · IRify 社区版 | 沿用审计和报告分组、数据库差异、快捷项及首页。检查「＋」搜索，不混入企业版配置。 |
| C2 · Yakit 简易版 | 登录后按实际角色过滤菜单，保留空标签和手动入口。单独核对[首次进入项目未自动打开安全检测的问题](records/review-h.md#h01-复核记录)。 |
| C3 · Yakit 企业版 | 默认值供加载、编辑比较和重置共用。专家和扫描模式分别保存。保留排序、别名、插件、删除记录和 JSON 导入语义。 |
| C4 · IRify 企业版 | 保留初次加载与刷新旧导航的区别，继续隐藏编辑入口。检查刷新后的旧配置有没有丢项。 |

**客户菜单升级时保留原始数据。** 用版本范围和权限过滤展示结果。受限项隐藏，无法识别的旧项也先保留，避免把过滤结果直接写回数据库。用脱敏样例验证空配置、已排序、删过默认项和导入过 JSON 四种情况。C3 切换模式、C4 刷新导航时，按 [A4 旧菜单兼容交接](tasks/A4-按版本装配菜单与内容区/开发.md#旧菜单兼容交接)复核别名、顺序和保存行为。见[企业菜单读写](records/review-menu.md#k01-自定义菜单)和 [SCOPE-13](records/decisions.md#scope-13)。

<a id="路由切换"></a>

### 3.10 路由注册与迁移 · D3-1～D3-4

**先搬页面实现，最后切换打开方式。** 每次只保留一套实际生效的页面分发逻辑。

| 改造 | 正式应用怎样打开页面 |
| --- | --- |
| D3-1 建立注册和查询机制 | 先用测试检查重复 ID、缺失实现和错误版本。正式应用继续使用旧分发。 |
| D3-2 迁出普通页面 | 把 History 等页面的渲染逻辑移到功能模块，旧分支直接调用迁出的实现。 |
| D3-3 迁出带参和特殊页面 | 设置定位、插件、多开和版本首页沿用原参数、懒加载及异常处理，旧分发仍可用。 |
| D3-4 六版统一切换 | 由 A6 的选择生成本版注册表。同步切换实际打开入口、标签恢复和 `PageItem`，清理旧分发及其引用。 |

从菜单和「＋」分别打开 History，迁移前后应落到同一个页面。`NewHome` 保留原 ID，由各版提供适用的首页。Memfit 不增加独立首页。切换前补查同期新增、删除和调整的页面、路由及入口，任一版验证未通过就暂缓切换。

### 3.11 自动化检查 · D4

在现有 CI 中增加旧路由引用、重复注册和缺失实现检查。用错误样例确认能报出版本、页面和来源，再验证修正后通过。合法共用的组件仍允许被引用。

检查规则可提前准备，在 D3-4 切换后启用。沿用 A2 的 [CI 选测](../../scripts/ci-select-vitest-tests.js)，改动版本入口或 `EDITION_CONFIG_FILES` 中的选版配置时自动运行入口测试。单独改动 `DefaultWorkspaceLayout.tsx` 时，CI 同时运行工作区测试，检查菜单显隐和内容保留。单独改动 `AIAgentSideTabs.tsx` 时，CI 运行 Memfit 侧栏测试，检查标签顺序和切换行为。六版完整构建按需执行。

<a id="第二阶段技术设计"></a>

## 四、第二阶段 · 业务功能拆分与依赖治理

### 4.1 从功能的触发位置查到所有使用方

完成[阶段交接](#第二阶段)后，对照[六版清单](inventory/index.html#review)和[产品决定](records/decisions.md#产品范围决策)确认各版应有的行为，再根据交接时的扫描结果和遗留项，按功能核对最新源码。只查路由会漏掉启动时自动执行的逻辑。

| 从哪里开始 | 重点查什么 |
| --- | --- |
| 公共区域 | 顺着启动、登录、进入项目和切换工作区的流程，查自动请求、事件监听、全局弹窗和顶栏操作。哪些版本会触发？没有打开页面时会不会执行？ |
| 业务页面 | 从页面追到组件、弹窗、样式、图片和工具，再反查菜单、快捷区、二级标签和其他页面。移除独立页后哪些调用仍需保留？ |

### 4.2 公共区域示例 · IRify 旧项目迁移

[J05 项目数据迁移](records/review-startup.md#j05-项目数据迁移)的两种入口共用迁移窗口。负责人要分别核对自动提示和手动操作。

- **自动提示。** [工作台挂载时](../../app/renderer/src/main/src/pages/MainOperator.tsx)通过 `apiQuerySSAPrograms` 检查旧数据。验证两版 IRify 有旧数据时才提示，用户取消后不发起迁移。
- **手动操作。** 从[审计项目管理](records/review-startup.md#手动入口与拆版影响)检查迁移按钮。验证取消自动提示后仍可手动发起，检查其他调用方是否还需要迁移窗口。

按[最新确认范围](tasks/00-前期准备/DEV-01-六版页面盘点.md#scope-14-增量复核)，只有两版 IRify 保留自动提示和手动入口。其余四版要验证不会触发自动提示、无法从旧入口打开迁移窗口。各版保留旧数据。

### 4.3 业务页面示例 · Memfit 的插件导入

Memfit 不提供 MITM 独立页，但当前 [ExtraMenu](../../app/renderer/src/main/src/pages/layout/publicMenu/ExtraMenu.tsx) 从 `MITMPage` 动态加载 `ImportLocalPlugin`。这条引用需要单独检查。

| 步骤 | 具体做法 |
| --- | --- |
| 查入口 | 验证菜单、旧标签和分享都无法打开不支持的独立页，插件导入仍然可用。 |
| 查依赖 | 从构建结果反查 `MITMPage` 的导入方，区分导入工具、共享组件和专属页面代码。 |
| 拆出共用能力 | 若导入工具把 MITM 独立页等大模块带进 Memfit，就拆出工具供快捷区和原页面共用。只带入少量共用逻辑时可保留现状。 |
| 复测 | 覆盖原有导入方式的成功、取消和失败。核对 Memfit 产物，也复测仍使用该工具的其他版本。 |

这里只确认了源码中的引用关系。实际带入多少代码，要查看构建产物后才能下结论。

<a id="处理结论"></a>

### 4.4 怎么决定是否拆分

沿用[版本差异的处理原则](#版本差异的处理原则)。仅一处使用的逻辑就近维护。多处共用的实现由一人修改，保留现有参数和调用方式，各使用方分别验证。

| 验收结论 | 在开发记录中说明什么 |
| --- | --- |
| 已拆分 | 哪些版本引入专属实现，如何验证需要它的版本能用、其他版本没有误带。 |
| 保留共用 | 哪些调用方仍在使用，保留一份实现的原因，以及各使用方的回归结果。 |
| 无需处理 | 哪些证据表明现状已满足要求，例如仅有轻量文案差异，未额外引入大模块。 |

分工和验收按[协作规则](README.md#第二阶段交接与验收)执行。第二阶段的 PR 数量等实际依赖查清后再定。

<a id="构建性能与验证方案"></a>

## 五、构建、性能与验证方案

### 5.1 怎样检查版本入口和构建结果

在仓库根目录按需检查单版或六版。日常开发和发版仍用原有 CLI 命令。改动公共版本入口或构建配置时，可用六版检查核对影响。只查某一版时带上 `-v`。

```sh
yarn check:editions -v memfit
yarn check:editions
```

第一条只查 Memfit，第二条依次查六版。[调度脚本](../../scripts/check-editions.mjs)为每版单独运行[入口检查和构建](../../app/renderer/src/main/scripts/check-edition.mjs)，读取开发和两套 Vitest 配置，实际构建主窗口和 Link，检查关键产物。**命令不会运行 Vitest 用例、启动客户端、构建主进程或生成安装包。**

**在终端看结果。** 每版通过后会显示“入口正确，主窗口和 Link 构建通过”。失败时看具体报错和末尾的失败版本列表。构建产物保留在 `app/renderer/src/main/build/edition-check/<版本名>/` 下的 `main/` 和 `link/`，不再生成 `report.json`。

- Vite 开发配置、根目录和主渲染端的 Vitest 配置应指向同一个 `src/editions/<版本名>/index.ts`。主窗口只能引入该版本入口。
- Link 必须保留自己的 `src/engineLinkStartup/main.tsx` 入口。终端显示“版本入口 无”表示它没有引入主窗口的版本入口。
- 脚本内部给 Memfit UI 清单生成器传 `--check`，清单过期时报告失败并保留原文件。日常构建命令不变。

**入口正确仍可能误带业务代码。** 例如公共组件直接导入某版的弹窗，入口检查仍可能通过。弹窗、菜单、路由等功能由对应 PR 复核调用方，按需对比相关版本的实际产物，结果写入开发卡。通用脚本不逐项检查业务组件、样式或图片。[A2 弹窗隔离结果](tasks/A2-六版构建入口/开发.md#验收)是该 PR 开发时单独验证的记录。

<a id="试点与验证"></a>

### 5.2 两次验收分别看什么

| 验收 | 用同一组实际操作比较改造前后 |
| --- | --- |
| 第一次 · 工作区 | Yakit 社区版切换经典、专家和扫描模式。Memfit 收起侧栏、切换窄屏，核对会话和右侧页面。其余四版按[兼容要求](#客户菜单)逐版核对。六版使用旧路由，验证项目切换、菜单搜索、带参跳转和标签恢复，再检查构建、安装和启动。 |
| 第二次 · 新路由 | 用新路由重跑同一批用例，补查不支持的分享、无菜单页面、多开和权限。确认无效目标不会留下空白页，旧分发已清除，错误注册能被 CI 拦住，并预演回退。 |

<a id="产物隔离"></a>

### 5.3 连续构建两个版本怎样避免混包

**现状。** A2 只隔离了 `yarn check:editions` 的输出。日常构建仍共用 [app/renderer/pages/main](../../app/renderer/src/main/vite.config.mts#L12) 和 [app/renderer/pages/link](../../app/renderer/src/main/vite.link.config.mts#L13)，后一次构建会[清空对应目录](../../app/renderer/src/main/vite.shared.mts#L193)。串行构建也会覆盖上一版。当前应先完成同一版的构建和打包，再切到下一版。

以 Windows 上打 Yakit 社区版为例，第一条成功后再运行第二条。

```sh
yarn cli build -v yakit
yarn cli pack -s win -v yakit
```

[`build`](../../cli/cli.mjs#L473) 默认构建主窗口、Link 和 Electron 主进程。Vite 在这一步按 `-v` 选择主窗口版本入口。[`pack`](../../cli/cli.mjs#L499) 使用已有的渲染端产物生成安装包，单改 `pack` 的版本参数无法切换已经构建好的界面。`check:editions` 的产物保存在独立目录，不能代替打包前的 `build`。见 [A2 两版安装包核对](tasks/A2-六版构建入口/开发.md#安装包核对)。

**后续验收。** 等日常产物按版本隔离后，先构建 Yakit，再构建 Memfit，再用保留的 Yakit 产物打包。核对主窗口、Link、主进程和安装包的实际内容。补测单端重建和中途失败，确认没有混入其他版本或旧文件。

<a id="两个目标分开衡量"></a>

### 5.4 安装包和启动速度分开测

使用同一版本、机器、系统、架构、构建参数和正式构建方式，对齐账号、项目、登录和引擎条件。每版与自身改造前比较。

| 问题 | 记录方法 |
| --- | --- |
| 安装包小了吗 | 比较正式安装包、解包后的文件和渲染端模块清单。拆成更多文件或改成懒加载都不能单独证明包变小。 |
| 首屏更早出现了吗 | 从窗口开始加载到首个业务画面可见。Yakit 社区版看项目管理，Memfit 看 AI 工作区。单列引擎和登录等待。 |
| 用户更早能操作了吗 | 从同一起点到首次目标操作可响应，例如可以选择项目或在会话中输入。记录实际加载的脚本和样式。 |
| 是否把等待推迟了 | 再测首次打开业务页面、编辑器或其他窗口的耗时，检查白屏、闪烁和操作退化。 |

建议在独立测试环境区分冷热启动。冷启动用预先约定的缓存状态，热启动在同样的访问流程后保留缓存，完整退出再重开。记录缓存范围和重复测量结果，保持项目、登录和弹窗确认状态一致。取得基线后再定目标，A2 的渲染端构建结果不能推算安装包或启动收益。

<a id="发版与回退"></a>

### 5.5 怎样保持正常发版和回退

- **日常合入**　每个 PR 都要能独立交付，沿用原有构建、发版命令和客户数据格式。
- **切换前**　按[增量复核规则](README.md#基线与增量复核)核对同期业务改动、在途 PR 和[路由迁移期间的变化](#路由切换)，记录切换前可用的版本，验证六版后再合入 D3-4。
- **需要回退时**　如果 D4 已启用，先处理依赖新路由的检查，再整体回退 D3-4，保留 D3-1～D3-3 的成果。用旧路由复测普通页、带参页、菜单、权限和缓存，检查客户数据仍可读取。

<a id="待验证的技术问题"></a>

## 六、待验证的技术问题

**🟡 待验证**　按下表找需要验证的场景。实际结果写入对应开发记录，只有设计发生变化时才更新本文。

| 还不确定什么 | 用什么结果判断 | 在哪里验证 |
| --- | --- | --- |
| 共用工作区能否满足分栏布局 | 切换 Memfit 侧栏不丢页面状态，其他五版不带入专属实现 | A4、B4 |
| 一份功能清单能否覆盖不同入口 | 各入口遵守同一版本和权限规则，保留各自参数，无菜单页面也能正确注册 | A6～A8、D3-4 |
| 升级后客户配置是否完整 | 用脱敏旧数据验证编辑、刷新和回退，受限项隐藏且原始数据仍在 | C3、C4 |
| 路由能否分批迁移并安全切换 | 中间版本可以发版，六版切换与回退演练通过 | D3-1～D3-4、D4 |
| 正式构建如何隔离输出目录 | 跨版本连续构建、单端失败和打包验证都不混用产物 | 构建与发版验证，接入时机待定 |
| 清理依赖后能带来多少收益 | 有同版前后产物、首屏及首次使用数据，原有功能通过回归 | 第二阶段 |

技术方向沿用 [ARCH-01、ARCH-02](records/decisions.md#技术架构决策)。回看原始依据可查 [v3 架构讨论稿](archive/draft-v3.md)和[十道评审题](archive/review-v3.md#评审题索引)。
