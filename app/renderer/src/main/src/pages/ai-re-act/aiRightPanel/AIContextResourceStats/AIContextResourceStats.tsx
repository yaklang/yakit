import React, { type ReactNode } from 'react'
import { useCreation } from 'ahooks'
import { useStore } from 'zustand'
import classNames from 'classnames'
import { ChromeBrowserColorful } from '@yakit-libs/yakit-ui-icons/colorful'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import {
  ColorsFileSystemIcon,
  ColorsKnowledgeBaseIcon,
  ColorsSkillIcon,
  ColorsToolIcon,
} from '@/pages/ai-agent/aiChatWelcome/icon'
import { useCurrentRawData, useCurrentStore } from '../../hooks/useCurrentDataBySession'
import { AIContextCollapse } from '../AIContextCollapse/AIContextCollapse'
import type { AILoadedResourceKey } from '../type'
import { countSkillGroup } from '../AISkillLoadingPane/utils'
import { countSessionResourceStats, hasSessionResourceStats } from './countSessionResourceStats'
import styles from './AIContextResourceStats.module.scss'

const ResourceRow: React.FC<{ icon: ReactNode; title: string; count: number }> = ({ icon, title, count }) => (
  <div className={styles.row}>
    <span className={styles.icon}>{icon}</span>
    <span className={styles.title}>{title}</span>
    <span className={styles.count}>{count}</span>
  </div>
)

export interface AIContextResourceStatsProps {
  onOpenResource: (key: AILoadedResourceKey) => void
}

export const AIContextResourceStats: React.FC<AIContextResourceStatsProps> = React.memo(({ onOpenResource }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  const snapshot = useStore(store, (state) => state.sessionSnapshot)
  const loadedSkillsUpdate = useStore(
    store,
    (state) => (state as { loadedSkillsUpdate?: number }).loadedSkillsUpdate ?? 0,
  )
  const loadedSkills = (rawData as { loadedSkills?: { total?: number; skills?: unknown[] } } | undefined)?.loadedSkills
  // 订阅列表更新。列表有条目时按条数和 total 的较大值；空列表不要把快照里已加载的技能盖成 0
  const syncedSkillCount = countSkillGroup(loadedSkills)
  const loadedSkillTotal = syncedSkillCount > 0 ? syncedSkillCount : undefined
  const stats = useCreation(
    () => countSessionResourceStats(snapshot, loadedSkillTotal),
    [snapshot, loadedSkillTotal, loadedSkillsUpdate],
  )
  const gridCards = useCreation(() => {
    const cards: { key: AILoadedResourceKey; icon: ReactNode; title: string; count: number }[] = []
    if (stats.skills > 0) {
      cards.push({ key: 'skills', icon: <ColorsSkillIcon />, title: t('AIRightPanel.skills'), count: stats.skills })
    }
    if (stats.knowledgeBases > 0) {
      cards.push({
        key: 'knowledge',
        icon: <ColorsKnowledgeBaseIcon />,
        title: t('AIRightPanel.knowledgeBases'),
        count: stats.knowledgeBases,
      })
    }
    if (stats.files > 0) {
      cards.push({
        key: 'files',
        icon: <ColorsFileSystemIcon />,
        title: t('AIRightPanel.mentionFiles'),
        count: stats.files,
      })
    }
    if (stats.browsers > 0) {
      cards.push({
        key: 'browsers',
        icon: (
          <span className={styles['browser-icon']}>
            <ChromeBrowserColorful size={16} />
          </span>
        ),
        title: t('AIRightPanel.browsers'),
        count: stats.browsers,
      })
    }
    return cards
  }, [stats, t])

  const showTools = stats.toolCallTotal > 0
  if (!hasSessionResourceStats(stats)) return null

  return (
    <AIContextCollapse title={t('AIRightPanel.loadedResources')}>
      <div className={styles.stack}>
        {showTools ? (
          <div className={styles['tool-card']} onClick={() => onOpenResource('tools')}>
            <ResourceRow icon={<ColorsToolIcon />} title={t('AIRightPanel.toolCalls')} count={stats.toolCallTotal} />
            <div className={styles.split}>
              <div className={styles['pill-success']}>
                {t('AIRightPanel.toolCallSuccess')}
                <span>{stats.toolCallSuccess}</span>
              </div>
              <div className={styles['pill-failed']}>
                {t('AIRightPanel.toolCallFailed')}
                <span>{stats.toolCallFailed}</span>
              </div>
            </div>
          </div>
        ) : null}
        {gridCards.length > 0 ? (
          <div className={styles.grid}>
            {gridCards.map((card, index) => (
              <div
                key={card.key}
                className={classNames(styles.card, {
                  [styles['card-span']]: gridCards.length % 2 === 1 && index === gridCards.length - 1,
                })}
                onClick={() => onOpenResource(card.key)}
              >
                <ResourceRow icon={card.icon} title={card.title} count={card.count} />
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </AIContextCollapse>
  )
})
