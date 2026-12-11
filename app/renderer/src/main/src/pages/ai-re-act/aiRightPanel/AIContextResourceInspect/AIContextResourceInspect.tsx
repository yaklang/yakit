import React, { useEffect, useState } from 'react'
import { useCreation } from 'ahooks'
import { useStore } from 'zustand'
import { Tooltip } from 'antd'
import { Virtuoso } from 'react-virtuoso'
import { YakitEmpty } from '@/components/yakitUI/YakitEmpty/YakitEmpty'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import MentionResourceRow from '@/pages/ai-agent/components/aiChatMention/mentionResourceRow/MentionResourceRow'
import { useKnowledgeBase } from '@/pages/KnowledgeBase/hooks/useKnowledgeBase'
import { useCurrentRawData, useCurrentStore } from '../../hooks/useCurrentDataBySession'
import itemStyles from '../AISkillLoadingPane/aiSkillList/AISkillListItem/AISkillListItem.module.scss'
import type { ResourceInspectPaneKey, ResourceInspectRow, ToolCallInspectFilter } from './pickSnapshotResourceData'
import {
  filterToolCallInspectRows,
  isFailedToolCallStatus,
  pickSnapshotResourceData,
  pickToolCallInspectRows,
} from './pickSnapshotResourceData'
import styles from './AIContextResourceInspect.module.scss'

const KnowledgeInspectItem: React.FC<{
  row: ResourceInspectRow
  knowledgeIndex?: number
  catalogDescription?: string
}> = ({ row, knowledgeIndex, catalogDescription }) => (
  <MentionResourceRow
    kind="knowledgeBase"
    name={row.name}
    description={row.description || catalogDescription}
    knowledgeIndex={knowledgeIndex}
    onSelect={() => undefined}
  />
)

const ResourceInspectItem: React.FC<{ row: ResourceInspectRow; tooltipPath?: boolean }> = ({ row, tooltipPath }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const failed = isFailedToolCallStatus(row.status)
  const showStatus = row.status && row.status !== 'default'
  const nameNode = (
    <span className={itemStyles.name} title={tooltipPath ? undefined : row.name}>
      {row.name}
    </span>
  )

  return (
    <div className={itemStyles.row}>
      <div className={itemStyles.item} role="listitem">
        <div className={itemStyles['item-header']}>
          {tooltipPath ? (
            <Tooltip title={row.name} placement="topLeft" overlayClassName={styles['path-tooltip']}>
              {nameNode}
            </Tooltip>
          ) : (
            nameNode
          )}
          {showStatus ? (
            <YakitTag
              size="small"
              fullRadius
              border={false}
              color={failed ? 'danger' : 'success'}
              className={styles['status-tag']}
            >
              {failed ? t('AIRightPanel.toolCallFailed') : t('AIRightPanel.toolCallSuccess')}
            </YakitTag>
          ) : row.extra !== undefined && row.extra !== '' ? (
            <span className={itemStyles['token-count']}>{row.extra}</span>
          ) : null}
        </div>
        {row.description ? (
          <div className={itemStyles.description} title={row.description}>
            {row.description}
          </div>
        ) : null}
      </div>
    </div>
  )
}

export interface AIContextResourceInspectProps {
  pane: ResourceInspectPaneKey
  toolCallFilter?: ToolCallInspectFilter
  onTotalChange?: (total: number) => void
}

export const AIContextResourceInspect: React.FC<AIContextResourceInspectProps> = React.memo(
  ({ pane, toolCallFilter = 'success', onTotalChange }) => {
    const store = useCurrentStore()
    const rawData = useCurrentRawData()
    const snapshot = useStore(store, (state) => state.sessionSnapshot)
    const knowledgeBases = useKnowledgeBase((state) => state.knowledgeBases)
    const knowledgeIndexByName = useCreation(() => {
      const map = new Map<string, number>()
      knowledgeBases.forEach((item, index) => map.set(item.KnowledgeBaseName, index))
      return map
    }, [knowledgeBases])
    const toolCallStamp = useStore(store, (state) => {
      const items = (state as { items?: Record<string, { type?: string; renderNum?: number }> }).items
      if (!items) return 0
      return Object.values(items).reduce((sum, item) => {
        if (item.type !== 'tool_result') return sum
        return sum + (item.renderNum ?? 0) + 1
      }, 0)
    })
    const rows = useCreation(() => {
      if (pane === 'tool-calls') {
        const contents = (
          rawData as { contents?: Map<string, { id: string; type: string; data: unknown }> } | undefined
        )?.contents
        return filterToolCallInspectRows(pickToolCallInspectRows(contents?.values() as never), toolCallFilter)
      }
      return pickSnapshotResourceData(pane, snapshot)
    }, [pane, snapshot, rawData, toolCallStamp, toolCallFilter])
    const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null)

    useEffect(() => {
      onTotalChange?.(rows.length)
    }, [rows.length, onTotalChange])

    return (
      <div className={styles.root}>
        <div className={styles.list} ref={setScrollParent} role="list" tabIndex={0} data-testid="resource-inspect">
          {rows.length ? (
            <Virtuoso
              customScrollParent={scrollParent ?? undefined}
              data={rows}
              initialItemCount={1}
              computeItemKey={(_index, row) => row.key}
              itemContent={(_index, row) => {
                if (pane !== 'knowledge-bases') {
                  return <ResourceInspectItem row={row} tooltipPath={pane === 'mention-files'} />
                }
                const knowledgeIndex = knowledgeIndexByName.get(row.name)
                const catalogItem = knowledgeIndex === undefined ? undefined : knowledgeBases[knowledgeIndex]
                return (
                  <KnowledgeInspectItem
                    row={row}
                    knowledgeIndex={knowledgeIndex}
                    catalogDescription={catalogItem?.KnowledgeBaseDescription || catalogItem?.Description}
                  />
                )
              }}
            />
          ) : (
            <YakitEmpty />
          )}
        </div>
      </div>
    )
  },
)
