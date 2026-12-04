export enum RemoteAIAgentGV {
  /** @name AI Agent 已打开标签页缓存 */
  AIAgentTabs = 'ai-agent-open-tabs-v1',
  /** @name ai-agent-chat 全局配置 */
  AIAgentChatSetting = 'ai-agent-chat-setting',

  /** @name 替换 forge 模板时是否隐藏提示框, 直接进行替换 */
  AIAgentReplaceForgeNoPrompt = 'ai-agent-replace-forge-no-prompt',

  /** @name 替换tool时是否隐藏提示框, 直接进行替换 */
  AIAgentReplaceToolNoPrompt = 'ai-agent-replace-tool-no-prompt',
  /** @name ai侧边栏展开收起模式 */
  AIAgentSideShowMode = 'ai-agent-side-show-mode',
  /** @name ai侧边栏展开收起状态 */
  AIAgentSideShowStatus = 'ai-agent-side-show-status',
  /** @name 关闭首页动画（独立前端偏好） */
  WelcomeAnimationDisabled = 'ai-agent-welcome-animation-disabled',
  /** @name 记忆库快捷删除 */
  AIMemoryRemove = 'ai-memory-remove',
  /** @name AIModel检测结果中的编辑器的美化 */
  AIModelCheckResultEditorBeautify = 'ai-model-check-result-editor-beautify',
  /** @name 嵌入侧栏（HistoryAIReActChat）统一缓存的回答模式，与 AI Agent 全局配置隔离 */
  HistoryAIReviewPolicy = 'history-ai-review-policy',

  /** @name Yak MCP 启动配置（地址、三个能力层开关、自启动开关） */
  YakMCPStartConfig = 'yak-mcp-start-config',
  /** @name 当前选中的 AI 工作空间 Id */
  AIAgentSelectedWorkSpace = 'ai-agent-selected-workspace',
}
