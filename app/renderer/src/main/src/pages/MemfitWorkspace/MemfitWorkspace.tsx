import { useEffect, useRef, useState } from 'react'
import type { FC } from 'react'
import { YakitResizeBox } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import { AIAgentSideList } from '../ai-agent/AIAgentSideList'
import type { MemfitWorkspaceProps } from './type'
import styles from './MemfitWorkspace.module.scss'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { yakitNotify } from '@/utils/notification'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { useDebounceFn, useMemoizedFn } from 'ahooks'
import useListenWidth from '../pluginHub/hooks/useListenWidth'
import { useSideHiddenMode } from '../ai-agent/store/sideHiddenModeStore'

// 分栏时主内容区（secondNode）至少保留 800px；不足时侧栏改为浮层展示。
const minDockedContentWidth = 800
const tabBarWidth = 24

const MemfitWorkspace: FC<MemfitWorkspaceProps> = ({ children }) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  const [savedExpanded, setSavedExpanded] = useState<boolean>()
  const [selectedExpanded, setSelectedExpanded] = useState<boolean>()
  const sidebarExpanded = selectedExpanded ?? savedExpanded
  const latestSaveId = useRef(0)
  // undefined 使用常规分栏，布尔值表示窄屏浮层是否打开。
  const [floatingOpen, setFloatingOpen] = useState<boolean>()
  const floating = floatingOpen !== undefined
  const show = !floating && (sidebarExpanded ?? true)
  const sideListVisible = floatingOpen ?? show
  const autoHide = useSideHiddenMode()
  const [sideWidth, setSideWidth] = useState(360)
  const [panelWidth, setPanelWidth] = useState(0)
  const panelsRef = useRef<HTMLDivElement>(null)
  const secondNodeContentRef = useRef<HTMLDivElement>(null)
  // 展开分栏时主内容减少的宽度，等于侧栏宽度加上 1px 分隔线，再减去已占用的 24px 标签栏。
  const sidebarSpace = sideWidth + 1 - tabBarWidth
  const sideMinWidth = show ? 260 : tabBarWidth
  const contentMinWidth = panelWidth ? Math.max(0, Math.min(680, panelWidth - sideMinWidth - (show ? 1 : 0))) : 680

  useEffect(() => {
    let active = true
    getRemoteValue(RemoteAIAgentGV.AIAgentSideShowStatus)
      .then((value) => {
        if (active) setSavedExpanded((current) => current ?? value !== 'false')
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const { run: updateShow, cancel: cancelUpdateShow } = useDebounceFn(
    async (next: boolean) => {
      if (sidebarExpanded === next) return
      const saveId = ++latestSaveId.current
      setSelectedExpanded(next)
      try {
        await setRemoteValue(RemoteAIAgentGV.AIAgentSideShowStatus, String(next))
        setSavedExpanded(next)
      } catch (error) {
        if (saveId !== latestSaveId.current) return
        setSelectedExpanded(undefined)
        yakitNotify('error', t('YakitNotification.saveFailed', { error: String(error) }))
      }
    },
    { wait: 200, leading: true },
  )

  const secondNodeContentWidth = useListenWidth(secondNodeContentRef)
  const measureContent = useMemoizedFn((width: number) => {
    if (!width) return
    if (!floating && width < minDockedContentWidth) {
      cancelUpdateShow()
      setFloatingOpen(false)
    } else if (floating) {
      // 恢复分栏后仍需留足 800px，避免侧栏收起释放的宽度触发反复切换。
      const restoredWidth = width - ((sidebarExpanded ?? true) ? sidebarSpace : 0)
      if (restoredWidth >= minDockedContentWidth) setFloatingOpen(undefined)
    }
  })

  useEffect(() => {
    measureContent(secondNodeContentWidth)
  }, [secondNodeContentWidth])

  const setSideListVisible = (next: boolean) => {
    const width = secondNodeContentWidth
    if (floating || (next && !show && width && width - sidebarSpace < minDockedContentWidth)) {
      cancelUpdateShow()
      setFloatingOpen(next)
    } else {
      updateShow(next)
    }
  }

  const collapseOnResize = useMemoizedFn(() => {
    const width = secondNodeContentWidth
    if (!floating && (!width || width >= minDockedContentWidth)) updateShow(false)
  })

  useEffect(() => {
    if (!panelsRef.current || typeof ResizeObserver === 'undefined') return
    let previousWidth = 0
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width
      if (!width || width === previousWidth) return
      if (previousWidth && width < 1230) collapseOnResize()
      previousWidth = width
      setPanelWidth(width)
    })
    observer.observe(panelsRef.current)
    return () => observer.disconnect()
  }, [])

  return (
    <div className={styles.panels} ref={panelsRef}>
      <YakitResizeBox
        freeze={show}
        dragResize
        isVer={false}
        isRecalculateWH={show}
        firstRatio={`${show ? sideWidth : tabBarWidth}px`}
        lineSize={1}
        firstMinSize={sideMinWidth}
        secondRatio={show ? '70%' : '100%'}
        secondMinSize={contentMinWidth}
        firstNodeStyle={{
          padding: 0,
          borderRight: show ? '' : '1px solid var(--Colors-Use-Neutral-Border)',
          ...(floating && { overflow: 'visible', position: 'relative', zIndex: 2 }),
        }}
        secondNodeStyle={{ padding: 0 }}
        lineDirection="right"
        onMouseUp={({ firstSizeNum }) => {
          if (firstSizeNum > tabBarWidth) setSideWidth(firstSizeNum)
        }}
        firstNode={<AIAgentSideList floating={floating} show={sideListVisible} setShow={setSideListVisible} />}
        secondNode={
          <div
            ref={secondNodeContentRef}
            className={styles.content}
            onClickCapture={(event) => {
              if (sideListVisible && autoHide && event.button === 0) setSideListVisible(false)
            }}
          >
            {children}
          </div>
        }
      />
    </div>
  )
}

export default MemfitWorkspace
