import React, { forwardRef, type ReactNode, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { AIReActChatReviewProps, ForgeReviewFormProps, ForgeReviewFormRefProps } from './AIReActChatReviewType'
import { OutlineArrowrightIcon, OutlineQuestionmarkcircleIcon, OutlineXIcon } from '@/assets/icon/outline'
import { useCountDown, useCreation, useMemoizedFn, useUpdateEffect } from 'ahooks'
import { SolidAnnotationIcon, SolidVariableIcon } from '@/assets/icon/solid'
import { Form, Input, Tooltip } from 'antd'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { yakitNotify } from '@/utils/notification'
import cloneDeep from 'lodash/cloneDeep'
import isEqual from 'lodash/isEqual'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import AIPlanReviewTree from '@/pages/ai-agent/aiPlanReviewTree/AIPlanReviewTree'
import { genExecTasks } from '../../../ai-re-act/hooks/utils'
import { reviewListToTrees } from '@/pages/ai-agent/utils'
import { grpcGetAIForge } from '@/pages/ai-agent/grpc'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import type { YakParamProps } from '@/pages/plugins/pluginsType'
import { ExecuteEnterNodeByPluginParams } from '@/pages/plugins/operator/localPluginExecuteDetailHeard/LocalPluginExecuteDetailHeard'
import type { CustomPluginExecuteFormValue } from '@/pages/plugins/operator/localPluginExecuteDetailHeard/LocalPluginExecuteDetailHeardType'
import { getValueByType } from '@/pages/plugins/editDetails/utils'
import {
  type AIAgentGrpcApi,
  AIInputEventSyncTypeEnum,
  type AIInputEvent,
  AITaskStatus,
} from '../../../ai-re-act/hooks/grpcApi'

import classNames from 'classnames'
import styles from './AIReActChatReview.module.scss'
import { OutlineHandleColorsIcon, ColorsOutlineWarpIcon } from '@/assets/icon/colors'
import { AIChatQSDataTypeEnum, type AIReviewType, type AITaskInfoProps } from '../../../ai-re-act/hooks/aiRender'
import type { AIForge } from '@/pages/ai-agent/type/forge'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { useCurrentRawData, useCurrentStore } from '@/pages/ai-re-act/hooks/useCurrentDataBySession'
import { useStore } from 'zustand'
import useAIAgentDispatcher from '../../useContext/useDispatcher'
import useCurrentSessionId from '@/pages/ai-re-act/hooks/useCurrentSessionId'
import { randomString } from '@/utils/randomUtil'
import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'

export const AIReActChatReview: React.FC<AIReActChatReviewProps> = React.memo((props) => {
  const { info, planReviewTreeKeywordsMap, isEmbedded, renderFooterExtra, expand, className, chatType, renderNum } =
    props
  const { t, i18nRefresh } = useI18nNamespaces(['aiAgent', 'yakitUi'])

  const { onSend } = useAIAgentDispatcher()

  const sessionId = useCurrentSessionId()
  const store = useCurrentStore()
  const rawData = useCurrentRawData()
  const getSelectors = () => {
    const options = (info.data as AIAgentGrpcApi.ToolUseReviewRequire).selectors
    return Array.isArray(options) ? options : []
  }
  const selectors = getSelectors()
  const manual = info.type === 'require_user_interactive' && selectors.length > 0
  const isCurrentReview = () => {
    const { token } = store.getState().currentReviewDetail
    return (
      !!token && token === info.id && token === (info.data as AIReviewType).id && rawData.contents.get(token) === info
    )
  }
  const execute = useStore(store, (state) => state.execute)
  const taskStatusRunning = useStore(store, (state) => state.currentChatStatus.status === AITaskStatus.inProgress)

  const [reviewTreeOption, setReviewTreeOption] = useState<AIAgentGrpcApi.ReviewSelector>()
  const [reviewTrees, setReviewTrees] = useState<AITaskInfoProps[]>([])
  const [currentPlansId, setCurrentPlansId] = useState<string>('')
  const [forgeOption, setForgeOption] = useState<AIAgentGrpcApi.ReviewSelector>()
  const forgeReviewFormRef = useRef<ForgeReviewFormRefProps>({ validateFields: () => new Promise(() => {}) })

  const initReviewTreesRef = useRef<AITaskInfoProps[]>([])
  /** 取消当前任务后，等待 status 离开 processing 再提交 detached plan */
  const pendingDetachedPlanSubmitRef = useRef(false)

  useEffect(() => {
    pendingDetachedPlanSubmitRef.current = false
    switch (info.type) {
      case 'plan_review_require':
      case 'detached_plan_require': {
        const data = info.data as AIAgentGrpcApi.PlanReviewRequire
        const list = genExecTasks(data.plans.root_task)
        initReviewTreesRef.current = [...list]
        setReviewTrees(list)
        setCurrentPlansId(data.plans_id)
        break
      }
      case AIChatQSDataTypeEnum.REQUIRE_USER_INTERACTIVE:
        {
          const { options } = info.data
          if (options && options.length > 0) {
            const value = options[0].prompt || options[0].prompt_title
            setRequireQS(value ? `${value}:` : '')
            setAIOptionsSelect(value)
          }
        }
        break
      default:
        break
    }
  }, [renderNum])
  //#region ai评分
  const [targetDate, setTargetDate] = useState<number>()
  const [countdown] = useCountDown({
    targetDate,
  })
  useEffect(() => {
    if (!execute) return
    switch (info.type) {
      case AIChatQSDataTypeEnum.TOOL_USE_REVIEW_REQUIRE:
        {
          const data = info.data
          if (data?.aiReview?.seconds) {
            setTargetDate(Date.now() + data.aiReview.seconds * 1000)
          }
        }
        break
      default:
        break
    }
  }, [renderNum, execute])
  //#endregion
  const reviewTitle = useCreation(() => {
    const subTitle = countdown ? (
      <>
        <span className={styles['ai-countdown']}>{Math.round(countdown / 1000)}s</span>
        <span>{t('AIReActChatReview.autoExecuteSuffix')}</span>
      </>
    ) : (
      <></>
    )
    let title = t('AIReActChatReview.error')
    switch (info.type) {
      case 'tool_use_review_require':
        title = t('AIReActChatReview.toolCall')
        break
      case 'require_user_interactive':
        title = t(manual && 'tool' in info.data ? 'AIReActChatReview.toolCall' : 'AIReActChatReview.userPrompt')
        break
      case 'plan_review_require':
      case 'detached_plan_require':
        title = t('AIReActChatReview.planReview')
        break
      case 'task_review_require':
        title = t('AIReActChatReview.taskReview')
        break
      case 'exec_aiforge_review_require':
        title = t('AIReActChatReview.startApp')
        break
      default:
        break
    }
    return { title: <span>{title}</span>, subTitle }
  }, [countdown, i18nRefresh])
  const toolReview = useCreation(() => {
    if (info.type !== 'tool_use_review_require' && !(manual && 'tool' in info.data)) return null

    const { tool, tool_description, reason, params } = info.data as AIAgentGrpcApi.ToolUseReviewRequire
    let paramsValue = '-'
    try {
      paramsValue = params ? JSON.stringify(params, null, 2) : '-'
    } catch (error) {}

    return (
      <div className={styles['review-task-tool-data']}>
        <div className={styles['task-tool-info']}>
          <div className={styles['info-title-row']}>
            <div className={styles['info-title']}>{tool || '-'}</div>
            {!!tool_description && (
              <Tooltip title={tool_description}>
                <YakitButton
                  type="text2"
                  icon={<OutlineQuestionmarkcircleIcon className={styles['tool-description-help-icon']} />}
                />
              </Tooltip>
            )}
          </div>
          <div className={styles['info-description']}>{reason || '-'}</div>
        </div>

        <div className={styles['tool-params']}>
          <div className={styles['params-title']}>
            <SolidVariableIcon /> {t('AIReActChatReview.params')}
          </div>
          <div className={styles['params-content']}>{paramsValue}</div>
        </div>
      </div>
    )
  }, [renderNum, i18nRefresh])
  const forgeReview = useCreation(() => {
    if (info.type !== 'exec_aiforge_review_require') return null
    const data = info.data as AIAgentGrpcApi.ExecForgeReview
    return <ForgeReviewForm ref={forgeReviewFormRef} editable={!forgeOption} {...data} />
  }, [renderNum, forgeOption])
  const aiRequireReview = useCreation(() => {
    if (info.type === 'require_user_interactive') {
      const { prompt } = info.data as AIAgentGrpcApi.AIReviewRequire
      return prompt ? <div className={styles['ai-require-ask']}>{prompt}</div> : null
    }
    return null
  }, [renderNum])

  const taskReview = useCreation(() => {
    if (info.type === 'task_review_require') {
      const data = info.data as AIAgentGrpcApi.TaskReviewRequire
      const { task, short_summary, long_summary } = data
      return (
        <div className={styles['review-task-tool-data']}>
          <div className={styles['task-tool-info']}>
            <div className={styles['info-title']}>{task?.name || ''}</div>
            <div className={styles['info-description']}>{task?.goal || ''}</div>
          </div>

          <div className={styles['task-summary']}>
            <div className={styles['summary-header']}>
              <SolidAnnotationIcon /> Summary
            </div>
            <div className={styles['summary-content']}>{short_summary}</div>
            <div className={styles['summary-detail']}>
              <YakitPopover
                overlayClassName={styles['task-review-summary-popover']}
                content={
                  <div className={styles['task-long-summary']}>
                    <div className={styles['summary-header']}>
                      <SolidAnnotationIcon /> Summary
                    </div>
                    <div className={styles['summary-content']}>{long_summary}</div>
                  </div>
                }
              >
                <div className={styles['detail-style']}>{t('AIReActChatReview.details')}</div>
              </YakitPopover>
            </div>
          </div>
        </div>
      )
    }
    return null
  }, [renderNum, i18nRefresh])
  const planReview = useCreation(() => {
    if (reviewTrees.length > 0) {
      const list = reviewTreeOption ? reviewTrees : initReviewTreesRef.current
      return (
        <AIPlanReviewTree
          defaultList={initReviewTreesRef.current}
          list={list}
          setList={setReviewTrees}
          editable={!!reviewTreeOption}
          planReviewTreeKeywordsMap={planReviewTreeKeywordsMap || new Map()}
          currentPlansId={currentPlansId}
        />
      )
    }
    return null
  }, [reviewTrees, reviewTreeOption, planReviewTreeKeywordsMap, currentPlansId])

  // #region 审阅选项-plan|task|tool相关逻辑
  const [editShow, setEditShow] = useState(false)
  const editInfo = useRef<AIAgentGrpcApi.ReviewSelector>()
  const [reviewQS, setReviewQS] = useState('')

  const handleCallbackEdit = useMemoizedFn((cb: boolean) => {
    if (cb && editInfo.current) {
      const { value, allow_extra_prompt } = editInfo.current
      const jsonInput: Record<string, string> = { suggestion: value }
      if (allow_extra_prompt && reviewQS) jsonInput.extra_prompt = reviewQS
      if (!onSendAIByValue(JSON.stringify(jsonInput), value)) return
    }
    editInfo.current = undefined
    setReviewQS('')
    setEditShow(false)
  })

  const executeDetachedPlan = useMemoizedFn(() => {
    if (!isCurrentReview()) return
    const detachedReview = info.data as AIAgentGrpcApi.DetachedPlanRequire
    const syncPayload: { coordinator_id: string; plans?: AIAgentGrpcApi.DetachedPlan } = {
      coordinator_id: detachedReview.coordinator_id,
    }
    const isTreeEdited = !isEqual(reviewTrees, initReviewTreesRef.current)
    if (isTreeEdited) {
      const [rootTask] = reviewListToTrees(reviewTrees)
      if (rootTask) {
        syncPayload.plans = {
          ...detachedReview.plans,
          root_task: rootTask as AIAgentGrpcApi.PlanTask,
        }
      }
    }
    const params: AIInputEvent = {
      IsSyncMessage: true,
      SyncType: AIInputEventSyncTypeEnum.SYNC_EXECUTE_DETACHED_PLAN,
      SyncID: randomString(8),
      SyncJsonInput: JSON.stringify(syncPayload),
    }
    globalSessionEngine.closeChatReview(sessionId, info.id)
    onSend({ token: sessionId, type: '', params })
    pendingDetachedPlanSubmitRef.current = false
  })

  const submitDetachedPlan = useMemoizedFn(() => {
    const taskId = store.getState().currentChatStatus.questionID
    if (taskStatusRunning && taskId) {
      pendingDetachedPlanSubmitRef.current = true
      store.getState().updateState({
        cancelChatLoading: true,
      })
      const params: AIInputEvent = {
        IsSyncMessage: true,
        SyncType: AIInputEventSyncTypeEnum.SYNC_TYPE_REACT_CANCEL_TASK,
        SyncID: randomString(8),
        SyncJsonInput: JSON.stringify({ task_id: taskId }),
      }
      onSend({ token: sessionId, type: '', params })
      return
    }
    executeDetachedPlan()
  })

  useUpdateEffect(() => {
    if (!taskStatusRunning && pendingDetachedPlanSubmitRef.current) {
      executeDetachedPlan()
    }
  }, [taskStatusRunning])

  const canContinue = () =>
    getSelectors().some((item) => item.value === 'continue' && (!manual || !item.allow_extra_prompt))
  const isContinue = canContinue()
  const handleContinue = useMemoizedFn(() => {
    if (!isCurrentReview() || !canContinue() || editShow) return
    if (info.type === AIChatQSDataTypeEnum.DETACHED_PLAN_REQUIRE) {
      submitDetachedPlan()
      return
    }
    onSendAIByValue(JSON.stringify({ suggestion: 'continue' }), 'continue')
  })
  const noAIOptionsList = useCreation(() => {
    const allowShowInput: AIAgentGrpcApi.ReviewSelector[] = []
    const showButton: AIAgentGrpcApi.ReviewSelector[] = []
    if (
      [
        'tool_use_review_require',
        'plan_review_require',
        'detached_plan_require',
        'task_review_require',
        'exec_aiforge_review_require',
      ].includes(info.type) ||
      manual
    ) {
      selectors
        ?.filter((item) => item.value !== 'continue' || (manual && item.allow_extra_prompt))
        ?.forEach((el) => {
          if (el.allow_extra_prompt) {
            allowShowInput.push(el)
          } else {
            showButton.push(el)
          }
        })
    }
    return { allowShowInput, showButton }
  }, [renderNum])

  const noAIOptionsAllowShowInput = useCreation(() => {
    return (
      !!noAIOptionsList.allowShowInput.length && (
        <div className={styles['review-selectors-wrapper']}>
          {noAIOptionsList.allowShowInput.map((el) => {
            return (
              <YakitButton key={el.value} type="outline2" onClick={() => handleShowEdit(el)} radius={true}>
                {el.prompt || el.value}
              </YakitButton>
            )
          })}
        </div>
      )
    )
  }, [noAIOptionsList.allowShowInput])
  const handleShowEdit = useMemoizedFn((item: AIAgentGrpcApi.ReviewSelector) => {
    if (!isCurrentReview() || !getSelectors().includes(item)) return
    switch (item.value) {
      case 'freedom-review':
        setReviewTreeOption(item)
        break
      case 'input_params':
        setForgeOption(item)
        break
      case 'close':
        globalSessionEngine.closeChatReview(sessionId, info.id)
        break
      default:
        if (editShow) return
        if (!item.allow_extra_prompt) {
          const jsonInput: Record<string, string> = { suggestion: item.value }
          onSendAIByValue(JSON.stringify(jsonInput), item.value)
          return
        }
        editInfo.current = cloneDeep(item)
        setEditShow(true)
        break
    }
  })
  // #endregion

  // #region 审阅选项-AI交互用户相关逻辑
  const [requireLoading, setRequireLoading] = useState(false)
  const [requireQS, setRequireQS] = useState('')
  const [aiOptionsSelect, setAIOptionsSelect] = useState<string>()

  const isRequireQS = useCreation(() => {
    return !!(requireQS && requireQS.trim())
  }, [requireQS])

  const handleAIRequireQSSend = useMemoizedFn(() => {
    if (!isRequireQS) {
      yakitNotify('error', t('AIReActChatReview.enterDetails'))
      return
    }
    setRequireLoading(true)
    if (!handleAIRequireOpSend(requireQS)) {
      setRequireLoading(false)
      return
    }
    setTimeout(() => {
      setRequireLoading(false)
      setRequireQS('')
    }, 300)
  })
  const handleAIRequireOpSend = useMemoizedFn((qs: string) => {
    const jsonInput: Record<string, string> = { suggestion: qs }
    return onSendAIByValue(JSON.stringify(jsonInput), aiOptionsSelect)
  })
  /**审阅模式提交树,type: plan_review_require */
  const handleSubmitReviewTree = useMemoizedFn(() => {
    if (!reviewTreeOption) return

    const tree = reviewListToTrees(reviewTrees)
    const jsonInput = {
      suggestion: reviewTreeOption.value,
      'reviewed-task-tree': tree[0],
    }
    onSendAIByValue(JSON.stringify(jsonInput), reviewTreeOption.value)
  })
  /**智能应用用户自己修改ai得提交 */
  const handleSubmitForge = useMemoizedFn(() => {
    if (forgeOption) {
      forgeReviewFormRef.current
        .validateFields()
        .then((value) => {
          const jsonInput = {
            suggestion: forgeOption.value,
            params: value,
          }
          onSendAIByValue(JSON.stringify(jsonInput), forgeOption.value)
        })
        .catch(() => {})
    }
  })
  const aiOptionsLength = useCreation(() => {
    if (info.type !== 'require_user_interactive') return 0

    try {
      const { options } = info.data as AIAgentGrpcApi.AIReviewRequire
      if (!options || options.length === 0) return 0
      return options.length
    } catch (error) {
      return 0
    }
  }, [renderNum])
  const onSetAIOptionsSelect = useMemoizedFn((value?: string) => {
    setAIOptionsSelect(value)
    setRequireQS(value ? `${value}:` : '')
  })
  const aiOptions = useCreation(() => {
    if (info.type !== 'require_user_interactive' || manual) {
      return null
    }
    const { options } = info.data as AIAgentGrpcApi.AIReviewRequire
    return (
      <>
        <div className={styles['ai-require-btns-wrapper']}>
          {(options || []).map((ele) => {
            const isHover = aiOptionsSelect === (ele.prompt || ele.prompt_title)
            return (
              <YakitButton
                key={ele.prompt || ele.prompt_title}
                type="outline2"
                onClick={() => onSetAIOptionsSelect(ele.prompt || ele.prompt_title)}
                isHover={isHover}
                radius={true}
                style={{ overflow: 'hidden' }}
              >
                <span className="content-ellipsis"> {ele.prompt || ele.prompt_title}</span>
              </YakitButton>
            )
          })}
        </div>
        <div className={styles['ai-require-input']}>
          <Input.TextArea
            bordered={false}
            placeholder={t('AIReActChatReview.tellMeMore')}
            autoSize={{ minRows: 4, maxRows: 4 }}
            value={requireQS}
            onChange={(e) => setRequireQS(e.target.value)}
          />
        </div>
      </>
    )
  }, [renderNum, requireQS, aiOptionsSelect, i18nRefresh])
  //#endregion
  const onSendAIByValue = useMemoizedFn((value: string, optionValue?: string) => {
    if (!isCurrentReview()) return
    const params: AIInputEvent = {
      IsInteractiveMessage: true,
      InteractiveId: (info.data as AIReviewType).id,
      InteractiveJSONInput: value,
    }
    if (!onSend({ token: sessionId, type: chatType, params, optionValue })) {
      yakitNotify('warning', t('ChatSessionNotify.reviewMissing'))
      return false
    }
    return true
  })
  const footerNode = useCreation(() => {
    const renderFooterRightExtra = () => {
      // forge和play不会同时存在
      if (reviewTreeOption) {
        return (
          <>
            <YakitButton type="outline2" onClick={() => setReviewTreeOption(undefined)}>
              {t('YakitButton.cancel')}
            </YakitButton>
            <YakitButton type="primary" onClick={handleSubmitReviewTree}>
              {t('YakitButton.submitted')}
            </YakitButton>
          </>
        )
      }
      if (forgeOption) {
        return (
          <>
            <YakitButton type="outline2" onClick={() => setForgeOption(undefined)}>
              {t('YakitButton.cancel')}
            </YakitButton>
            <YakitButton type="primary" onClick={handleSubmitForge}>
              {t('AIReActChatReview.submitForm')}
            </YakitButton>
          </>
        )
      }
      return (
        <>
          {!!noAIOptionsList.showButton.length && (
            <div className={styles['review-selectors-showButton-wrapper']}>
              {noAIOptionsList.showButton.map((el) => {
                return (
                  <YakitButton key={el.value} type="outline2" onClick={() => handleShowEdit(el)}>
                    {el.prompt || el.value}
                  </YakitButton>
                )
              })}
            </div>
          )}
          {isContinue && (
            <button className={styles['continue-btn']} onClick={handleContinue}>
              {t('YakitButton.runNow')}
              <ColorsOutlineWarpIcon />
            </button>
          )}
        </>
      )
    }
    return (
      <div className={styles['btn-group']}>
        {(isContinue || manual) && !editShow && renderFooterRightExtra()}
        {info.type === 'require_user_interactive' && !manual && (
          <YakitButton disabled={!isRequireQS} loading={requireLoading} onClick={handleAIRequireQSSend}>
            {t('YakitButton.submitted')}
          </YakitButton>
        )}
      </div>
    )
  }, [
    isContinue,
    reviewTreeOption,
    forgeOption,
    aiOptionsLength,
    isRequireQS,
    requireLoading,
    noAIOptionsList.showButton,
    editShow,
    isContinue,
    manual,
    i18nRefresh,
  ])

  const reviewHeardExtra = useCreation(() => {
    let node: ReactNode = <></>
    switch (info.type) {
      case 'tool_use_review_require':
      case 'exec_aiforge_review_require':
        {
          /**NOTE 定义问题 */
          const toolReviewData = info.data as AIAgentGrpcApi.ToolUseReviewRequire
          if (toolReviewData.aiReview) {
            const { interactive_id, score, level } = toolReviewData.aiReview
            node = (
              <>
                {!!interactive_id && !score && !countdown && <div>{t('AIReActChatReview.evaluating')}</div>}
                {!!score && (
                  <div>
                    AI&nbsp;&nbsp;{t('AIReActChatReview.aiRiskScore')}&nbsp;&nbsp;
                    <span
                      className={classNames(styles['ai-countdown'], {
                        [styles['ai-score-low']]: level === 'low',
                        [styles['ai-score-middle']]: level === 'middle',
                        [styles['ai-score-high']]: level === 'high',
                      })}
                    >
                      {toolReviewData.aiReview.score || 0}
                    </span>
                  </div>
                )}
              </>
            )
          }
        }
        break

      default:
        break
    }
    return node
  }, [renderNum, countdown, i18nRefresh])

  return (
    <>
      <div
        className={classNames(
          styles['review-content'],
          {
            [styles['review-content-hidden']]: !expand,
          },
          className || '',
        )}
      >
        <div className={styles['review-header']}>
          <div className={styles['review-header-title']}>
            <div className={styles['title-style']}>
              <OutlineHandleColorsIcon className={styles['hand-colors-icon']} />
              {reviewTitle.title}
            </div>
            <div className={styles['sub-title-style']}>{reviewTitle.subTitle}</div>
          </div>
          <div className={styles['review-header-extra']}>{reviewHeardExtra}</div>
        </div>
        <div className={styles['review-container']}>
          <>
            <div className={styles['review-data']}>
              {planReview}
              {taskReview}
              {toolReview}
              {forgeReview}
              {aiRequireReview}
            </div>
            {!reviewTreeOption && (aiOptions || noAIOptionsAllowShowInput) ? (
              <div className={styles['reivew-options']}>
                {aiOptions}
                {!!noAIOptionsAllowShowInput &&
                  (editShow ? (
                    <div className={styles['review-input']}>
                      <Input.TextArea
                        bordered={false}
                        placeholder={editInfo.current?.prompt || t('YakitInput.please_enter')}
                        value={reviewQS}
                        autoSize={{ minRows: 4, maxRows: 4 }}
                        onChange={(e) => setReviewQS(e.target.value)}
                      />

                      <div className={styles['question-footer']}>
                        <div className={styles['extra-btns']}>
                          <YakitButton
                            className={styles['btn-style']}
                            type="outline2"
                            icon={<OutlineXIcon />}
                            onClick={() => handleCallbackEdit(false)}
                            radius={true}
                          />
                          <YakitButton
                            className={styles['btn-style']}
                            icon={<OutlineArrowrightIcon />}
                            onClick={() => handleCallbackEdit(true)}
                            radius={true}
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    noAIOptionsAllowShowInput
                  ))}
              </div>
            ) : null}
          </>
        </div>
        {isEmbedded && <div className={styles['review-footer']}>{footerNode}</div>}
      </div>
      {renderFooterExtra && renderFooterExtra(footerNode)}
    </>
  )
})

const handleFetchParams = (jsonValue: string) => {
  try {
    const parseValue = JSON.parse(jsonValue)
    if (Array.isArray(parseValue)) {
      return parseValue as YakParamProps[]
    } else {
      return handleFetchParams(parseValue as string)
    }
  } catch (error) {
    return []
  }
}
const ForgeReviewForm: React.FC<ForgeReviewFormProps> = React.memo(
  forwardRef((props, ref) => {
    const { forge_name, forge_verbose_name, forge_desc, forge_params, editable } = props
    const { t, i18n } = useI18nNamespaces(['aiAgent', 'yakitUi'])
    const [loading, setLoading] = useState<boolean>(false)
    const [forge, setForge] = useState<AIForge>()
    const [form] = Form.useForm()

    useImperativeHandle(
      ref,
      () => ({
        validateFields: form.validateFields,
      }),
      [form],
    )

    useEffect(() => {
      getGrpcGetAIForge()
    }, [forge_name])
    const getGrpcGetAIForge = useMemoizedFn(() => {
      setLoading(true)
      grpcGetAIForge({ ForgeName: forge_name })
        .then(setForge)
        .finally(() =>
          setTimeout(() => {
            setLoading(false)
          }, 200),
        )
    })
    const params: YakParamProps[] = useCreation(() => {
      if (!forge) return []
      const { ParamsUIConfig } = forge

      if (!ParamsUIConfig) {
        return [
          {
            Field: 'query',
            FieldVerbose: 'query',
            TypeVerbose: 'text',
            DefaultValue: forge_params['query'] || '',
            Help: '',
          },
        ]
      }
      try {
        const param: YakParamProps[] = handleFetchParams(ParamsUIConfig)
        return param
      } catch (error) {
        return []
      }
    }, [forge, forge_params])
    useEffect(() => {
      if (!params) return
      initRequiredFormValue()
    }, [params])
    const initRequiredFormValue = useMemoizedFn(() => {
      if (!params) return
      let initRequiredFormValue: CustomPluginExecuteFormValue = {}
      params.forEach((ele) => {
        const value = getValueByType(forge_params[ele.Field], ele.TypeVerbose)
        initRequiredFormValue = {
          ...initRequiredFormValue,
          [ele.Field]: value,
        }
      })
      if (!form) return
      form.resetFields()
      form.setFieldsValue({ ...initRequiredFormValue })
    })
    return (
      <YakitSpin spinning={loading} tip={t('YakitSpin.loading')}>
        <div className={styles['forge-wrapper']}>
          <div className={styles['forge-header']}>
            <div className={styles['name']}>
              {forge?.ForgeVerboseName || forge_verbose_name || forge?.ForgeName || forge_name}
            </div>
            <div className={styles['description']}>
              {t('AIReActChatReview.description')}:{forge?.Description || forge_desc}
            </div>
          </div>
          <div className={classNames(styles['forge-form-body'])}>
            {params?.length > 1 && (
              <div className={styles['forge-form-heard']}>
                <SolidVariableIcon />
                {t('AIReActChatReview.paramsGroup')}
              </div>
            )}
            <div
              className={classNames({
                [styles['forge-form-more']]: params?.length > 1,
              })}
            >
              <Form
                form={form}
                labelWrap={true}
                validateMessages={{
                  /* eslint-disable no-template-curly-in-string */
                  required: t('YakitForm.field_required_with_label', { label: '${label}' }),
                }}
                disabled={editable}
                layout="vertical"
              >
                {params && (
                  <ExecuteEnterNodeByPluginParams paramsList={params} pluginType={'yak'} isExecuting={false} />
                )}
              </Form>
            </div>
          </div>
        </div>
      </YakitSpin>
    )
  }),
)
