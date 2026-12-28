# 主进程工程化

主进程保留现有业务 JS，允许逐步加入 TS。开发和发布使用同一套 esbuild bundle 入口、CommonJS 格式及资源布局；发布额外开启 minify。渲染端继续使用 Vite。

## 使用方式

| 命令 | 行为 |
| --- | --- |
| `yarn typecheck:electron` | 主进程和 preload 类型检查；新 TS 严格检查，历史 JS 暂不开启 checkJs |
| `yarn build:electron:dev` | 跳过 tsc，生成未压缩 bundle 和调试 map |
| `yarn build:electron` | 先执行 tsc 类型检查，再生成压缩 bundle 和独立 map |
| `yarn cli electron` | 等待渲染页有效，单次开发构建（跳过 tsc），然后启动 |
| `yarn cli dev -v yakit` | 启动渲染服务，再执行上述主进程流程 |
| `yarn cli build -v yakit` | 构建渲染产物，再构建发布主进程 |
| `yarn cli build --electron` | 只构建发布主进程，无需发行版参数 |
| `yarn cli pack -s mac -v yakit` | beforePack 校验渲染资源、重新生成发布主进程，再打包 |

保存主进程或 preload 不触发构建、重启或窗口重载。用户主动关闭 Electron 后重跑启动命令。构建失败会阻止后续启动；构建脚本不会主动终止正在运行的应用。渲染端 HMR 保留。

## 模块和资源约定

- 主进程入口为 `dist/electron/main/index.js`；三个 preload 位于 `dist/electron/preload`；专属运行资源位于 `dist/electron/resources`。
- 新增扫描目录中的 IPC 模块，需要更新 `app/main/ipcModules.js` 的延迟加载清单。构建会检查遗漏和同名 JS／TS 冲突。
- 第一方业务模块进入主 bundle；Electron、Node 内置模块和已声明的生产 npm 依赖保持运行时加载。
- preload 分别打包，本地共用代码内联，并检查沙箱外部引用。
- 使用 `runtimePaths.js` 定位页面、preload、Proto 和资源，避免按原源码文件位置解释 `__dirname`。
- 第三方预构建文件、原生模块和可执行文件按资源清单复制；`.node` 与进程枚举可执行文件配置 ASAR 解包。
- 子窗口加载页复用主渲染端 `yakit-aux.html?mode=child-loading` 和 `theme.css`。主题 CSS 由渲染端开发／构建流程生成，主进程不再独立生成或缓存。
- E2E 初始化保持早于用户目录、缓存和业务模块加载；源码和 ASAR 启动均使用正确的资源根目录。

发布压缩包括局部标识符、语法和空白，不混淆协议属性，不删除日志。安装包排除第一方主进程源码、测试、source map 和构建分析文件。source map 连同版本、Electron 版本及产物 SHA-256 单独归档到 `reports/electron-build`，发布 CI 保存为独立诊断 artifact。

## 业务 HTTPS 证书校验

- `app/main/httpServer.js` 的业务请求和私有域网络检测共用 TLS Agent 配置，默认验证服务端证书和 HTTPS 代理证书；不会因遇到证书错误而自动降级。
- 私有域或企业代理使用私有 CA 时，请在启动 Yakit 前将 `YAKIT_TLS_CA_FILE` 指向可信的 PEM CA 证书文件（可包含多个证书）。该文件中的证书会追加到原有信任根证书，并保留证书有效性和主机名校验。配置错误时使用默认信任根并输出警告；无需安装到系统证书库。修改后需彻底退出并重启 Yakit。
- `YAKIT_INSECURE_TLS` 是 PR 保留的旧环境兼容开关，仅影响目标服务的证书校验，不影响 HTTPS 代理自身的校验。生产环境不应使用该开关。
- 此策略仅覆盖业务 HTTP 客户端与私有域连接检测，不改变引擎的网络安全测试功能，也不包含独立的下载客户端。

## 验证

- `yarn ci:electron`：类型检查及开发／发布构建测试。
- `yarn test:vitest app/main/__test__ --run`：既有主进程回归。
- `yarn test:e2e:build` 后执行 `yarn test:e2e:electron:smoke`：默认测试压缩主进程。
- 调试 E2E 可传 `--electron-build-mode development`，与 `--dev-renderers` 独立。
