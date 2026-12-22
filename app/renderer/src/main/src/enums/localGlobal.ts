export enum LocalGVS {
  /** @name 缓存-本地连接的端口号-ce版 */
  YaklangEnginePort = 'yaklang-engine-port',
  /** @name 缓存-本地连接的端口号-ee版 */
  EEYaklangEnginePort = 'ee-yaklang-engine-port',
  /** @name 缓存-本地连接的端口号-se版 */
  SEYaklangEnginePort = 'se-yaklang-engine-port',
  /** @name 缓存-本地连接的端口号-irify版 */
  IRIFYYaklangEnginePort = 'irify-yaklang-engine-port',
  /** @name 缓存-本地连接的端口号-irifyee版 */
  IRIFYEEYaklangEnginePort = 'irifyee-yaklang-engine-port',

  /** @name 缓存-远程连接的信息 */
  YaklangRemoteEngineCredential = 'yaklang-remote-engine-credential',

  /** @name 是否自启最新版本检测 */
  NoAutobootLatestVersionCheck = 'no-autoboot-latest-version-check',

  /** @name 退出登陆是否删除账号的私密插件 */
  IsDeletePrivatePluginsOnLogout = 'is-delete-private-plugins-on-logout',

  /** @name 软件是否白屏崩溃过,在渲染端只会设置为false,在主进程触发崩溃时设置为true */
  RenderCrashScreen = 'render-crash-screen',

  /** @name Memfit 更新说明已点「知道了」的版本号 */
  WhatsNewAckVersion = 'whats-new-ack-version',

  /** @name 菜单显隐入口迁移引导是否已看过 */
  MenuVisibilityGuideSeen = 'menu-visibility-guide-seen',

  /** @name 工作空间「+」快捷操作引导是否已看过 */
  AIWorkspaceAddGuideSeen = 'ai-workspace-add-guide-seen',

  /** @name AI Agent 执行模式引导是否已看过 */
  AIRunModeGuideSeen = 'ai-run-mode-guide-seen',

  /** @name AI Agent 固定欢迎页的 Goal 模式持续时间设置引导是否已看过 */
  AIWelcomeDurationGuideSeen = 'ai-welcome-duration-guide-seen',

  /** @name 浏览器实例面板中「本机 YTray」入口引导是否已看过 */
  AILocalYTrayGuideSeen = 'ai-local-ytray-guide-seen',
}
