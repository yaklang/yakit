import React, { useEffect, useState } from 'react'
import { Flex } from 'antd'
import { useCreation, useMemoizedFn } from 'ahooks'
import { useStore } from 'zustand'
import classNames from 'classnames'
import { ChevronRightOutlined, FolderOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import type { YakitTagColor } from '@/components/yakitUI/YakitTag/YakitTagType'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { countPinnedFiles } from '@/pages/ai-agent/components/aiFileSystemList/countPinnedFiles'
import { ColorsFlowIcon, ColorsRiskIcon } from '@/pages/ai-agent/aiChatWelcome/icon'
import { AITabsEnum } from '@/pages/ai-agent/defaultConstant'
import emiter from '@/utils/eventBus/eventBus'
import { useCurrentRawData, useCurrentStore } from '../../hooks/useCurrentDataBySession'
import { AIContextCollapse } from '../AIContextCollapse/AIContextCollapse'
import { mapRiskSeverityToLevel, mapSessionRiskLevelCount } from '../riskLevelCount'
import { RiskLevelCountTags } from '../RiskLevelCountTags'
import type { AIRightPanelRiskCounts } from '../type'
import type { AIContextOutputProps, AIContextOutputRiskLevel } from './type'
import { queryRiskPreviews } from './queryRiskPreviews'
import styles from './AIContextOutput.module.scss'

const RISK_TAG_COLOR: Partial<Record<AIContextOutputRiskLevel, YakitTagColor>> = {
  serious: 'serious',
  high: 'danger',
  medium: 'yellow',
  low: 'warning',
  info: 'success',
}

const RISK_LEVEL_I18N: Record<AIContextOutputRiskLevel, string> = {
  serious: 'AIRightPanel.riskLevelSerious',
  high: 'AIRightPanel.riskLevelHigh',
  medium: 'AIRightPanel.riskLevelMedium',
  low: 'AIRightPanel.riskLevelLow',
  info: 'AIRightPanel.riskLevelInfo',
}

const RISK_PREVIEW_LIMIT = 3

const emitSwitchAIActTab = (key: AITabsEnum, extra?: { focusRiskId?: string }) => {
  emiter.emit('switchAIActTab', JSON.stringify({ key, ...extra }))
}

type RiskPreviewItem = {
  id: string | number
  title: string
  level: AIContextOutputRiskLevel
}

export const AIContextOutput: React.FC<AIContextOutputProps> = React.memo(({ executionData, onOpenAIFiles }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  const grpcFolders = useStore(store, (state) => state.grpcFolders)
  const riskTabUpdate = useStore(store, (state) => state.riskTabUpdate)
  const levelCount = executionData?.risk_level_count
  const riskCounts = useCreation<AIRightPanelRiskCounts | undefined>(() => {
    if (!levelCount) return undefined
    return mapSessionRiskLevelCount(levelCount)
  }, [levelCount])
  const riskTotal =
    levelCount?.total ?? Object.values(riskCounts ?? {}).reduce((total, count) => total + (Number(count) || 0), 0)
  const runtimeIds = useCreation(
    () => [...new Set(rawData.riskRunTimeIDs ?? [])],
    [rawData.riskRunTimeIDs, riskTabUpdate],
  )
  const [riskPreviews, setRiskPreviews] = useState<RiskPreviewItem[]>([])
  const trafficCount = executionData?.http_flow_count ?? 0
  const aiFileCount = countPinnedFiles(grpcFolders)
  const showRisks = riskTotal > 0
  const showTraffic = trafficCount > 0
  const showAIFiles = aiFileCount > 0

  useEffect(() => {
    if (!showRisks || !runtimeIds.length) {
      setRiskPreviews([])
      return
    }
    let cancelled = false
    queryRiskPreviews(runtimeIds, RISK_PREVIEW_LIMIT)
      .then((res) => {
        if (cancelled) return
        setRiskPreviews(
          (res.Data ?? []).slice(0, RISK_PREVIEW_LIMIT).map((item) => ({
            id: item.Id,
            title: item.TitleVerbose || item.Title,
            level: mapRiskSeverityToLevel(item.Severity),
          })),
        )
      })
      .catch(() => {
        if (!cancelled) setRiskPreviews([])
      })
    return () => {
      cancelled = true
    }
  }, [runtimeIds, showRisks])

  const onOpenRisk = useMemoizedFn(() => {
    emitSwitchAIActTab(AITabsEnum.Risk)
  })
  const onOpenTraffic = useMemoizedFn(() => {
    emitSwitchAIActTab(AITabsEnum.HTTP)
  })
  const onClickAIFiles = useMemoizedFn(() => {
    onOpenAIFiles?.()
  })

  if (!showRisks && !showTraffic && !showAIFiles) return null

  return (
    <AIContextCollapse title={t('AIRightPanel.sessionOutput')}>
      <Flex vertical gap={4} className={styles.output}>
        {showRisks ? (
          <div className={styles['risk-card']}>
            <button type="button" className={styles['risk-head']} onClick={onOpenRisk}>
              <Flex gap={8}>
                <ColorsRiskIcon />
                <Flex vertical>
                  {t('AIRightPanel.foundRisks', { count: riskTotal })}
                  <RiskLevelCountTags riskCounts={riskCounts} />
                </Flex>
              </Flex>
              <span className={styles['risk-arrow']} aria-hidden>
                <ChevronRightOutlined />
              </span>
            </button>

            {riskPreviews.length > 0 ? (
              <div className={styles['risk-list']}>
                {riskPreviews.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={classNames(styles['risk-item'], styles[`risk-item-${item.level}`])}
                    onClick={() => emitSwitchAIActTab(AITabsEnum.Risk, { focusRiskId: String(item.id) })}
                  >
                    <span className={styles['risk-item-title']} title={item.title}>
                      {item.title}
                    </span>
                    <YakitTag
                      size="small"
                      fullRadius
                      border={false}
                      color={RISK_TAG_COLOR[item.level]}
                      className={styles['risk-item-tag']}
                    >
                      {t(RISK_LEVEL_I18N[item.level])}
                    </YakitTag>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        {showTraffic || showAIFiles ? (
          <div className={styles['stat-row']}>
            {showTraffic ? (
              <button type="button" className={styles['stat-card']} onClick={onOpenTraffic}>
                <div className={styles['stat-card-inner']}>
                  <div className={styles['stat-head']}>
                    <span className={styles['stat-icon']}>
                      <ColorsFlowIcon />
                    </span>
                    <span className={styles['stat-title']}>{t('AIRightPanel.trafficStats')}</span>
                  </div>
                  <div className={styles['stat-meta']}>
                    {t('AIRightPanel.total')}
                    <span className={styles['stat-meta-value']}>{trafficCount}</span>
                  </div>
                </div>
              </button>
            ) : null}
            {showAIFiles ? (
              <button type="button" className={styles['stat-card']} onClick={onClickAIFiles}>
                <div className={styles['stat-card-inner']}>
                  <div className={styles['stat-head']}>
                    <span className={styles['stat-file-icon']}>
                      <FolderOutlined />
                    </span>
                    <span className={styles['stat-title']}>{t('AIRightPanel.aiFiles')}</span>
                  </div>
                  <div className={styles['stat-meta']}>
                    {t('AIRightPanel.total')}
                    <span className={styles['stat-meta-value']}>{aiFileCount}</span>
                  </div>
                </div>
              </button>
            ) : null}
          </div>
        ) : null}
      </Flex>
    </AIContextCollapse>
  )
})
