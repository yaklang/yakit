import type { FileSearchEditorHighlight } from '@/components/FileTreeContentSearch'
import type { AIReActChatRefProps } from '@/pages/ai-re-act/aiReActChat/AIReActChatType'
import type { AIChatTextareaProps } from '../template/type'
import { type AITabsEnum } from '../defaultConstant'

export interface AIChatContentRefProps extends AIReActChatRefProps {}
export interface AIChatContentProps {
  ref?: React.ForwardedRef<AIChatContentRefProps>
  /** 发起新会话后的回调，用于切换到自由对话模式。 */
  onChat: () => void
  /** 输入框删除流量引用时触发，用于取消对应的表格勾选。 */
  selectedHttpFlowIds?: string[]
  selectedRiskIds?: string[]
  onHttpFlowRemove?: (id: string, isSummary: boolean) => void
  onClearSelectedResources?: AIChatTextareaProps['onClearSelectedResources']
  /** 提交消息并清空输入内容后触发，用于清理表格勾选和资料引用。 */
  onAfterSubmit?: () => void
  showFreeChat?: boolean
  setShowFreeChat?: (visible: boolean) => void
  /** 提供聊天布局容器供外部定位右侧面板；传入后不再渲染内置右侧面板。 */
  rightPanelLayoutRef?: React.RefCallback<HTMLDivElement>
}

/** 文件预览高亮区间；与 FileSearchEditorHighlight 同一结构 */
export type AIAgentFilePreviewHighlight = FileSearchEditorHighlight

export interface AIAgentTabPayload {
  key: AITabsEnum
  value?: string
  showSelectedHttpFlows?: boolean
  showSelectedRisks?: boolean
  /** 漏洞预览点进某条时，打开全部列表并选中该条 */
  focusRiskId?: string
  /** File_Preview：打开时定位并高亮的命中区间 */
  highlights?: AIAgentFilePreviewHighlight[]
}
