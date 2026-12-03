import type React from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMemoizedFn, useThrottleFn, useUpdateEffect } from 'ahooks'
import type { API } from '@/services/swagger/resposeType'
import styles from './MessageCenter.module.scss'
import { failed, yakitNotify } from '@/utils/notification'
import classNames from 'classnames'
import { YakitButton } from '../yakitUI/YakitButton/YakitButton'
import { Resizable } from 're-resizable'
import YakitTabs from '../yakitUI/YakitTabs/YakitTabs'
import { formatTimestampJudge } from '@/utils/timeUtil'
import { AuthorImg } from '@/pages/plugins/funcTemplate'
import {
  apiFetchMessageClear,
  apiFetchMessageRead,
  apiFetchQueryMessage,
  apiFetchQueryWebMessage,
  apiFetchWebMessageClear,
  apiFetchWebMessageRead,
  type MessageQueryDataProps,
} from './utils'
import { useEETaskNotificationHook } from './useEETaskNotificationHook'
import emiter from '@/utils/eventBus/eventBus'
import { RollingLoadList } from '../RollingLoadList/RollingLoadList'
import { type PluginHubPageInfoProps } from '@/store/pageInfo'
import { YakitRoute } from '@/enums/yakitRoute'
import { pluginSupplementJSONConvertToData } from '@/pages/pluginEditor/utils/convert'
import { apiGetNotepadDetail } from '@/pages/notepadManage/notepadManage/utils'
import { useGoEditNotepad } from '@/pages/notepadManage/hook/useGoEditNotepad'
import { JSONParseLog } from '@/utils/tool'
import { isEnpriTrace } from '@/utils/envfile'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { YakitHint } from '../yakitUI/YakitHint/YakitHint'
import moment from 'moment'
import { XSolid } from '@yakit-libs/yakit-ui-icons/solid'
import { YakitRadioButtons } from '../yakitUI/YakitRadioButtons/YakitRadioButtons'
import { WebMessageSyncButton } from './WebMessageSyncButton'
import { useStore } from '@/store'

const MESSAGE_PAGE_LIMIT = 20

type MessageChannel = 'web' | 'plugin'

export interface MessageItemProps {
  onClose: () => void
  data: API.MessageLogDetail
  onRedTaskItem: (data: API.MessageLogDetail) => void
  isEllipsis?: boolean
  removeItem?: (data: API.MessageLogDetail) => void
  /** Web 端通知走 /web/info，插件走 /message/log */
  useWebApi?: boolean
  /** 异步已读请求返回时，确认消息仍属于当前账号与通道 */
  isResponseCurrent?: () => boolean
}

export const MessageItem: React.FC<MessageItemProps> = (props) => {
  const { onClose, data, isEllipsis, onRedTaskItem, removeItem, useWebApi, isResponseCurrent } = props
  const { t, i18nRefresh } = useI18nNamespaces(['yakitUi', 'components'])
  const { goEditNotepad } = useGoEditNotepad()
  const getDescription = useMemo(() => {
    switch (data.upPluginType) {
      case 'delete':
        return (
          <>
            <span className={classNames(styles['tag'], styles['delete'])}>{t('YakitButton.delete')}</span>
            <span
              className={classNames(styles['text'], {
                'yakit-single-line-ellipsis': isEllipsis,
              })}
            >
              {t('MessageCenter.yourPlugin', { scriptName: data.scriptName })}
            </span>
          </>
        )
      case 'update':
        return (
          <>
            <span className={classNames(styles['tag'], styles['merge'])}>{t('YakitButton.modify')}</span>
            <span
              className={classNames(styles['text'], {
                'yakit-single-line-ellipsis': isEllipsis,
              })}
            >
              {t('MessageCenter.yourPlugin', { scriptName: data.scriptName })}
            </span>
          </>
        )
      case 'check':
        if (data.status === 0) {
          return (
            <>
              <span className={classNames(styles['tag'], styles['merge'])}>{t('MessageCenter.applyModify')}</span>
              <span
                className={classNames(styles['text'], {
                  'yakit-single-line-ellipsis': isEllipsis,
                })}
              >
                {t('MessageCenter.yourPlugin', { scriptName: data.scriptName })}
              </span>
            </>
          )
        } else if (data.status === 1) {
          return (
            <>
              <span className={classNames(styles['tag'], styles['check'])}>{t('MessageCenter.approved')}</span>
              <span
                className={classNames(styles['text'], {
                  'yakit-single-line-ellipsis': isEllipsis,
                })}
              >
                {t('MessageCenter.yourPlugin', { scriptName: data.scriptName })}
              </span>
            </>
          )
        } else {
          return (
            <>
              <span className={classNames(styles['tag'], styles['delete'])}>{t('MessageCenter.rejected')}</span>
              <span
                className={classNames(styles['text'], {
                  'yakit-single-line-ellipsis': isEllipsis,
                })}
              >
                {t('MessageCenter.yourPlugin', { scriptName: data.scriptName })}
              </span>
            </>
          )
        }

      case 'applyMerge':
        return (
          <>
            <span className={classNames(styles['tag'], styles['merge'])}>{t('MessageCenter.applyModify')}</span>
            <span
              className={classNames(styles['text'], {
                'yakit-single-line-ellipsis': isEllipsis,
              })}
            >
              {t('MessageCenter.yourPluginReview', { scriptName: data.scriptName })}
            </span>
          </>
        )
      case 'comment':
        return (
          <>
            <span className={classNames(styles['tag'], styles['merge'])}>{t('MessageCenter.comment')}</span>
            <span
              className={classNames(styles['text'], {
                'yakit-single-line-ellipsis': isEllipsis,
              })}
            >
              {t('MessageCenter.yourPlugin', { scriptName: data.scriptName })}
            </span>
          </>
        )
      case 'merge':
        if (data.status === 1) {
          return (
            <>
              <span className={classNames(styles['tag'], styles['check'])}>{t('MessageCenter.mergeApproved')}</span>
              <span
                className={classNames(styles['text'], {
                  'yakit-single-line-ellipsis': isEllipsis,
                })}
              >
                {t('MessageCenter.yourPlugin', { scriptName: data.scriptName })}
              </span>
            </>
          )
        } else {
          return (
            <>
              <span className={classNames(styles['tag'], styles['delete'])}>{t('MessageCenter.mergeRejected')}</span>
              <span
                className={classNames(styles['text'], {
                  'yakit-single-line-ellipsis': isEllipsis,
                })}
              >
                {t('MessageCenter.yourPlugin', { scriptName: data.scriptName })}
              </span>
            </>
          )
        }
      case 'replyComment':
        return (
          <>
            <span className={classNames(styles['tag'], styles['merge'])}>{t('MessageCenter.replied')}</span>
            <span
              className={classNames(styles['text'], {
                'yakit-single-line-ellipsis': isEllipsis,
              })}
            >
              {t('MessageCenter.yourComment')}
            </span>
          </>
        )
      case 'deleteComment': {
        const { text, imgs } = pluginSupplementJSONConvertToData(data.description) || {}
        return (
          <>
            <span className={classNames(styles['tag'], styles['delete'])}>{t('MessageCenter.deleted')}</span>
            <span
              className={classNames(styles['text'], {
                'yakit-single-line-ellipsis': isEllipsis,
              })}
            >
              {t('MessageCenter.yourCommentWithText', { text: String(text || '') })}
              {imgs && imgs.length > 0 && t('MessageCenter.imageCount', { count: imgs.length })}
            </span>
          </>
        )
      }
      case 'notepad':
        return (
          <span
            className={classNames(styles['text'], {
              'yakit-single-line-ellipsis': isEllipsis,
            })}
          >
            {data.description}
          </span>
        )
      case 'notepadEit':
        return (
          <span
            className={classNames(styles['text'], {
              'yakit-single-line-ellipsis': isEllipsis,
            })}
          >
            {t('MessageCenter.atYou', {
              user: String(data.handlerUserName || ''),
              title: String(data.notepadTitle || ''),
            })}
          </span>
        )
      case 'task': {
        const { status, created_at, updated_at, description, taskName } = data
        if (status === 1) {
          return (
            <>
              <span className={classNames(styles['tag'], styles['merge'])}>{t('MessageCenter.newTask')}</span>
              <span
                className={classNames(styles['text'], {
                  'yakit-single-line-ellipsis': isEllipsis,
                })}
              >
                {t('MessageCenter.taskName', { taskName: String(taskName || '') })}；
                {t('MessageCenter.issueTime', { time: moment.unix(created_at).format('YYYY-MM-DD HH:mm') })}；
                {description && t('MessageCenter.taskDescription', { description: String(description || '') })}
              </span>
            </>
          )
        } else if (status === 2) {
          return (
            <>
              <span className={classNames(styles['tag'], styles['merge'])}>{t('MessageCenter.endTask')}</span>
              <span
                className={classNames(styles['text'], {
                  'yakit-single-line-ellipsis': isEllipsis,
                })}
              >
                {t('MessageCenter.taskName', { taskName: String(taskName || '') })}；
                {t('MessageCenter.endTime', { time: moment.unix(updated_at).format('YYYY-MM-DD HH:mm') })}；
              </span>
            </>
          )
        } else if (status === 3) {
          return (
            <>
              <span className={classNames(styles['tag'], styles['merge'])}>{t('MessageCenter.taskCanceled')}</span>
              <span
                className={classNames(styles['text'], {
                  'yakit-single-line-ellipsis': isEllipsis,
                })}
              >
                {t('MessageCenter.taskName', { taskName: String(taskName || '') })}； {t('MessageCenter.canceledHint')}
              </span>
            </>
          )
        } else {
          return <span>{description || taskName || '-'}</span>
        }
      }
      case 'httpflowTagsUpdate':
        return (
          <span
            className={classNames(styles['text'], {
              'yakit-single-line-ellipsis': isEllipsis,
            })}
          >
            {t('MessageCenter.httpflowTagsUpdate', { user: String(data.handlerUserName || '') })}
          </span>
        )
      case 'httpflowTesterAssign':
        return (
          <span
            className={classNames(styles['text'], {
              'yakit-single-line-ellipsis': isEllipsis,
            })}
          >
            {t('MessageCenter.httpflowTesterAssign', { user: String(data.handlerUserName || '') })}
          </span>
        )
      case 'riskTagsUpdate':
        return (
          <span
            className={classNames(styles['text'], {
              'yakit-single-line-ellipsis': isEllipsis,
            })}
          >
            {t('MessageCenter.riskTagsUpdate', { user: String(data.handlerUserName || '') })}
          </span>
        )
      case 'riskTesterAssign':
        return (
          <span
            className={classNames(styles['text'], {
              'yakit-single-line-ellipsis': isEllipsis,
            })}
          >
            {t('MessageCenter.riskTesterAssign', { user: String(data.handlerUserName || '') })}
          </span>
        )
      default:
        return (
          <span
            className={classNames(styles['text'], {
              'yakit-single-line-ellipsis': isEllipsis,
            })}
          >
            {data.description || data.upPluginType || '-'}
          </span>
        )
    }
  }, [data, isEllipsis, i18nRefresh])

  const onItemClick = useMemoizedFn(() => {
    const { upPluginType, status } = data
    // 新任务需引入项目，结束任务需确认，均由任务流程完成后标记已读
    if (useWebApi && upPluginType === 'task' && (!data.hash || ![1, 2, 3].includes(status))) {
      failed(t('MessageCenter.incompleteTaskNotification'))
      return
    }
    if (useWebApi && upPluginType === 'task' && (status === 1 || status === 2)) {
      onRedTaskItem(data)
      return
    }
    const fetchRead = useWebApi ? apiFetchWebMessageRead : apiFetchMessageRead
    fetchRead({
      isAll: false,
      hash: data.hash,
    })
      .then(async (ok) => {
        if (ok && (!isResponseCurrent || isResponseCurrent())) {
          if (upPluginType === 'notepad' || upPluginType === 'notepadEit') {
            if (useWebApi) removeItem?.(data)
            if (!data.notepadHash) {
              yakitNotify('error', t('MessageCenter.notepadNotFound'))
              return
            }
            const res = await apiGetNotepadDetail(data.notepadHash)
            if (isResponseCurrent && !isResponseCurrent()) return
            goEditNotepad({ notepadHash: res.hash, title: res.title, domId: data.mentionId || '' })
            onClose()
            return
          }
          if (useWebApi) {
            removeItem && removeItem(data)
            return
          }
          switch (data.upPluginType) {
            // 跳转到插件仓库回收站
            case 'delete':
              emiter.emit(
                'openPage',
                JSON.stringify({
                  route: YakitRoute.Plugin_Hub,
                  params: { tabActive: 'recycle' } as PluginHubPageInfoProps,
                }),
              )
              break
            // 跳转到插件日志-审核
            case 'check':
              emiter.emit(
                'openPage',
                JSON.stringify({
                  route: YakitRoute.Plugin_Hub,
                  params: {
                    tabActive: 'online',
                    detailInfo: { uuid: data.uuid, name: data.scriptName, tabActive: 'log/check' },
                  } as PluginHubPageInfoProps,
                }),
              )
              break
            // 跳转到插件日志-修改
            case 'update':
            case 'applyMerge':
            case 'merge':
              emiter.emit(
                'openPage',
                JSON.stringify({
                  route: YakitRoute.Plugin_Hub,
                  params: {
                    tabActive: 'online',
                    detailInfo: { uuid: data.uuid, name: data.scriptName, tabActive: 'log/update' },
                  } as PluginHubPageInfoProps,
                }),
              )
              break
            // 跳转到插件日志-评论
            case 'comment':
            case 'replyComment':
            case 'deleteComment':
              emiter.emit(
                'openPage',
                JSON.stringify({
                  route: YakitRoute.Plugin_Hub,
                  params: {
                    tabActive: 'online',
                    detailInfo: { uuid: data.uuid, name: data.scriptName, tabActive: 'log/comment' },
                  } as PluginHubPageInfoProps,
                }),
              )
              break
            case 'task':
              // task任务已读不含操作
              removeItem && removeItem(data)
              break
            // 其余跳转到插件日志
            default:
              emiter.emit(
                'openPage',
                JSON.stringify({
                  route: YakitRoute.Plugin_Hub,
                  params: {
                    tabActive: 'online',
                    detailInfo: { uuid: data.uuid, name: data.scriptName },
                  } as PluginHubPageInfoProps,
                }),
              )
              break
          }
          // task任务类型不关闭消息中心 直接更新数据
          data.upPluginType !== 'task' && onClose()
        }
      })
      .catch((err) => {
        if (isResponseCurrent && !isResponseCurrent()) return
        failed(err)
      })
  })

  return (
    <div className={styles['message-item']} onClick={onItemClick}>
      <div className={styles['message-item-author']}>
        <AuthorImg src={data.handlerHeadImag} />
        {!data.isRead && (
          <div className={styles['dot']}>
            <div className={styles['circle']}></div>
          </div>
        )}
      </div>
      <div className={styles['message-item-main']}>
        <div className={styles['header']}>
          <div className={styles['user-name']}>{data.handlerUserName}</div>
          {data.handlerRole === 'admin' && <div className={styles['role']}>{t('MessageCenter.admin')}</div>}
          {data.handlerRole === 'auditor' && <div className={styles['role']}>{t('MessageCenter.auditor')}</div>}
          {data.handlerRole === 'trusted' && <div className={styles['role']}>{t('MessageCenter.trusted')}</div>}
          <div className={styles['split']}>·</div>
          <div className={styles['time']}>{formatTimestampJudge(data.created_at * 1000)}</div>
        </div>
        <div
          className={classNames(styles['content'], {
            [styles['content-ellipsis']]: isEllipsis,
          })}
        >
          {getDescription}
        </div>
      </div>
    </div>
  )
}

export interface MessageCenterModalProps {
  visible: boolean
  setVisible: (v: boolean) => void
  /** 打开时初始通道，由消息中心入口指定 */
  initialChannel?: MessageChannel
}
export const MessageCenterModal: React.FC<MessageCenterModalProps> = (props) => {
  const { visible, setVisible, initialChannel } = props
  const { t } = useI18nNamespaces(['yakitUi', 'components'])
  const { userInfo } = useStore()
  const accountKey =
    userInfo.isLogin && userInfo.token ? `${userInfo.platform ?? ''}:${userInfo.user_id ?? ''}:${userInfo.token}` : ''
  const showChannelTabs = isEnpriTrace()
  const [channel, setChannel] = useState<MessageChannel>(initialChannel || 'web')
  const isWebChannel = showChannelTabs && channel === 'web'
  const [loading, setLoading] = useState<boolean>(false)
  const [hasMore, setHasMore] = useState<boolean>(true)
  const [width, setWidth] = useState<number>(481)
  const [activeKey, setActiveKey] = useState<'unread' | 'all'>('unread')
  const [dataSorce, setDataSorce] = useState<API.MessageLogDetail[]>([])
  const [noRedDataTotal, setNoRedDataTotal] = useState<number>()
  const [isRef, setIsRef] = useState<boolean>(false)
  const requestIdRef = useRef(0)
  const contextGenerationRef = useRef(0)
  const readMessageRef = useRef(new Set<string>())
  const accountKeyRef = useRef(accountKey)
  const channelRef = useRef(channel)
  accountKeyRef.current = accountKey
  channelRef.current = channel

  useEffect(() => {
    return () => {
      requestIdRef.current += 1
      contextGenerationRef.current += 1
    }
  }, [])

  useEffect(() => {
    if (initialChannel === 'web' || initialChannel === 'plugin') {
      setChannel(initialChannel)
    }
  }, [initialChannel])

  const refresh = useMemoizedFn(() => {
    update()
    if (!isWebChannel || activeKey !== 'all') return
    const sourceAccountKey = accountKey
    const sourceGeneration = contextGenerationRef.current
    apiFetchQueryWebMessage({ page: 1, limit: 1 }, { isRead: 'false' })
      .then((res) => {
        if (sourceAccountKey !== accountKeyRef.current || sourceGeneration !== contextGenerationRef.current) return
        setNoRedDataTotal(res.pagemeta.total)
      })
      .catch((err) => {
        if (sourceAccountKey !== accountKeyRef.current || sourceGeneration !== contextGenerationRef.current) return
        failed(err)
      })
  })

  const [taskLoading, taskModalInfo, taskErrModalInfo, debugTaskEvent] = useEETaskNotificationHook({
    refresh,
    contextKey: `${accountKey}:${channel}:${visible}`,
  })

  const onSetWidth = useThrottleFn(
    (value) => {
      setWidth(value)
    },
    { wait: 50, leading: false },
  ).run

  const update = useMemoizedFn((data?: MessageQueryDataProps, isAdd?: boolean) => {
    const sourceAccountKey = accountKey
    const sourceGeneration = contextGenerationRef.current
    if (!sourceAccountKey) {
      setLoading(false)
      return
    }
    const requestId = ++requestIdRef.current
    setLoading(true)
    if (!isAdd) {
      setDataSorce([])
    }
    const newQueryData: MessageQueryDataProps = {
      isRead: activeKey === 'unread' ? 'false' : undefined,
      ...data,
    }
    const fetchList = isWebChannel ? apiFetchQueryWebMessage : apiFetchQueryMessage
    fetchList(
      {
        page: 1,
        limit: MESSAGE_PAGE_LIMIT,
      },
      {
        ...newQueryData,
      },
    )
      .then((res) => {
        if (
          requestId !== requestIdRef.current ||
          sourceGeneration !== contextGenerationRef.current ||
          sourceAccountKey !== accountKeyRef.current
        )
          return
        if (newQueryData?.isRead === 'false') {
          setNoRedDataTotal(res.pagemeta.total)
        }

        if (!res.data) {
          setHasMore(false)
          return
        }

        if (isAdd) {
          setDataSorce((prev) => [...prev, ...(res.data || [])])
        } else {
          setDataSorce(res.data)
        }
        setHasMore((res.data || []).length >= MESSAGE_PAGE_LIMIT)
      })
      .catch((err) => {
        if (
          requestId !== requestIdRef.current ||
          sourceGeneration !== contextGenerationRef.current ||
          sourceAccountKey !== accountKeyRef.current
        )
          return
        failed(err)
      })
      .finally(() => {
        if (
          requestId !== requestIdRef.current ||
          sourceGeneration !== contextGenerationRef.current ||
          sourceAccountKey !== accountKeyRef.current
        )
          return
        setLoading(false)
      })
  })

  useUpdateEffect(() => {
    requestIdRef.current += 1
    contextGenerationRef.current += 1
    readMessageRef.current.clear()
    setLoading(false)
    setDataSorce([])
    setNoRedDataTotal(undefined)
    setHasMore(true)
  }, [accountKey])

  useUpdateEffect(() => {
    requestIdRef.current += 1
    contextGenerationRef.current += 1
  }, [channel])

  useEffect(() => {
    // 初次加载 / 切换未读全部 / 切换通道
    if (accountKey) update()
  }, [activeKey, channel, accountKey])

  const loadMore = useMemoizedFn(() => {
    update(
      {
        beforeId: dataSorce[dataSorce.length - 1].id,
      },
      true,
    )
  })

  const onRefreshMessageSocketFun = useMemoizedFn((data: string) => {
    // socket 仅刷新插件通道列表
    if (!accountKey || isWebChannel) return
    try {
      const obj: API.MessageLogDetail = JSONParseLog(data, {
        page: 'MessageCenterModal',
        fun: 'onRefreshMessageSocketFun',
      })
      if (obj.isRead === false) {
        setNoRedDataTotal((prev) => {
          return (prev || 0) + 1
        })
      }
      if (activeKey === 'all') {
        setDataSorce((prev) => {
          return [obj, ...prev]
        })
      }
      if (activeKey === 'unread' && obj.isRead === false) {
        setDataSorce((prev) => {
          return [obj, ...prev]
        })
      }
      setIsRef((is) => !is)
    } catch (error) {
      console.warn('[MessageCenterModal] onRefreshMessageSocketFun parse error:', error)
    }
  })

  useEffect(() => {
    emiter.on('onRefreshMessageSocket', onRefreshMessageSocketFun)
    return () => {
      emiter.off('onRefreshMessageSocket', onRefreshMessageSocketFun)
    }
  }, [])

  const onRedTaskItem = useMemoizedFn((item: API.MessageLogDetail) => {
    // 此处不可置为false 否则无法打开modal
    // setVisible(false)
    debugTaskEvent.startT({ item })
  })

  const removeItem = useMemoizedFn(
    (item: API.MessageLogDetail, sourceChannel: MessageChannel, sourceAccountKey: string, sourceGeneration: number) => {
      if (
        sourceChannel !== channel ||
        sourceAccountKey !== accountKey ||
        sourceGeneration !== contextGenerationRef.current
      )
        return
      if (item.isRead) return
      if (!loading && !dataSorce.some((current) => current.hash === item.hash && !current.isRead)) return
      const messageKey = `${sourceChannel}:${item.hash}`
      if (readMessageRef.current.has(messageKey)) return
      readMessageRef.current.add(messageKey)
      if (activeKey === 'unread') {
        setDataSorce((prev) => prev.filter((i) => i.hash !== item.hash))
      } else {
        setDataSorce((prev) => prev.map((i) => (i.hash === item.hash ? { ...i, isRead: true } : i)))
      }
      if (isWebChannel) {
        setNoRedDataTotal((prev) => Math.max(0, (prev || 0) - 1))
      }
      // 已读前发出的列表请求可能仍带旧状态，重新查询并使旧响应失效。
      if (loading) update()
    },
  )

  const virtualList = useMemoizedFn(() => {
    return (
      <div className={styles['tab-item-box']}>
        <RollingLoadList<API.MessageLogDetail>
          classNameList={styles['message-list']}
          isRef={isRef}
          data={dataSorce}
          loadMoreData={loadMore}
          renderRow={(rowData: API.MessageLogDetail, index: number) => {
            const sourceChannel = channel
            const sourceAccountKey = accountKey
            const sourceGeneration = contextGenerationRef.current
            return (
              <MessageItem
                data={rowData}
                key={rowData.hash}
                isEllipsis={true}
                onClose={() => setVisible(false)}
                onRedTaskItem={onRedTaskItem}
                removeItem={(item) => removeItem(item, sourceChannel, sourceAccountKey, sourceGeneration)}
                useWebApi={isWebChannel}
                isResponseCurrent={() =>
                  sourceChannel === channelRef.current &&
                  sourceAccountKey === accountKeyRef.current &&
                  sourceGeneration === contextGenerationRef.current
                }
              />
            )
          }}
          page={1}
          hasMore={hasMore}
          loading={loading}
          defItemHeight={66}
          rowKey="hash"
        />
        {/* 任务通知 */}
        <YakitHint
          visible={taskModalInfo.visible}
          title={taskModalInfo.title}
          content={<TaskNotification taskList={taskModalInfo.data} />}
          okButtonText={taskModalInfo.okButtonText}
          onOk={debugTaskEvent.sureT}
          cancelButtonProps={taskModalInfo.cancelButtonProps}
          okButtonProps={{ loading: taskModalInfo.loading }}
          wrapClassName={styles['task-notification-wrap']}
          width={600}
        />
        {/* 创建任务重名 */}
        <YakitHint
          visible={taskErrModalInfo.visible}
          title={taskErrModalInfo.title}
          content={<TaskErrNotification reNames={taskErrModalInfo.data} />}
          okButtonText={taskErrModalInfo.okButtonText}
          cancelButtonText={taskErrModalInfo.cancelButtonText}
          onOk={debugTaskEvent.coverP}
          onCancel={debugTaskEvent.waitP}
          wrapClassName={styles['task-notification-wrap']}
          width={600}
        />
      </div>
    )
  })

  const onRedAllMessage = useMemoizedFn(() => {
    const sourceChannel = channel
    const sourceAccountKey = accountKey
    const sourceGeneration = contextGenerationRef.current
    const isOperationCurrent = () =>
      sourceChannel === channelRef.current &&
      sourceAccountKey === accountKeyRef.current &&
      sourceGeneration === contextGenerationRef.current
    if (isWebChannel) {
      debugTaskEvent.startT({ isReadAllOther: true })
      return
    }
    apiFetchMessageRead({
      isAll: true,
      hash: '',
    })
      .then((ok) => {
        if (ok && isOperationCurrent()) {
          update()
          setNoRedDataTotal(0)
        }
      })
      .catch((err) => {
        if (!isOperationCurrent()) return
        failed(err)
      })
  })

  const onClearAllMessage = useMemoizedFn(() => {
    const sourceChannel = channel
    const sourceAccountKey = accountKey
    const sourceGeneration = contextGenerationRef.current
    const isOperationCurrent = () =>
      sourceChannel === channelRef.current &&
      sourceAccountKey === accountKeyRef.current &&
      sourceGeneration === contextGenerationRef.current
    const fetchClear = isWebChannel ? apiFetchWebMessageClear : apiFetchMessageClear
    fetchClear({
      isAll: true,
      hash: '',
    })
      .then((ok) => {
        if (ok && isOperationCurrent()) {
          update()
        }
      })
      .catch((err) => {
        if (!isOperationCurrent()) return
        failed(err)
      })
  })

  const onChannelChange = useMemoizedFn((next: MessageChannel) => {
    if (next === channel) return
    requestIdRef.current += 1
    contextGenerationRef.current += 1
    setDataSorce([])
    setNoRedDataTotal(undefined)
    setHasMore(true)
    setActiveKey('unread')
    setChannel(next)
  })

  const onActiveKeyChange = useMemoizedFn((next: 'unread' | 'all') => {
    if (next === activeKey) return
    requestIdRef.current += 1
    setActiveKey(next)
  })

  return (
    <Resizable
      style={{ position: 'absolute' }}
      className={classNames(styles['message-center-modal'], { [styles['hidden-message-center-modal']]: !visible })}
      defaultSize={{ width: 481, height: '100%' }}
      size={{ width: width, height: '100%' }}
      minWidth={320}
      minHeight={'100%'}
      maxWidth={'95vw'}
      enable={{
        top: false,
        right: false,
        bottom: false,
        left: true,
        topRight: false,
        bottomRight: false,
        bottomLeft: false,
        topLeft: false,
      }}
      onResize={(event, direction, elementRef, delta) => {
        onSetWidth(elementRef.clientWidth)
      }}
    >
      <div className={styles['message-center-layout']}>
        <div className={styles['message-header']}>
          <div className={styles['title']}>{t('MessageCenter.title')}</div>
          <div className={styles['extra']}>
            <YakitButton size="small" type="text2" icon={<XSolid size={12} />} onClick={() => setVisible(false)} />
          </div>
        </div>
        {showChannelTabs && (
          <div className={styles['message-channel-bar']}>
            <YakitRadioButtons
              className={classNames(styles['message-channel-radio-buttons'])}
              size="small"
              buttonStyle="solid"
              value={channel}
              onChange={(e) => onChannelChange(e.target.value as MessageChannel)}
              options={[
                { label: t('MessageCenter.webNotification'), value: 'web' },
                { label: t('MessageCenter.plugin'), value: 'plugin' },
              ]}
            />
            {isWebChannel && (
              <div className={styles['message-channel-actions']}>
                <WebMessageSyncButton onSuccess={refresh} />
              </div>
            )}
          </div>
        )}
        <YakitTabs
          boxStyle={{ flex: 1, minHeight: 0, height: 'auto', overflow: 'hidden' }}
          activeKey={activeKey}
          onChange={(v: any) => onActiveKeyChange(v)}
          tabBarStyle={{ marginBottom: 5 }}
          className={styles['message-center-tab']}
          tabBarExtraContent={
            <>
              {activeKey === 'unread' && (
                <YakitButton
                  type="outline2"
                  disabled={loading || dataSorce.length === 0}
                  loading={isWebChannel && taskLoading}
                  onClick={onRedAllMessage}
                >
                  {t('MessageCenter.markAllRead')}
                </YakitButton>
              )}
              {activeKey === 'all' && dataSorce.length > 0 && (
                <YakitButton type="outline1" colors="danger" onClick={onClearAllMessage}>
                  {t('YakitButton.clearAll')}
                </YakitButton>
              )}
            </>
          }
        >
          <YakitTabs.YakitTabPane
            tab={
              <div className={styles['info-tab']}>
                {t('MessageCenter.unread')}
                {typeof noRedDataTotal === 'number' && <div className={styles['info-tab-dot']}>{noRedDataTotal}</div>}
              </div>
            }
            key={'unread'}
          >
            {virtualList()}
          </YakitTabs.YakitTabPane>
          <YakitTabs.YakitTabPane tab={t('MessageCenter.all')} key={'all'}>
            {virtualList()}
          </YakitTabs.YakitTabPane>
        </YakitTabs>
      </div>
    </Resizable>
  )
}

interface TaskErrNotificationProps {
  reNames: string[]
}

export const TaskErrNotification: React.FC<TaskErrNotificationProps> = (props) => {
  const { reNames } = props
  const { t } = useI18nNamespaces(['components'])
  return (
    <div className={styles['task-err-notification']}>
      <div className={styles['title']}>{t('MessageCenter.duplicateProjectTitle')}</div>
      <div className={styles['content']}>
        {reNames.map((item) => (
          <div key={item} className={styles['task-err-item']}>
            {t('MessageCenter.taskName', { taskName: item })}
          </div>
        ))}
      </div>
      <div className={styles['hint']}>{t('MessageCenter.duplicateProjectHint')}</div>
    </div>
  )
}

interface TaskNotificationProps {
  taskList: API.MessageLogDetail[]
}

export const TaskNotification: React.FC<TaskNotificationProps> = (props) => {
  const { taskList } = props
  const { t } = useI18nNamespaces(['components'])

  // 新任务列表
  const newTaskList = useMemo(() => {
    return taskList.filter((item) => item.status === 1)
  }, [taskList])

  // 结束任务列表
  const endTaskList = useMemo(() => {
    return taskList.filter((item) => item.status === 2)
  }, [taskList])

  return (
    <div className={styles['task-notification']}>
      {newTaskList.length > 0 && (
        <div className={styles['new-task']}>
          <div className={styles['title']}>{t('MessageCenter.receivedNewTasks')}</div>
          <div className={styles['content']}>
            {newTaskList.map((item) => (
              <div key={item.id} className={styles['task-item']}>
                <div className={classNames('yakit-single-line-ellipsis')}>
                  {t('MessageCenter.taskName', { taskName: String(item.taskName || '') })}；
                  {t('MessageCenter.issueTime', { time: moment.unix(item.created_at).format('YYYY-MM-DD HH:mm') })}；
                  {item.description &&
                    t('MessageCenter.taskDescription', { description: String(item.description || '') })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {endTaskList.length > 0 && (
        <div className={styles['end-task']} style={{ marginTop: newTaskList.length > 0 ? 8 : 0 }}>
          <div className={styles['title']}>{t('MessageCenter.endTasks')}</div>
          <div className={styles['content']}>
            {endTaskList.map((item) => (
              <div key={item.id} className={styles['task-item']}>
                <div className={classNames('yakit-single-line-ellipsis')}>
                  {t('MessageCenter.taskName', { taskName: String(item.taskName || '') })}；
                  {t('MessageCenter.endTime', { time: moment.unix(item.updated_at).format('YYYY-MM-DD HH:mm') })}；
                  {item.description &&
                    t('MessageCenter.taskDescription', { description: String(item.description || '') })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export { useEETaskNotificationHook }
