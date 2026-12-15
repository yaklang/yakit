import React, { useEffect, useRef, useState } from 'react'
import { Flex } from 'antd'
import { useMemoizedFn } from 'ahooks'
import { useStore } from 'zustand'
import classNames from 'classnames'
import { UserCircleOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { CeUserTokenQuota } from '@/components/CeUserMenu/CeUserTokenQuota'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitTag } from '@/components/yakitUI/YakitTag/YakitTag'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import AIMainModelTokens from '@/pages/ai-agent/aiChatContent/AIContextToken/AIMainModelTokens'
import ContextDetailPopover from '@/pages/ai-agent/aiChatContent/AIContextToken/ContextDetailPopover'
import { NetWorkApi } from '@/services/fetch'
import type { API } from '@/services/swagger/resposeType'
import { useStore as useUserStore } from '@/store'
import { isCommunityEdition } from '@/utils/envfile'
import emiter from '@/utils/eventBus/eventBus'
import type { AIAgentGrpcApi } from '../../hooks/grpcApi'
import { useCurrentStore } from '../../hooks/useCurrentDataBySession'
import useCurrentSessionId from '../../hooks/useCurrentSessionId'
import {
  isSessionSnapshotClockActive,
  useSessionSnapshotExecutionDuration,
} from '../../hooks/useSessionSnapshotExecutionDuration'
import { AIContextCollapse } from '../AIContextCollapse/AIContextCollapse'
import { AIContextOutput } from '../AIContextOutput/AIContextOutput'
import { AIContextResourceStats } from '../AIContextResourceStats/AIContextResourceStats'
import type { AILoadedResourceKey } from '../type'
import panelStyles from '../AIRightPanel.module.scss'
import styles from './AIContextSummaries.module.scss'

const PLACEHOLDER = '—'

export interface AIContextSummariesProps {
  executionData?: AIAgentGrpcApi.SessionSnapshot['execution']
  outputExecution?: AIAgentGrpcApi.SessionSnapshot['execution']
  onOpenAIFiles: () => void
  onOpenResource: (key: AILoadedResourceKey) => void
}

const shownApiKeyDetail = (res?: API.ApiKeysResponse): API.ApiKeyDetail | undefined => {
  const detail = res?.data
  if (!detail) return undefined
  const keys = detail.apiKey
  if (!Array.isArray(keys) || keys.length === 0) return undefined
  return detail
}

/** 网络失败返回 null；成功但无 body 返回 undefined，空列表才会继续建 key */
const fetchCommunityApiKeys = async (): Promise<API.ApiKeysResponse | null | undefined> => {
  let failed = false
  let res: API.ApiKeysResponse | undefined
  try {
    res = await NetWorkApi<API.ApiKeysRequest, API.ApiKeysResponse>({
      method: 'post',
      url: 'apikeys',
      data: { page: 1, pageSize: 5 },
    })
  } catch {
    failed = true
  }
  if (failed) return null
  return res
}

const createCommunityApiKey = async (): Promise<API.ActionSucceeded | undefined> => {
  let failed = false
  let created: API.ActionSucceeded | undefined
  try {
    created = await NetWorkApi<null, API.ActionSucceeded>({
      method: 'post',
      url: 'apikey',
    })
  } catch {
    failed = true
  }
  if (failed) return undefined
  return created
}

const DataCards: React.FC<{ executionData?: AIAgentGrpcApi.SessionSnapshot['execution'] }> = React.memo(
  ({ executionData }) => {
    const { t } = useI18nNamespaces(['aiAgent', 'layout'])
    const { userInfo } = useUserStore()
    const isLogin = !!userInfo.isLogin
    const store = useCurrentStore()
    const currentRound = useStore(store, (state) => state.sessionSnapshot?.current_round)
    const waitingReview = useStore(store, (state) => !!state.currentReviewDetail?.token)
    const execute = useStore(store, (state) => state.execute)
    const pendingReply = useStore(store, (state) => state.pendingReply)
    const chatStatus = useStore(store, (state) => state.currentChatStatus?.status)
    const [apiKeys, setApiKeys] = useState<API.ApiKeyDetail>()
    // 已展示过的额度：刷新为空/失败时保留，避免 CeUserTokenQuota 卸载闪烁
    const apiKeysRef = useRef<API.ApiKeyDetail>()
    useEffect(() => {
      apiKeysRef.current = apiKeys
    }, [apiKeys])

    useEffect(() => {
      if (!isLogin || !isCommunityEdition()) {
        apiKeysRef.current = undefined
        setApiKeys(undefined)
        return
      }
      let cancelled = false
      // 轮询可能重叠：只采纳最新一次请求的结果，避免慢响应覆盖新余额
      let requestId = 0
      const applyApiKeys = (id: number, res?: API.ApiKeysResponse) => {
        if (cancelled || id !== requestId) return
        const shown = shownApiKeyDetail(res)
        if (shown) setApiKeys(shown)
        // 空列表不 set undefined：保留上次展示
      }
      /** 与 useUserMenu 一致：新 CE 账号可能尚无 key，创建后再回拉，避免配额区一直空白 */
      const ensureApiKeys = async () => {
        requestId = requestId + 1
        const id = requestId
        const res = await fetchCommunityApiKeys()
        if (cancelled || id !== requestId || res === null) return
        const shown = shownApiKeyDetail(res)
        if (shown) {
          setApiKeys(shown)
          return
        }
        // 已有展示数据时不卸载、不重复建 key；仅首次无 key 才创建
        if (apiKeysRef.current) return
        const created = await createCommunityApiKey()
        if (cancelled || id !== requestId || !created?.ok) return
        const again = await fetchCommunityApiKeys()
        if (again === null) return
        applyApiKeys(id, again)
      }
      /** 轮询只刷新，不再创建，避免执行中每 10s 重复建 key */
      const refreshApiKeys = () => {
        requestId = requestId + 1
        const id = requestId
        fetchCommunityApiKeys().then((res) => {
          if (res === null) return
          applyApiKeys(id, res)
        })
      }
      ensureApiKeys()
      // 兑换/充值成功后立即刷新（含 idle，不依赖轮询）
      const onRefreshCommunityApiKeys = () => {
        refreshApiKeys()
      }
      emiter.on('onRefreshCommunityApiKeys', onRefreshCommunityApiKeys)
      // 执行中每 10 秒刷新配额，结束后停止轮询
      if (!execute) {
        return () => {
          cancelled = true
          emiter.off('onRefreshCommunityApiKeys', onRefreshCommunityApiKeys)
        }
      }
      const timer = window.setInterval(refreshApiKeys, 10_000)
      return () => {
        cancelled = true
        window.clearInterval(timer)
        emiter.off('onRefreshCommunityApiKeys', onRefreshCommunityApiKeys)
      }
    }, [isLogin, execute])

    const onLoginClick = useMemoizedFn(() => {
      emiter.emit('onOpenLogin', '')
    })

    const onRechargeClick = useMemoizedFn(() => {
      emiter.emit('onOpenRecharge', '')
    })

    const onOpenStatisticsClick = useMemoizedFn(() => {
      emiter.emit('onOpenUsageStatistics', '')
    })

    const sessionId = useCurrentSessionId()
    const questionID = useStore(store, (state) => state.currentChatStatus.questionID)
    const runtimeStatus = waitingReview
      ? 'review'
      : isSessionSnapshotClockActive({ execute, pendingReply, chatStatus })
        ? 'running'
        : undefined
    const executionDuration = useSessionSnapshotExecutionDuration(
      executionData,
      {
        empty: PLACEHOLDER,
        running: t('AIRightPanel.running'),
      },
      `${sessionId}:${questionID}:${executionData?.started_at ?? ''}:${executionData?.execution_seconds ?? ''}`,
      isSessionSnapshotClockActive({ execute, pendingReply, chatStatus }),
    )

    return (
      <AIContextCollapse
        title={t('AIRightPanel.runtimeData')}
        extra={<ContextDetailPopover buttonProps={{ size: 'small', className: styles['view-detail'] }} />}
      >
        <Flex vertical gap={4}>
          <Flex vertical className={panelStyles['runtime-summary']}>
            <Flex align="center" justify="space-between" gap={8} className={panelStyles['runtime-summary-head']}>
              <span className={panelStyles['runtime-summary-title']}>
                {runtimeStatus ? (
                  <span
                    className={classNames(
                      panelStyles['runtime-summary-dot'],
                      panelStyles[`runtime-summary-dot-${runtimeStatus}`],
                    )}
                  />
                ) : null}
                {t('AIRightPanel.totalDuration')}
              </span>
              <Flex align="center" gap={8} className={panelStyles['runtime-summary-aside']}>
                <span className={panelStyles['runtime-summary-duration']}>{executionDuration ?? PLACEHOLDER}</span>
                {runtimeStatus ? (
                  <YakitTag
                    size="small"
                    color={runtimeStatus === 'review' ? 'yellow' : 'green'}
                    fullRadius
                    className={panelStyles['runtime-summary-tag']}
                  >
                    {t(runtimeStatus === 'review' ? 'AIRightPanel.waitingReview' : 'AIRightPanel.runtimeRunning')}
                  </YakitTag>
                ) : null}
              </Flex>
            </Flex>
            <Flex gap={8}>
              <div className={panelStyles['runtime-metric']}>
                <span className={panelStyles['runtime-metric-label']}>{t('AIRightPanel.currentRound')}</span>
                <span className={panelStyles['runtime-metric-value']}>{currentRound ?? PLACEHOLDER}</span>
              </div>
              <div className={panelStyles['runtime-metric']}>
                <span className={panelStyles['runtime-metric-label']}>{t('AIRightPanel.roundSteps')}</span>
                <span className={panelStyles['runtime-metric-value']}>{executionData?.execution_rounds ?? 0}</span>
              </div>
            </Flex>
          </Flex>
          <div className={panelStyles['main-model-token']}>
            <AIMainModelTokens className={panelStyles['main-model-token-content']} />
            {/* CE 专属额度/登录入口；非社区版不展示，与拉取逻辑一致 */}
            {isCommunityEdition() ? (
              isLogin ? (
                apiKeys ? (
                  <CeUserTokenQuota
                    apiKeys={apiKeys}
                    className={panelStyles['main-model-token-quota']}
                    onClick={onOpenStatisticsClick}
                    onRecharge={onRechargeClick}
                  />
                ) : null
              ) : (
                <div className={panelStyles['main-model-token-login']}>
                  <YakitButton
                    type="text"
                    icon={<UserCircleOutlined />}
                    aria-label={t('AIRightPanel.loginToViewBalance')}
                    onClick={onLoginClick}
                  >
                    {t('AIRightPanel.loginToViewBalance')}
                  </YakitButton>
                </div>
              )
            ) : null}
          </div>
        </Flex>
      </AIContextCollapse>
    )
  },
)

/** 运行数据 / 本次产出 / 已加载资源：高度随内容，面板空间不够时本区域滚动 */
export const AIContextSummaries: React.FC<AIContextSummariesProps> = React.memo(
  ({ executionData, outputExecution, onOpenAIFiles, onOpenResource }) => (
    <div className={styles.summaries} data-testid="ai-context-summaries">
      <DataCards executionData={executionData} />
      <AIContextOutput executionData={outputExecution} onOpenAIFiles={onOpenAIFiles} />
      <AIContextResourceStats onOpenResource={onOpenResource} />
    </div>
  ),
)
