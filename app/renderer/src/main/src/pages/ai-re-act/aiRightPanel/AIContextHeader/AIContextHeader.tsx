import { useState } from 'react'
import { Flex } from 'antd'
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

export interface AIContextHeaderProps {
  /** 小屏态（41px 图标栏）：隐藏标题，操作按钮纵向排列 */
  small?: boolean
}

/** 右侧面板顶部：本次上下文标题，以及查看日志、导出日志、设置 */
export const AIContextHeader = ({ small = false }: AIContextHeaderProps) => {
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

  const actions = (
    <Flex gap={4} vertical={small} align={small ? 'center' : undefined}>
      <YakitButton
        type="text2"
        aria-label={t('AIRightPanel.viewLog')}
        icon={<DocumentTextOutlined />}
        onClick={onOpenLogWindow}
      />
      <YakitButton
        type="text2"
        aria-label={t('AIRightPanel.exportLog')}
        icon={<ExportOutlined />}
        onClick={() => setExportModalVisible(true)}
      />
      <YakitButton
        type="text2"
        aria-label={t('AIRightPanel.aiSettings')}
        icon={<CogOutlined />}
        onClick={onOpenSettings}
      />
    </Flex>
  )

  return (
    <>
      {small ? (
        actions
      ) : (
        <Flex align="center" justify="space-between">
          <span className={styles.title}>{t('AIContextHeader.title')}</span>
          {actions}
        </Flex>
      )}
      <ExportAILogsModal
        visible={exportModalVisible}
        onCancel={onExportCancel}
        onOk={onExportOk}
        loading={exportLoading}
      />
    </>
  )
}
