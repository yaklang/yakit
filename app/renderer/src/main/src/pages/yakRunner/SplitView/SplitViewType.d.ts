import { type ReactNode } from 'react'

export interface SplitViewProp {
  /** 不会动态改变，只支持初始设置值 */
  isVertical?: boolean
  elements: { element: number | ReactNode }[]
  /** 横向时有效 */
  minWidth?: number
  /** 纵向时有效 */
  minHeight?: number
  /** 是否隐藏最后一块 */
  isLastHidden?: boolean
  /** 上下两栏启用 lastPaneToggle 时，指定上栏折叠高度。取消后恢复拖动位置。 */
  firstPaneCollapsedHeight?: number
  /** 仅适用于上下两栏。由调用方通过 isLastHidden 控制下栏，展开时保留拖动后的尺寸。 */
  lastPaneToggle?: {
    collapseLabel: string
    expandLabel: string
    onChange: (hidden: boolean) => void
  }
  /** 每个分屏的默认尺寸配置（横向时为宽度，纵向时为高度）
   * undefined 表示该分屏自适应剩余空间 */
  defaultSizes?: (number | undefined)[]
  /** 根节点类名 */
  className?: string
  /** 分割线类名 */
  sashClassName?: string
}

export interface SplitViewPositionProp {
  width: number
  height: number
  left: number
  top: number
}

export interface OffsetCoordinate {
  x: number
  y: number
}

export type SashMouseFunc = (index: number, e: React.MouseEvent<HTMLDivElement, MouseEvent>) => any
