import { useEffect, useRef, useState } from 'react'
import type { FC } from 'react'
import { YakitResizeBox } from '@/components/yakitUI/YakitResizeBox/YakitResizeBox'
import { AIAgentSideList } from '../ai-agent/AIAgentSideList'
import type { MemfitWorkspaceProps } from './type'
import styles from './MemfitWorkspace.module.scss'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { useDebounceFn } from 'ahooks'

const MemfitWorkspace: FC<MemfitWorkspaceProps> = ({ children }) => {
  const [sidebarExpanded, setSidebarExpanded] = useState<boolean>()
  const show = sidebarExpanded ?? true
  const [sideRatio, setSideRatio] = useState('360px')
  const [panelWidth, setPanelWidth] = useState(0)
  const panelsRef = useRef<HTMLDivElement>(null)
  const sideMinWidth = show ? 260 : 24
  const contentMinWidth = panelWidth ? Math.max(0, Math.min(680, panelWidth - sideMinWidth - (show ? 1 : 0))) : 680

  const init = () => {
    let active = true
    getRemoteValue(RemoteAIAgentGV.AIAgentSideShowStatus)
      .then((value) => {
        if (active) setSidebarExpanded((current) => current ?? value !== 'false')
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }

  useEffect(init, [])

  const { run: updateShow } = useDebounceFn(
    (next: boolean) => {
      if (sidebarExpanded === next) return
      setSidebarExpanded(next)
      setRemoteValue(RemoteAIAgentGV.AIAgentSideShowStatus, String(next)).catch(() => {})
    },
    { wait: 200, leading: true },
  )

  useEffect(() => {
    if (!panelsRef.current || typeof ResizeObserver === 'undefined') return
    let previousWidth = 0
    const observer = new ResizeObserver(([entry]) => {
      const width = entry?.contentRect.width
      if (!width || width === previousWidth) return
      if (previousWidth && width < 1230) updateShow(false)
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
        firstRatio={show ? sideRatio : '24px'}
        lineSize={1}
        firstMinSize={sideMinWidth}
        secondRatio={show ? '70%' : '100%'}
        secondMinSize={contentMinWidth}
        firstNodeStyle={{ padding: 0, borderRight: show ? '' : '1px solid var(--Colors-Use-Neutral-Border)' }}
        secondNodeStyle={{ padding: 0 }}
        lineDirection="right"
        onMouseUp={({ firstSizeNum }) => {
          if (firstSizeNum > 24) setSideRatio(`${firstSizeNum}px`)
        }}
        firstNode={<AIAgentSideList show={show} setShow={updateShow} />}
        secondNode={<div className={styles.content}>{children}</div>}
      />
    </div>
  )
}

export default MemfitWorkspace
