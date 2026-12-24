import type React from 'react'
import { memo, useMemo, useState } from 'react'
import { useMemoizedFn } from 'ahooks'
import { Tooltip } from 'antd'

import { ListTodoOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { AITaskExecutionDetails } from '@/pages/ai-agent/chatTemplate/aiTaskExecutionDetails/AITaskExecutionDetails'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitNotify } from '@/utils/notification'

import styles from './historyAIReActChat.module.scss'
import { useCurrentStore } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import { selectTaskDetailId } from '@/pages/ai-re-act/hooks/useCurrentTaskData/useCurrentTaskData'

export interface TaskDetailsPopoverProps {
  taskLabel?: string
}

const TaskDetailsPopover: React.FC<TaskDetailsPopoverProps> = ({ taskLabel = '自由对话' }) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  const [visible, setVisible] = useState(false)
  const [aiTaskDetails, setAITaskDetails] = useState<{ key: string; label: string; goal: string }>()

  const store = useCurrentStore()
  const handleOpen = useMemoizedFn(() => {
    if (visible) return
    const taskId = selectTaskDetailId(store.getState())
    if (!taskId) {
      yakitNotify('error', 'taskId不存在')
      return
    }
    setAITaskDetails({
      key: taskId,
      label: taskLabel,
      goal: '',
    })
    setVisible(true)
  })

  const handleVisibleChange = useMemoizedFn((v: boolean) => {
    setVisible(v)
  })

  const popoverContent = useMemo(() => {
    if (!aiTaskDetails) return null
    return (
      <div className={styles['task-details-popover-body']}>
        <AITaskExecutionDetails
          taskId={aiTaskDetails.key}
          taskGoal={aiTaskDetails.goal}
          taskName={aiTaskDetails.label}
          onClose={() => setVisible(false)}
        />
      </div>
    )
  }, [aiTaskDetails])

  return (
    <YakitPopover
      content={popoverContent}
      destroyOnHidden={true}
      trigger="click"
      classNames={{ root: styles['ai-re-act-task-popover'] }}
      open={visible}
      onOpenChange={handleVisibleChange}
    >
      <Tooltip title={t('YakitButton.viewDetail')}>
        <YakitButton
          isHover={visible}
          type="text2"
          icon={<ListTodoOutlined color="currentColor" />}
          onClick={handleOpen}
        />
      </Tooltip>
    </YakitPopover>
  )
}

export default memo(TaskDetailsPopover)
