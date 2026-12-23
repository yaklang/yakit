import React, { memo, useCallback, useMemo, useState } from 'react'
import type { AITreeNodeProps, AITreeProps } from './type'
import { TaskErrorIcon } from '@yakit-libs/yakit-ui-icons/oldicon/TaskErrorIcon'
import { TaskSkippedIcon } from '@yakit-libs/yakit-ui-icons/oldicon/TaskSkippedIcon'
import { TaskSuccessIcon } from '@yakit-libs/yakit-ui-icons/oldicon/TaskSuccessIcon'
import { TaskInProgressIndicator } from './TaskInProgressIndicator'
import { ChevronRightOutlined, InformationCircleOutlined, ListTodoOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { useMemoizedFn } from 'ahooks'

import classNames from 'classnames'
import styles from './AITree.module.scss'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import type { AITaskInfoProps } from '@/pages/ai-re-act/hooks/aiRender'
import emiter from '@/utils/eventBus/eventBus'
import { AIHistorySkipTask } from '../chatTemplate/historyTaskTree/HistoryTaskTree'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { Tooltip } from 'antd'
import { yakitNotify } from '@/utils/notification'
import { isSubForgeTreeTask } from './subForge/SubForgeTaskTrees'
import { SubForgeTreePopover } from './subForge/SubForgeTreePopover'

// 起始节点层级
const START_LEVEL = 1

function lineStyles(i: number, levelDiff: number, lineNum: number) {
  if (i === 0 || lineNum === i + 1 || i < lineNum - levelDiff) return {}

  return {
    height: '37px',
    flex: 'none',
  }
}

export const AITree: React.FC<AITreeProps> = memo((props) => {
  const { tasks, className, aiTreeTitleExtraNode, taskType } = props
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null)

  const onNodeHoverEnd = useCallback(() => setHoveredTaskId(null), [])

  const taskMetaMap = useMemo(() => {
    const map = new Map<
      string,
      { position: AITreeNodeProps['position']; dependsOnTasks: AITaskInfoProps[]; onClick: () => void }
    >()
    tasks.forEach((item, index) => {
      const prev = tasks[index - 1]
      const next = tasks[index + 1]
      map.set(item.task_id, {
        position: {
          isStart: index === 0,
          isEnd: index === tasks.length - 1,
          isStartOfLevel: item.level > (prev?.level ?? 0),
          isEndOfLevel: item.level > (next?.level ?? 0),
          isParentLast: item.level > (next?.level ?? 0) && (next?.level ?? 0) !== item.level - 1,
          levelDiff: Math.abs(item.level - (next?.level ?? 2)),
        },
        dependsOnTasks: (item.depends_on ?? [])
          .map((depTaskId) => tasks.find((t) => t.task_id === depTaskId))
          .filter((t): t is AITaskInfoProps => !!t),
        onClick: () => {
          if (item.subForgeHead || isSubForgeTreeTask(item.task_id)) return
          emiter.emit('onAITreeLocatePlanningList', item.task_id)
        },
      })
    })
    return map
  }, [tasks])

  const hoveredTask = hoveredTaskId !== null ? tasks.find((t) => t.task_id === hoveredTaskId) : null
  return (
    <div
      className={classNames(styles['ai-tree'], className || '', {
        [styles['ai-tree-hovering']]: hoveredTaskId !== null,
      })}
    >
      {tasks.map((item, index) => {
        const meta = taskMetaMap.get(item.task_id)!
        const isDimmed =
          hoveredTaskId !== null &&
          item.task_id !== hoveredTaskId &&
          !(hoveredTask?.depends_on?.includes(item.task_id) ?? false)
        const isHovered = item.task_id === hoveredTaskId
        return (
          <AITreeNode
            key={item.task_id}
            order={index}
            position={meta.position}
            data={item}
            onClick={meta.onClick}
            isDimmed={isDimmed}
            isHovered={isHovered}
            dependsOnTasks={meta.dependsOnTasks}
            onNodeHover={setHoveredTaskId}
            onNodeHoverEnd={onNodeHoverEnd}
            aiTreeTitleExtraNode={aiTreeTitleExtraNode}
            taskType={taskType}
          />
        )
      })}
      <div className={styles['ai-tree-node-end']}>
        <div />
      </div>
    </div>
  )
})

/** @name 树节点 */
const AITreeNode: React.FC<AITreeNodeProps> = memo(
  ({
    data,
    position,
    onClick,
    isDimmed,
    isHovered,
    dependsOnTasks,
    onNodeHover,
    onNodeHoverEnd,
    aiTreeTitleExtraNode,
    taskType,
  }) => {
    const lineNum = useMemo(() => {
      return data.level - START_LEVEL
    }, [data.level])
    const { isStart, isEnd, isStartOfLevel, isEndOfLevel, isParentLast, levelDiff } = position
    const [infoShow, setInfoShow] = React.useState(false)

    const onDetails = useMemoizedFn((e) => {
      e.stopPropagation()
      if (!data.task_id) {
        yakitNotify('error', 'task_id为空')
        return
      }
      emiter.emit(
        'actionAITaskContentTab',
        JSON.stringify({
          type: 'add',
          params: {
            key: data.task_id,
            label: data.name,
            goal: data.goal,
          },
        }),
      )
    })
    const getTitleNode = () => {
      return (
        <div className={styles['node-title']}>
          <p>{data.name}</p>
          <div className={styles['node-extra']}>
            {!isSubForgeTreeTask(data.task_id) && (
              <YakitPopover
                classNames={{ root: styles['task-detail-popover'] }}
                styles={{ root: { paddingLeft: 4 } }}
                placement="rightTop"
                content={
                  <div className={styles['detail-wrapper']}>
                    <div className={styles['detail-title']}>{data.name}</div>
                    {data.goal && <div className={styles['detail-description']}>{data.goal}</div>}
                  </div>
                }
                open={infoShow}
                onOpenChange={setInfoShow}
              >
                <InformationCircleOutlined
                  className={styles['info-icon']}
                  color="currentColor"
                  onClick={(e) => e.stopPropagation()}
                />
              </YakitPopover>
            )}
            {taskType === 'current' && data.isLeaf && data.progress === 'processing' && (
              <AIHistorySkipTask taskId={data.task_id} />
            )}
            {data.isLeaf && data.task_id && (
              <Tooltip title="任务详情" placement="top">
                <YakitButton
                  size="small"
                  icon={<ListTodoOutlined color="currentColor" />}
                  type="text2"
                  onClick={onDetails}
                />
              </Tooltip>
            )}
            {aiTreeTitleExtraNode && <div className={styles['ai-tree-extra-node']}>{aiTreeTitleExtraNode?.(data)}</div>}
            {!!data.subForgeChildren?.length && (
              <ChevronRightOutlined className={styles['sub-forge-chevron']} color="currentColor" />
            )}
          </div>
        </div>
      )
    }
    const getContent = () => {
      return (
        <div className={styles['node-content']}>
          {!!data.goal && <div className={styles['node-content-text']}>{data.goal}</div>}
          <div className={styles['node-content-tag']}>
            {[data.fail_tool_call_count, data.success_tool_call_count].map((item, index) => {
              if (!item) return null
              const color = index === 0 ? 'danger' : 'success'
              return (
                <YakitTag key={index} size="small" fullRadius color={color} className={styles['node-content-tag-num']}>
                  {item}
                </YakitTag>
              )
            })}
          </div>
        </div>
      )
    }

    const handleMouseEnter = useMemoizedFn(() => onNodeHover?.(data.task_id))

    const node = () => {
      const hasBody = !!(data.goal || data.fail_tool_call_count || data.success_tool_call_count)
      const wrapperStyle: React.CSSProperties = {
        ...(isParentLast && !data.progress ? { marginBottom: 16 } : null),
        ...(!hasBody ? { height: 32 } : null),
      }
      const getWrapper = (extraClass?: string) => (
        <div
          className={classNames(styles['node-wrapper'], extraClass, {
            [styles['sub-forge-card']]: !!data.subForgeChildren?.length,
          })}
          style={wrapperStyle}
          onClick={onClick}
        >
          {getTitleNode()}
          {data.progress && hasBody && getContent()}
        </div>
      )
      switch (data.progress) {
        case 'completed':
          return [<TaskSuccessIcon key="success" />, getWrapper(styles['node-wrapper-success'])]
        case 'aborted':
          return [<TaskErrorIcon key="error" />, getWrapper(styles['node-wrapper-error'])]
        case 'skipped':
          return [<TaskSkippedIcon key="skipped" />, getWrapper(styles['node-wrapper-skipped'])]
        case 'processing':
          return [<TaskInProgressIndicator key="in-progress" />, getWrapper(styles['node-wrapper-in-progress'])]
        default:
          return [
            <div key="circle" className={styles['node-circle-icon']} />,
            getWrapper(styles['node-wrapper-default']),
          ]
      }
    }

    const [Icon, Card] = node()

    const onMouseLeave = useMemoizedFn((e) => {
      e.stopPropagation()
      onNodeHoverEnd?.()
    })

    if (data === null) return null

    return (
      <div
        className={classNames(styles['ai-tree-node'], { [styles['ai-tree-node-dimmed']]: isDimmed })}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={onMouseLeave}
      >
        {Array.from({ length: lineNum }).map((_, i) => {
          const isLast = i === lineNum - 1
          const backslash = isLast && isStartOfLevel
          const slash = isLast && isEndOfLevel
          const bgColor = (isLast && isStartOfLevel) || isStart ? 'transparent' : 'var(--Colors-Use-Neutral-Disable)'
          const height = isEndOfLevel ? lineStyles(i, levelDiff, lineNum) : {}
          return (
            <div
              key={i}
              className={classNames(styles['node-icon'], {
                [styles['node-icon-backslash']]: backslash && i !== 0,
                [styles['node-icon-parent-slash']]: i !== 0 && !slash && isParentLast,
                [styles['node-icon-slash']]: i !== 0 && slash,
              })}
            >
              <div
                style={{
                  backgroundColor: bgColor,
                }}
                className={styles['node-icon-line-top']}
              />
              {isLast && Icon}
              <div
                className={classNames(styles['node-icon-line'], isLast && isEnd && styles['node-icon-line-bottom'])}
                style={height}
              />
            </div>
          )
        })}
        {data.subForgeChildren?.length ? (
          <SubForgeTreePopover
            title={data.name}
            tree={<AITree tasks={data.subForgeChildren} taskType={taskType} className={styles['sub-forge-tree']} />}
          >
            {Card}
          </SubForgeTreePopover>
        ) : (
          <YakitPopover
            classNames={{ root: styles['depends-on-popover'] }}
            placement="right"
            open={isHovered}
            content={
              <div className={styles['depends-on-content']}>
                <div className={styles['depends-on-title']}>高亮的为该任务的关联任务</div>
                {dependsOnTasks && dependsOnTasks.length > 0 ? (
                  <div className={styles['depends-on-list']}>
                    {dependsOnTasks.map((task) => (
                      <div key={task.task_id} className={styles['depends-on-item']}>
                        {task.name}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className={styles['depends-on-empty']}>暂无其他关联任务</div>
                )}
              </div>
            }
          >
            {Card}
          </YakitPopover>
        )}
      </div>
    )
  },
)
