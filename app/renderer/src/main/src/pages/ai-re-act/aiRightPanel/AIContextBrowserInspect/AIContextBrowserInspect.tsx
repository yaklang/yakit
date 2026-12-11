import React, { useEffect } from 'react'
import { useCreation } from 'ahooks'
import { useStore } from 'zustand'
import { YakitEmpty } from '@/components/yakitUI/YakitEmpty/YakitEmpty'
import { BrowserInstanceCard } from '@/pages/ai-agent/browserInstances/BrowserInstancesPanel'
import browserStyles from '@/pages/ai-agent/browserInstances/BrowserInstancesPanel.module.scss'
import { useBrowserInstances } from '@/pages/ai-agent/browserInstances/browserInstanceStore'
import { useCurrentStore } from '../../hooks/useCurrentDataBySession'
import inspectStyles from '../AIContextResourceInspect/AIContextResourceInspect.module.scss'
import { pickSessionBrowserInstances } from './pickSessionBrowserInstances'

export interface AIContextBrowserInspectProps {
  onTotalChange?: (total: number) => void
}

export const AIContextBrowserInspect: React.FC<AIContextBrowserInspectProps> = React.memo(({ onTotalChange }) => {
  const store = useCurrentStore()
  const snapshot = useStore(store, (state) => state.sessionSnapshot)
  const { instances } = useBrowserInstances()
  const rows = useCreation(() => pickSessionBrowserInstances(snapshot, instances), [snapshot, instances])

  useEffect(() => {
    onTotalChange?.(rows.length)
  }, [rows.length, onTotalChange])

  return (
    <div className={inspectStyles.root}>
      <div className={inspectStyles.list} data-testid="browser-inspect">
        {rows.length ? (
          <div className={browserStyles['browser-card-list']}>
            {rows.map((instance) => (
              <BrowserInstanceCard key={instance.id} instance={instance} />
            ))}
          </div>
        ) : (
          <YakitEmpty />
        )}
      </div>
    </div>
  )
})
