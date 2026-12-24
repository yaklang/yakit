import type React from 'react'

/** 右侧可打开的内容面板标识 */
export type AIRightPanelPaneKey =
  | 'background-tasks'
  | 'task-list'
  | 'timeline'
  | 'load-skills'
  | 'ai-files'
  | 'tool-calls'
  | 'knowledge-bases'
  | 'mention-files'
  | 'browsers'

/** 已加载资源卡片入口 */
export type AILoadedResourceKey = 'tools' | 'skills' | 'knowledge' | 'files' | 'browsers'

/** 右侧面板菜单项标识 */
export type AIRightPanelMenuKey =
  | 'task-board'
  | 'code-review'
  | 'workspace'
  | 'load-skills'
  | 'browser'
  | 'background-tasks'
  | 'task-list'
  | 'timeline'
  | 'traffic'
  | 'risk'
  | 'ai-files'
  | 'ai-settings'
  | 'export-log'
  | 'view-log'

/** 漏洞各等级计数，展示顺序为 严重/高危/中危/低危/信息，等级色走主题 Status 语义色 */
export interface AIRightPanelRiskCounts {
  serious?: number
  high?: number
  medium?: number
  low?: number
  info?: number
}

export interface AIRightPanelProps {
  /** 仅已建立的 Coding 会话可评审。 */
  onOpenReview?: () => void
  /** 首页模式：不渲染会话右侧菜单 */
  welcome?: boolean
  /** AI 聊天外层容器 ref：用于计算扣除正常态面板槽位后的列表可用宽度 */
  layoutRef?: React.RefObject<HTMLElement | null>
  /** 是否使用小屏图标栏 */
  small?: boolean
}

/** AIReActChat 列表与输入框内容轨道的最大宽度（px） */
export const AI_RIGHT_PANEL_INPUT_MAX_WIDTH = 864

/** 正常态面板槽位：301px 面板 + 12px 右侧留白 + 12px 内容间距 */
export const AI_RIGHT_PANEL_NORMAL_SLOT_WIDTH = 325
