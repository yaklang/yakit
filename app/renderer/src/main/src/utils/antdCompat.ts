import { Children, createElement, isValidElement, type FC, type ReactElement, type ReactNode } from 'react'
import type { CollapseProps, TabsProps } from 'antd'

/** antd 5 不再从 checkbox/Group 导出该类型，保持 v4 语义供业务复用 */
export type CheckboxValueType = string | number | boolean

function pickOpen(open?: boolean, visible?: boolean) {
  return open ?? visible
}

/**
 * antd 5 已废弃 Tabs.TabPane。本组件是轻量替身，仅承载 tab/children/key 等 props，
 * 供 childrenToTabItems 提取后转成 antd 5 items，消除 deprecated 运行时警告。
 * 组件本身只渲染 children，不依赖 antd 内部实现。
 */
export type CompatTabPaneProps = {
  tab?: ReactNode
  children?: ReactNode
  disabled?: boolean
  destroyOnHidden?: boolean
  forceRender?: boolean
  [key: string]: unknown
}

export const CompatTabPane: FC<CompatTabPaneProps> = (props) =>
  createElement('div', { style: { display: 'contents' } }, props.children)

/** 从 Dropdown props 里剥掉 antd 5 已废弃字段，避免 spread 时触发 warning */
export function normalizeDropdownProps<T extends Record<string, unknown>>(props: T = {} as T) {
  const {
    visible,
    open,
    onVisibleChange,
    onOpenChange,
    overlay: _overlay,
    overlayClassName,
    rootClassName,
    destroyPopupOnHide,
    destroyOnHidden,
    ...rest
  } = props as T & {
    visible?: boolean
    open?: boolean
    onVisibleChange?: (open: boolean) => void
    onOpenChange?: (open: boolean, info?: { source: 'trigger' | 'menu' }) => void
    overlay?: unknown
    overlayClassName?: string
    rootClassName?: string
    destroyPopupOnHide?: boolean
    destroyOnHidden?: boolean
  }

  return {
    ...rest,
    open: pickOpen(open, visible),
    onOpenChange: (nextOpen: boolean, info?: { source: 'trigger' | 'menu' }) => {
      onOpenChange?.(nextOpen, info)
      onVisibleChange?.(nextOpen)
    },
    destroyOnHidden: destroyOnHidden ?? destroyPopupOnHide,
    rootClassName: [rootClassName, overlayClassName].filter(Boolean).join(' ') || undefined,
  }
}

/** 把 Tabs.TabPane / PluginTabs.TabPane 子节点转成 antd 5 items */
export function childrenToTabItems(children: ReactNode): TabsProps['items'] {
  const items: NonNullable<TabsProps['items']> = []
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    const {
      tab,
      children: paneChildren,
      destroyInactiveTabPane,
      destroyOnHidden,
      ...rest
    } = child.props as {
      tab?: ReactNode
      children?: ReactNode
      destroyInactiveTabPane?: boolean
      destroyOnHidden?: boolean
      [key: string]: unknown
    }
    items.push({
      ...rest,
      key: child.key != null ? String(child.key) : (rest.tabKey as string),
      label: tab,
      children: paneChildren,
      destroyOnHidden: destroyOnHidden ?? destroyInactiveTabPane,
    })
  })
  return items
}

/**
 * 把 Collapse.Panel / YakitPanel 子节点转成 antd 5 items。
 * 如果任一子节点缺少 header（包装组件如 MatchersPanel，header 在其内部渲染而非作为 prop 传入），
 * 返回 undefined 表示无法转换，调用方应回退到 children 路径让 antd 内部处理。
 */
export function childrenToCollapseItems(children: ReactNode): CollapseProps['items'] | undefined {
  const nodes: ReactElement[] = []
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return
    nodes.push(child)
  })
  if (nodes.length === 0) return []

  const items: NonNullable<CollapseProps['items']> = []
  for (const child of nodes) {
    const {
      header,
      children: panelChildren,
      disabled,
      collapsible,
      ...rest
    } = child.props as {
      header?: ReactNode
      children?: ReactNode
      disabled?: boolean
      collapsible?: 'header' | 'icon' | 'disabled'
      [key: string]: unknown
    }
    if (header == null) return undefined
    items.push({
      ...rest,
      key: child.key != null ? String(child.key) : (rest.panelKey as string),
      label: header,
      children: panelChildren,
      collapsible: collapsible ?? (disabled ? 'disabled' : undefined),
    })
  }
  return items
}
