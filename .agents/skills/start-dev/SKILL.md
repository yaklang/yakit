---
name: start-dev
description: Yakit 本地开发环境启动与排查：依赖安装、check-deps、六版本选择、两个 Vite 服务就绪确认、Electron 启动、生产构建与打包。当用户要求启动项目、跑起来、装依赖、切版本、遇到白屏/编译报错/端口占用/依赖不一致，或问"怎么启动 Yakit"时使用。
---

# start-dev

启动开发环境是**按需流程**，不进常驻上下文。项目事实与命令速查见仓库根 `AGENTS.md`。

## 交互约定

需要用户决策时，使用当前环境可用的交互工具弹出选项框让用户一键选择，不要在回复里罗列选项让用户再答一遍；没有合适工具则在对话中询问。未收到实际答复不算同意。

## 1. 前置要求

- Node.js >= 22.22.0（主渲染端 `engines` 要求，也满足 Electron 44；仓库无 `.nvmrc`）。
- Yarn（根目录提供 `yarn.lock`）。
- macOS Apple Silicon 原生依赖编译失败时：`brew install pkg-config pixman cairo pango`。
- 国内镜像安装 Electron 前先在当前终端执行对应脚本：
  - macOS: `source scripts/set-electron-mirror-macos.sh`
  - Linux: `source scripts/set-electron-mirror-linux.sh`
  - Windows PowerShell: `. .\scripts\set-electron-mirror.ps1`
  - Windows CMD: `scripts\set-electron-mirror.cmd`

## 2. 依赖安装

两个子项目需安装依赖，一条命令按顺序装完（根目录 → 主渲染端；Link 源码与主渲染端共用同一套依赖）：

```bash
yarn cli install
# 等价于 yarn cli install electron && yarn cli install main
# 只装其一：yarn cli install electron | main
```

命令细节见 [`cli/README.md`](../../cli/README.md)。`pnpm cli` / `npm run cli --` / `node ./cli/cli.mjs` 语义相同。

## 3. 启动前依赖检查（重要）

先跑 `yarn check-deps` 确认本地依赖与仓库一致，尤其 `git pull` 之后别人可能新增/升级了依赖：

- 提示「未安装依赖」→ 按提示执行 `yarn cli install`。
- 提示「依赖可能有更新」→ 弹选项框确认：重装全部 / 仅重装有改动的子项目（`yarn cli install electron` | `main`）/ 跳过直接启动。
- 提示「依赖一致」→ 进入启动步骤；但见下方盲区。

> ⚠️ `check-deps` 通过 `git diff HEAD -- yarn.lock` 判断，**只能检测工作区未提交的 yarn.lock 改动**。若用户刚 `git pull` 拉到别人已提交的新 lock 但没重新 install，新 lock 已进 HEAD，`git diff HEAD` 为空，脚本会误报「依赖一致」而 `node_modules` 已滞后。此时即便报一致，也应弹选项框询问是否重跑 `yarn cli install`。

## 4. 选择版本

用户未指定版本时，弹选项框让用户选择，**不要默认替用户决定**。共有 6 个版本，而交互工具单次通常最多 4 个选项，采用**分层弹框**：

1. 第一层：只放 4 个主版本 `Yakit`（默认）、`enterprise`（企业版）、`irify`（IRify 社区版）、`memfit`（AI 精简版）；question 文本中完整列出全部 6 个版本名，提示后续会追问 `simple-enterprise` 与 `irify-enterprise`。
2. 第二层按需追问：选 `enterprise` → 在 `enterprise`(EE) 与 `simple-enterprise`(SE) 之间二选一；选 `irify` → 在 `irify` 与 `irify-enterprise` 之间二选一；选 `Yakit` 或 `memfit` 直接确定。

映射（**不要**再跑已删除的 `start-renders*` / `pack-*`）：

| 用户选择 | CLI `-v` | 产品名 | 本地引擎端口 |
| --- | --- | --- | --- |
| Yakit | `yakit` | Yakit（社区版 CE） | `9011` |
| enterprise | `yakitEE` | EnpriTrace（EE） | `9012` |
| simple-enterprise | `yakitSE` | EnpriTraceAgent（SE） | `9013` |
| irify | `irify` | IRify（社区版） | `9014` |
| irify-enterprise | `irifyEE` | IRifyEnpriTrace | `9015` |
| memfit | `memfit` | Memfit AI | `9016` |

版本差异概要：Yakit 为完整社区版基线；EE 用企业 token / 远端配置 / 独立企业库 `company-default-yakit.db`；SE 隶属企业系（`isEnterpriseOrSimpleEdition()` 为 true）；irify 紫色主题，含 `irifyHome`、`irifyAiCodeAudit`；memfit 菜单与界面元素精简（大量 `!isMemfit()` 守卫）。

## 5. 启动两个渲染服务

```bash
yarn cli start -v yakit          # main :3000 + link :5173（默认两端）
yarn cli start -v yakit --main   # 只起 main :3000
yarn cli start -v yakit --link  # 只起 link :5173；Electron 也只等它，主窗口保持隐藏
yarn cli dev -v yakit --link   # 一条命令：start + 页面检查 + 构建 + electron
```

### 确认「真正就绪」后再启动 Electron

端口 LISTEN ≠ 首次编译完成；提前加载会白屏。两步都要做：

1. **端口检查**：macOS/Linux `lsof -i :3000 -sTCP:LISTEN`、`lsof -i :5173 -sTCP:LISTEN`；Windows `netstat -ano | findstr ":3000"`、`netstat -ano | findstr ":5173"`（PID 排查用 `tasklist /FI "PID eq <pid>"`）。
2. **内容轮询**：直到两个入口均返回 HTTP 200 且响应体含 `<script` 或 `<div id="root"`。

   macOS/Linux：
   ```bash
   until curl -s http://127.0.0.1:3000 | grep -qE '<script|<div id="root"'; do sleep 2; done
   until curl -s http://127.0.0.1:5173/engine-link.html | grep -qE '<script|<div id="root"'; do sleep 2; done
   ```
   Windows PowerShell：
   ```powershell
   foreach ($u in @('http://127.0.0.1:3000','http://127.0.0.1:5173/engine-link.html')) {
     while (-not ((Invoke-WebRequest -UseBasicParsing $u).Content -match '<script|<div id="root"')) { Start-Sleep 2 }
   }
   ```

   Windows 也可直接用 `yarn cli dev -v <edition>`：CLI 已内置 HTTP 200 与 HTML 内容检查，无需手写轮询。

确认后：

```bash
yarn cli electron
```

用 `electron --link` 只改 Link 时，只需 link :5173 就绪。

## 6. 构建与打包

默认 `build` 构建主窗口产物、link 产物和主进程，再执行 electron-builder（打包前会重新检查并构建主进程）：

```bash
yarn cli build -v yakit
yarn cli pack -s mac -v yakit   # -s: win|mac|linux|mwl
```

完整参数（`--devtools` / `--no-license` / `--legacy` / `--sign` 等）见 `cli/README.md`，终端先看 `yarn cli -h` / `yarn cli <cmd> -h`。

主进程补充：`yarn cli build --electron` 只构建发布主进程，无需 `-v`；`--main` / `--link` 只构建对应渲染端。验证优先 `yarn ci:electron` 及相关 Vitest；E2E 默认运行压缩主进程，安装包不含第一方主进程源码和 map。

## 7. 常见问题排查

> 带着启动 / 编译报错来时，**第一步先跑 `yarn check-deps`** 排查依赖，再按第 3 节盲区判断是否需重装，最后看具体报错。

- **窗口白屏 / `ERR_CONNECTION_REFUSED`**：对应渲染端未就绪，按第 5 节轮询确认两端有效 HTML 后再启动 Electron。
- **启动 / 编译报错（模块找不到、API 报错、语法报错）**：优先 `yarn check-deps`。
- **M1 原生依赖编译失败**：`brew install pkg-config pixman cairo pango`。
- **Electron 下载慢 / 失败**：按第 1 节执行对应镜像脚本后重试。
- **端口被占用**：确认无残留 vite / electron 进程，用第 5 节端口命令排查。
