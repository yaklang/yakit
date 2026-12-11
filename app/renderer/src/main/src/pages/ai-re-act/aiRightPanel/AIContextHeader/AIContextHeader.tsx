import { useState } from 'react'
import { Flex, Tooltip } from 'antd'
import { useMemoizedFn } from 'ahooks'
import { CogOutlined, DocumentTextOutlined, ExportOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import emiter from '@/utils/eventBus/eventBus'
import { YakitRoute } from '@/enums/yakitRoute'
import { failed, yakitNotify } from '@/utils/notification'
import useAiChatLog from '@/hook/useAiChatLog/useAiChatLog.ts'
import { ExportAILogsModal } from '@/pages/ai-agent/components/ExportAILogsModal/ExportAILogsModal'
import { grpcExportAILogs } from '@/pages/ai-agent/grpc'
import useAIAgentStore from '@/pages/ai-agent/useContext/useStore'
import styles from './AIContextHeader.module.scss'

export type AIContextHeaderActions = ReturnType<typeof useAIContextHeaderActions>

export interface AIContextHeaderProps {
  /** 小屏态（41px 图标栏）：不渲染标题栏，入口改到「更多」 */
  small?: boolean
  /** 与 ChatRightPanel 共用同一份 actions，避免重复注册日志窗口监听 */
  actions?: AIContextHeaderActions
}

export const useAIContextHeaderActions = () => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  const { activeChat } = useAIAgentStore()
  const { onOpenLogWindow } = useAiChatLog()
  const [exportModalVisible, setExportModalVisible] = useState(false)
  const [exportLoading, setExportLoading] = useState(false)

  const onOpenSettings = useMemoizedFn(() => {
    emiter.emit('openPage', JSON.stringify({ route: YakitRoute.Settings, params: { anchor: 'ai-config' } }))
  })

  const onExportCancel = useMemoizedFn(() => {
    setExportModalVisible(false)
  })

  const onExportOk = useMemoizedFn(async (data: { types: string[]; outputPath: string }) => {
    if (!activeChat?.Id) {
      failed(t('AIChatContent.noActiveChat'))
      return
    }
    setExportLoading(true)
    await grpcExportAILogs(
      {
        SessionID: activeChat.SessionID,
        ExportDataTypes: data.types,
        OutputPath: data.outputPath,
      },
      true,
    )
      .then(() => {
        yakitNotify('success', t('YakitNotification.exportSuccess'))
        setExportModalVisible(false)
      })
      .catch((error) => {
        failed(t('YakitNotification.exportFailed', { error: error + '' }))
      })
      .finally(() => {
        setExportLoading(false)
      })
  })

  const exportModal = (
    <ExportAILogsModal
      visible={exportModalVisible}
      onCancel={onExportCancel}
      onOk={onExportOk}
      loading={exportLoading}
    />
  )

  return {
    onOpenSettings,
    onOpenLogWindow,
    onExportOpen: () => setExportModalVisible(true),
    exportModal,
  }
}

/** 右侧面板顶部：本次上下文标题，以及查看日志、导出日志、设置（仅正常态） */
export const AIContextHeader = ({ small = false, actions }: AIContextHeaderProps) => {
  const { t } = useI18nNamespaces(['aiAgent', 'yakitUi'])
  if (small || !actions) return null
  const { onOpenSettings, onOpenLogWindow, onExportOpen } = actions

  return (
    <Flex align="center" justify="space-between" className={styles.header}>
      <span className={styles.title}>{t('AIContextHeader.title')}</span>
      <Flex gap={4}>
        <Tooltip title={t('AIRightPanel.viewLog')}>
          <YakitButton
            type="text2"
            aria-label={t('AIRightPanel.viewLog')}
            icon={<DocumentTextOutlined />}
            onClick={onOpenLogWindow}
          />
        </Tooltip>
        <Tooltip title={t('AIRightPanel.exportLog')}>
          <YakitButton
            type="text2"
            aria-label={t('AIRightPanel.exportLog')}
            icon={<ExportOutlined />}
            onClick={onExportOpen}
          />
        </Tooltip>
        <Tooltip title={t('AIRightPanel.aiSettings')}>
          <YakitButton
            type="text2"
            aria-label={t('AIRightPanel.aiSettings')}
            icon={<CogOutlined />}
            onClick={onOpenSettings}
          />
        </Tooltip>
      </Flex>
    </Flex>
  )
}
