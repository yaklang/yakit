import { createRoot, type Root } from 'react-dom/client'
import React, { memo, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import classNames from 'classnames'
import { coordinate } from '@/pages/globalVariable'
import emiter from '@/utils/eventBus/eventBus'
import { YakitAntdProvider } from '@/theme/antdTheme'
import { YakitMenu, type YakitMenuProp } from './YakitMenu'
import styles from './showByRightContext.module.scss'

const roundDown = (value: number) => {
  return Math.floor(value)
}

/**
 * antd/rc-menu 垂直子菜单默认 placement 为 rightTop（向右展开）。
 * 右侧放得下时保持向右；右侧不够且左侧放得下时，把 right* 锚点改成向左优先。
 * 两侧都不够时再选剩余空间更大的一侧。adjustY 关闭，超长部分在菜单内滚动。
 */
const submenuOverflow = { adjustX: true, adjustY: false }
const preferLeftSubmenuPlacements: NonNullable<YakitMenuProp['builtinPlacements']> = {
  rightTop: { points: ['tr', 'tl'], overflow: submenuOverflow },
  rightBottom: { points: ['br', 'bl'], overflow: submenuOverflow },
}
const openRightSubmenuPlacements: NonNullable<YakitMenuProp['builtinPlacements']> = {
  rightTop: { points: ['tl', 'tr'], overflow: submenuOverflow },
  rightBottom: { points: ['bl', 'br'], overflow: submenuOverflow },
}

const genX = (client, coordinate, target) => {
  if (target + coordinate > client) {
    return coordinate - target - 6
  } else {
    return coordinate + 6
  }
}
const genY = (client, coordinate, target) => {
  const heightDiff = target + coordinate - client
  if (heightDiff <= -10) {
    return coordinate + 6
  }
  if (heightDiff > -10 && coordinate > target + 6) {
    return coordinate - target - 6
  }
  if (heightDiff > -10 && coordinate <= target + 6) {
    return coordinate - heightDiff - 6
  }
}

const ContextMenuId = 'yakit-right-context'

/** 连续右键复用同一 div 时组件不会重挂载，用每次调用递增的序号驱动挂载后的测量与方向计算重跑 */
let contextRenderSeq = 0

let rightContextRoot: Root | null = null

/**
 * @name 生成一个鼠标所在坐标位置的展示框(props默认为菜单组件，也可自行传递自定义组件)
 * @description x和y参数为可选参数，填写时将以x-y坐标位展示内容
 */
export const showByRightContext = (props: YakitMenuProp | ReactNode, x?: number, y?: number, isForce?: boolean) => {
  let divExisted = document.getElementById(ContextMenuId)

  if (isForce) {
    if (divExisted) {
      rightContextRoot?.unmount()
      rightContextRoot = null
      divExisted.remove()
    }
    divExisted = null
  }

  const div: HTMLDivElement = divExisted ? (divExisted as HTMLDivElement) : document.createElement('div')

  /** body展示的高度和宽度；表示body在浏览器内显示的区域高度和宽度 */
  const clientHeight = roundDown(document.body.getBoundingClientRect().height || 0)
  const clientWidth = roundDown(document.body.getBoundingClientRect().width || 0)
  /** 鼠标坐标 */
  let left = x || coordinate.clientX
  let top = y || coordinate.clientY
  /** 右键展示元素宽高 */
  const divWidth = roundDown(div.getBoundingClientRect().width || 0)
  const divHeight = roundDown(div.getBoundingClientRect().height || 0)

  if (divWidth > 0 && divHeight > 0) {
    // y坐标计算
    top = genY(clientHeight, top, divHeight)
    // x坐标计算
    left = genX(clientWidth, left, divWidth)
    div.style.left = `${left}px`
    div.style.top = `${top}px`
  } else {
    div.style.left = `-9999px`
    div.style.top = `-9999px`
  }

  div.style.position = 'absolute'
  div.style.zIndex = '9999'
  div.id = ContextMenuId
  div.className = 'popup'
  document.body.appendChild(div)
  // 与 Drawer/Modal 一致：菜单打开时关闭标题栏拖拽，避免挡住菜单点击
  emiter.emit('setYakitHeaderDraggable', false)

  /** 本轮句柄自己的 Root（render 的 setTimeout 内创建/复用后回填）：destroy 只卸自己的，避免 isForce 换新 Root 后旧句柄误杀当前菜单 */
  let root: Root | null = null

  const destory = () => {
    document.removeEventListener('click', onClickOutside, true)
    root?.unmount()
    // 只有自己仍是当前菜单时才清模块级单例并恢复标题栏拖拽；isForce 已换新菜单时保留其 Root 与拖拽状态
    if (rightContextRoot === root) {
      rightContextRoot = null
      emiter.emit('setYakitHeaderDraggable', true)
    }
    if (div.parentNode) {
      div.parentNode.removeChild(div)
    }
  }

  const onClickOutside = (e: MouseEvent) => {
    const el = e.target as HTMLElement
    if (
      div.contains(el) &&
      el.closest(
        'input, textarea, [contenteditable="true"], .yakit-input, .yakit-search-input, .yakit-input-number, .ant-input-affix-wrapper',
      )
    )
      return
    setTimeout(() => destory(), 0)
  }

  const offsetPosition = (width: number, height: number) => {
    // y坐标计算
    top = genY(clientHeight, top, height)
    // x坐标计算
    left = genX(clientWidth, left, width)
    div.style.left = `${left}px`
    div.style.top = `${top}px`
  }

  const renderSeq = ++contextRenderSeq

  const render = () => {
    setTimeout(() => {
      document.addEventListener('click', onClickOutside, true)
      // document.addEventListener("contextmenu", function onContextMenuOutsize() {
      //     destory()
      //     document.removeEventListener("contextmenu", onContextMenuOutsize)
      // })
      if (!rightContextRoot) {
        rightContextRoot = createRoot(div)
      }
      root = rightContextRoot
      // 独立 createRoot 必须包 YakitAntdProvider，否则 antd 5 Menu 会丢失全局 fontFamily、colorSplit 和主题样式
      rightContextRoot.render(
        <YakitAntdProvider>
          <RightContext data={props} callback={offsetPosition} renderSeq={renderSeq} />
        </YakitAntdProvider>,
      )
    })
  }
  render()

  return { destroy: destory }
}

interface RightContextProp {
  data: YakitMenuProp | ReactNode
  callback?: (width: number, height: number) => any
  renderSeq?: number
}
const RightContext: React.FC<RightContextProp> = memo((props) => {
  const { data, callback, renderSeq } = props

  const wrapperRef = useRef<HTMLDivElement>(null)
  /** 右侧放不下且左侧放得下时，子菜单优先向左展开 */
  const [preferSubmenuLeft, setPreferSubmenuLeft] = useState(false)

  useLayoutEffect(() => {
    const width = wrapperRef.current?.clientWidth || 0
    const height = wrapperRef.current?.clientHeight || 0
    if (width <= 0 || height <= 0) return

    callback?.(width, height)
  }, [wrapperRef])

  useLayoutEffect(() => {
    const root = document.getElementById(ContextMenuId)
    if (!root) return
    const rect = root.getBoundingClientRect()
    const spaceLeft = rect.left
    const spaceRight = window.innerWidth - rect.right
    // 各级宽度不一致，用根菜单宽度估算子菜单能否放下
    const needWidth = rect.width
    if (spaceRight >= needWidth) {
      setPreferSubmenuLeft(false)
    } else if (spaceLeft >= needWidth) {
      setPreferSubmenuLeft(true)
    } else {
      setPreferSubmenuLeft(spaceLeft > spaceRight)
    }
  }, [renderSeq])

  useEffect(() => {
    const SUBMENU_MIN_HEIGHT = 120
    const SUBMENU_VIEWPORT_GAP = 8
    const fitSubmenu = () => {
      document
        .querySelectorAll<HTMLElement>(`.${styles['show-by-right-context-submenu']} .ant-menu`)
        .forEach((menu) => {
          const rect = menu.getBoundingClientRect()
          // 收起的子菜单是 display: none，rect 全为 0；此时写入会得到整个视口的高度，展开后反而不再滚动
          if (rect.width <= 0 || rect.height <= 0) return
          const remaining = Math.floor(window.innerHeight - rect.top - SUBMENU_VIEWPORT_GAP)
          const minHeight = Math.max(0, Math.min(SUBMENU_MIN_HEIGHT, window.innerHeight - SUBMENU_VIEWPORT_GAP * 2))
          const neededHeight = Math.min(minHeight, Math.ceil(menu.scrollHeight || rect.height))
          // 仅当真实内容放不下时才上移超出部分，短子菜单放得下时不位移
          if (remaining < neededHeight) {
            const popup = menu.closest<HTMLElement>(`.${styles['show-by-right-context-submenu']}`)
            if (popup) {
              const currentTop = Number.parseFloat(popup.style.top)
              const baseTop = Number.isFinite(currentTop) ? currentTop : rect.top
              popup.style.top = `${Math.max(SUBMENU_VIEWPORT_GAP, baseTop - (neededHeight - remaining))}px`
            }
            menu.style.maxHeight = `${neededHeight}px`
          } else {
            menu.style.maxHeight = `${Math.max(0, remaining)}px`
          }
          menu.style.overflowY = 'auto'
        })
    }
    /** 同一帧内的 class 变化与滚动只重算一次 */
    let fitFrame = 0
    const scheduleFit = () => {
      if (fitFrame) return
      fitFrame = requestAnimationFrame(() => {
        fitFrame = 0
        fitSubmenu()
      })
    }
    const observer = new MutationObserver(scheduleFit)
    // 子菜单展开/收起只切换 ant-menu-hidden class、不增删子节点，只监听 childList 会让重新展开时沿用收起时的高度
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] })
    window.addEventListener('resize', fitSubmenu)
    // 滚动时 rc-trigger 会在微任务里重新对齐并写回 top，须等对齐完成后再在下一帧重算；capture 才能收到内部滚动容器的 scroll
    window.addEventListener('scroll', scheduleFit, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fitSubmenu)
      window.removeEventListener('scroll', scheduleFit, true)
      cancelAnimationFrame(fitFrame)
    }
  }, [renderSeq])

  const menuProps = data as YakitMenuProp

  const builtinPlacements = useMemo(
    () => ({
      ...menuProps.builtinPlacements,
      ...(preferSubmenuLeft ? preferLeftSubmenuPlacements : openRightSubmenuPlacements),
    }),
    [menuProps.builtinPlacements, preferSubmenuLeft],
  )

  return (
    <div className={styles['show-by-right-context-wrapper']} ref={wrapperRef}>
      {React.isValidElement(data) ? (
        data
      ) : (
        <YakitMenu
          // 复用 div 再次右键时必须重挂载菜单：rc-trigger 弹层在 trigger 元素被复用时会沿用
          // 上一次的 popup 实例与对齐缓存，导致三四级子菜单 hover 后不渲染
          key={renderSeq}
          {...menuProps}
          popupClassName={classNames(styles['show-by-right-context-submenu'], menuProps.popupClassName)}
          builtinPlacements={builtinPlacements}
        />
      )}
    </div>
  )
})
