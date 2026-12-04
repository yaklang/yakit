import { createContext } from 'react'
import type { WebFuzzerType } from './WebFuzzerPageType'

/** 左侧竖向页签里真正对应一块侧栏的类型。序列/并发是另一层页面，不驱动这块侧栏。 */
export const fuzzerSidePanelTypes = ['config', 'rule', 'hot-patch', 'api-doc', 'ai'] as const

export type FuzzerSidePanelType = (typeof fuzzerSidePanelTypes)[number]

export interface WebFuzzerSidePanelState {
  type: WebFuzzerType
  /** 与页签高亮一致：true 表示这块侧栏应该展开 */
  open: boolean
}

export const WebFuzzerSidePanelContext = createContext<WebFuzzerSidePanelState | null>(null)

export const isFuzzerSidePanelType = (type: WebFuzzerType): type is FuzzerSidePanelType => {
  return (fuzzerSidePanelTypes as readonly string[]).includes(type)
}

type SideShow = Record<FuzzerSidePanelType, boolean>

/**
 * 页签高亮和侧栏显隐各记一份。前往配置时侧栏会沿用上次的关闭状态，页签却已经高亮。
 * 以页签为准：高亮就展开，不高亮就收起。
 */
export const syncFuzzerSidePanel = (
  show: SideShow,
  showType: WebFuzzerType,
  side: WebFuzzerSidePanelState | null,
): { show: SideShow; showType: FuzzerSidePanelType } | null => {
  if (!side || !isFuzzerSidePanelType(side.type)) return null
  if (showType === side.type && !!show[side.type] === side.open) return null
  return {
    showType: side.type,
    show: { ...show, [side.type]: side.open },
  }
}
