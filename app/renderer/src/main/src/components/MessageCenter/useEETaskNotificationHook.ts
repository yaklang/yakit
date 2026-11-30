import { useEffect, useRef, useState } from 'react'
import { useGetState, useMemoizedFn } from 'ahooks'
import { useStore } from '@/store'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitNotify } from '@/utils/notification'
import { isEnpriTrace } from '@/utils/envfile'
import {
  getEnvTypeByProjects,
  type ProjectParamsProp,
  type ProjectsResponse,
} from '@/pages/softwareSettings/projectUtils'
import { apiFetchQueryAllTask, apiFetchWebMessageRead } from './utils'
import emiter from '@/utils/eventBus/eventBus'
import type { API } from '@/services/swagger/resposeType'
import type { YakitButtonProp } from '@/components/yakitUI/YakitButton/YakitButton'

interface TaskModalInfoProps {
  visible: boolean
  loading: boolean
  title: string
  data: API.MessageLogDetail[]
  okButtonText?: string
  cancelButtonText?: string
  cancelButtonProps?: YakitButtonProp
}

interface TaskErrorModalInfoProps {
  visible: boolean
  loading: boolean
  title: string
  data: string[]
  okButtonText?: string
  cancelButtonText?: string
  cancelButtonProps?: YakitButtonProp
}

interface StartTProps {
  // 如若有值则为任务单个已读，没有值则为全部任务已读
  item?: API.MessageLogDetail
  // 是否全部已读其余消息
  isReadAllOther?: boolean
}

interface useEETaskNotificationHookProps {
  refresh?: () => void
  contextKey?: string
}

interface TaskOperationContext {
  key: string
  generation: number
}

const { ipcRenderer } = window.require('electron')
const processingTaskKeys = new Set<string>()
const createdTaskKeys = new Set<string>()

/** @name 企业版任务通知 */
export const useEETaskNotificationHook = (props: useEETaskNotificationHookProps) => {
  const { refresh, contextKey = '' } = props
  const { t } = useI18nNamespaces(['components'])
  const { userInfo } = useStore()
  const [params, setParams, getParams] = useGetState<ProjectParamsProp>({
    Type: 'all',
    Pagination: { Page: 1, Limit: 1000, Order: 'desc', OrderBy: 'updated_at' },
  })
  const [loading, setLoading] = useState<boolean>(false)
  const [taskList, setTaskList] = useState<API.MessageLogDetail[]>([])
  // 名称重复的taskList
  const [reNames, setReNames] = useState<string[]>([])
  const accountIdentity =
    userInfo.isLogin && userInfo.token ? `${userInfo.platform ?? ''}:${userInfo.user_id ?? ''}:${userInfo.token}` : ''
  const accountKey = accountIdentity ? `${accountIdentity}:${contextKey}` : ''
  const mountedRef = useRef(true)
  const accountKeyRef = useRef(accountKey)
  const contextGenerationRef = useRef(0)
  if (accountKeyRef.current !== accountKey) {
    accountKeyRef.current = accountKey
    contextGenerationRef.current += 1
  }
  const taskContextRef = useRef<TaskOperationContext>({
    key: accountKey,
    generation: contextGenerationRef.current,
  })
  const taskAccountIdentityRef = useRef(accountIdentity)
  const startInFlightRef = useRef(false)
  const actionInFlightRef = useRef(false)

  // 任务通知的展示Modal控制
  const [taskModalInfo, setTaskModalInfo] = useState<TaskModalInfoProps>({
    visible: false,
    loading: false,
    title: t('MessageCenter.taskNotification'),
    data: [],
    okButtonText: t('MessageCenter.ok'),
    cancelButtonProps: {
      style: { display: 'none' },
    },
  })

  // 创建任务重名异常的Modal控制
  const [taskErrModalInfo, setTaskErrModalInfo] = useState<TaskErrorModalInfoProps>({
    visible: false,
    loading: false,
    title: t('MessageCenter.createTaskError'),
    data: [],
    okButtonText: t('MessageCenter.coverProject'),
    cancelButtonText: t('MessageCenter.later'),
  })

  useEffect(() => {
    taskContextRef.current = { key: accountKey, generation: contextGenerationRef.current }
    taskAccountIdentityRef.current = accountIdentity
    startInFlightRef.current = false
    actionInFlightRef.current = false
    setLoading(false)
    setTaskList([])
    setReNames([])
    setTaskModalInfo((value) => ({ ...value, visible: false, loading: false, data: [] }))
    setTaskErrModalInfo((value) => ({ ...value, visible: false, loading: false, data: [] }))
  }, [accountIdentity, accountKey])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      contextGenerationRef.current += 1
      startInFlightRef.current = false
      actionInFlightRef.current = false
    }
  }, [])

  const isCurrentContext = useMemoizedFn((sourceContext: TaskOperationContext) => {
    return (
      mountedRef.current &&
      sourceContext.key !== '' &&
      accountKeyRef.current === sourceContext.key &&
      contextGenerationRef.current === sourceContext.generation
    )
  })

  const notifyTaskError = useMemoizedFn((error: unknown) => {
    yakitNotify(
      'error',
      t('MessageCenter.getTaskNotificationError', {
        error: String(error instanceof Error ? error.message : error),
      }),
    )
  })

  const markWebMessageRead = useMemoizedFn(
    async (data: API.WebInfoWhereRequest, sourceContext: TaskOperationContext) => {
      if (!isCurrentContext(sourceContext)) throw new Error('task notification context is stale')
      const ok = await apiFetchWebMessageRead(data)
      if (!ok) throw new Error('mark web message read failed')
      if (!isCurrentContext(sourceContext)) throw new Error('task notification context is stale')
    },
  )

  /** @name 校验任务重名 */
  const onJudgeRepeat: (names: string[]) => Promise<string[]> = useMemoizedFn((names: string[]) => {
    return new Promise(async (resolve, reject) => {
      if (names.length === 0) return resolve([])
      const param: ProjectParamsProp = {
        ...getParams(),
        Pagination: {
          ...getParams().Pagination,
          Page: getParams().Pagination.Page,
          Limit: getParams().Pagination.Limit,
        },
        ProjectName: names.join(','),
      }
      ipcRenderer
        .invoke('GetProjects', param)
        .then((rsp: ProjectsResponse) => {
          const newReNames = rsp.Projects.map((item) => {
            return item.ProjectName
          })
          resolve(newReNames)
        })
        .catch((err) => {
          reject(err)
        })
    })
  })

  /** @name 获取任务通知 */
  const getTaskNotification = useMemoizedFn(
    async (obj: StartTProps | undefined, sourceContext: TaskOperationContext) => {
      try {
        const { item, isReadAllOther } = obj || {}
        // 获取需要操作的任务
        let data: API.MessageLogDetail[] = item ? [item] : []
        if (!item) {
          const response = await apiFetchQueryAllTask()
          if (!response || !Array.isArray(response.data)) throw new Error('complete task notification query failed')
          data = response.data
        }
        if (!isCurrentContext(sourceContext)) return
        // 全部已读其余消息
        if (isReadAllOther) {
          const unprotectedTask = data.find((task) => task.status !== 3 && !task.hash)
          if (unprotectedTask) throw new Error('task notification hash is missing')
          // 已取消的任务直接进行已读操作
          const excludeHash = data
            .filter((task) => task.status !== 3)
            .map((i) => i.hash)
            .join(',')
          await markWebMessageRead(
            {
              isAll: true,
              hash: '',
              excludeHash,
            },
            sourceContext,
          )
          setLoading(false)
          refresh?.()
        }
        const newTaskList = data.filter(
          (task) => task.status === 1 && !!task.hash && !!task.taskName && !!task.subTaskId,
        )
        const endTaskList = data.filter((task) => task.status === 2 && !!task.hash && !!task.taskName)
        const invalidTaskList = data.filter(
          (task) =>
            ![1, 2, 3].includes(task.status) ||
            (task.status === 1 && (!task.hash || !task.taskName || !task.subTaskId)) ||
            (task.status === 2 && (!task.hash || !task.taskName)),
        )
        if (invalidTaskList.length > 0) notifyTaskError(new Error('task notification fields are incomplete'))
        // 如若没有数据则无需进行任务通知
        if (newTaskList.length === 0 && endTaskList.length === 0) {
          setLoading(false)
          if (!isReadAllOther) refresh?.()
          return
        }

        const actionableTasks = [...newTaskList, ...endTaskList]
        setTaskList(actionableTasks)
        // 此处还需校验新任务是否在项目管理中已存在，如若存在后续还将提示用户存在重名项目
        const names = newTaskList.map((item) => item.taskName || '').filter((name) => name !== '')
        const newReNames = await onJudgeRepeat(names)
        if (!isCurrentContext(sourceContext)) return
        setReNames(newReNames)
        taskContextRef.current = sourceContext
        taskAccountIdentityRef.current = accountIdentity
        // 打开任务通知Modal
        setTaskModalInfo((v) => ({ ...v, visible: true, data: actionableTasks }))
        setLoading(false)
      } catch (error: any) {
        if (isCurrentContext(sourceContext)) {
          notifyTaskError(error)
          setLoading(false)
        }
      } finally {
        if (isCurrentContext(sourceContext)) startInFlightRef.current = false
      }
    },
  )

  /** @name 新建项目 */
  const createP = useMemoizedFn(
    async (list: API.MessageLogDetail[], sourceContext: TaskOperationContext, sourceAccountIdentity: string) => {
      const claimedKeys: string[] = []
      const alreadyCreated: API.MessageLogDetail[] = []
      try {
        const claimedList = list.filter((item) => {
          const taskKey = `${sourceAccountIdentity}:${item.hash}`
          if (createdTaskKeys.has(taskKey)) {
            alreadyCreated.push(item)
            return false
          }
          if (processingTaskKeys.has(taskKey)) return false
          processingTaskKeys.add(taskKey)
          claimedKeys.push(taskKey)
          return true
        })
        const promiseList = claimedList.map((item) => {
          const params = {
            ProjectName: item.taskName,
            Type: getEnvTypeByProjects(),
            ExternalModule: '',
            ExternalProjectCode: '',
            // 是否为线上任务项目
            OnlineSubTaskID: item.subTaskId,
            Description: item.description || '',
          }

          return ipcRenderer
            .invoke('NewProject', params)
            .then((res) => ({
              status: 'fulfilled',
              value: res,
              data: item,
            }))
            .catch((err) => ({
              status: 'rejected',
              reason: err,
              data: item,
            }))
        })
        // 批量创建项目
        const results = await Promise.all(promiseList)
        const success = results
          .filter((item) => item.status === 'fulfilled')
          .map((item) => item.data) as API.MessageLogDetail[]
        success.forEach((item) => createdTaskKeys.add(`${sourceAccountIdentity}:${item.hash}`))
        success.push(...alreadyCreated)
        const failed = results
          .filter((item) => item.status === 'rejected')
          .map((item) => item.data) as API.MessageLogDetail[]
        if (!isCurrentContext(sourceContext)) return
        // 创建成功的项目置为已读
        if (success.length > 0) {
          const successHashes = success.map((item) => item.hash)
          const successInfo = success.map((item) => `${item.taskName}`).join('，')
          emiter.emit('onRefreshProjectList')
          await markWebMessageRead(
            {
              isAll: false,
              hash: successHashes.join(','),
            },
            sourceContext,
          )
          yakitNotify('success', t('MessageCenter.createTaskProjectSuccess', { successInfo }))
          refresh?.()
        }
        // 创建失败的项目提示错误
        if (failed.length > 0) {
          const failedInfo = failed.map((item) => `${item.taskName}`).join('，')
          yakitNotify('error', t('MessageCenter.createTaskProjectFailed', { failedInfo }))
        }
      } finally {
        claimedKeys.forEach((key) => processingTaskKeys.delete(key))
      }
    },
  )

  /** @name 启动任务通知 */
  const startT = useMemoizedFn((obj?: StartTProps) => {
    const sourceContext = {
      key: accountKeyRef.current,
      generation: contextGenerationRef.current,
    }
    if (
      !isEnpriTrace() ||
      !userInfo.isLogin ||
      !sourceContext.key ||
      startInFlightRef.current ||
      actionInFlightRef.current
    )
      return
    startInFlightRef.current = true
    setLoading(true)
    getTaskNotification(obj, sourceContext)
  })

  /** @name 任务通知确认 */
  const sureT = useMemoizedFn(async () => {
    const sourceContext = taskContextRef.current
    const sourceAccountIdentity = taskAccountIdentityRef.current
    if (!isCurrentContext(sourceContext) || actionInFlightRef.current) return
    actionInFlightRef.current = true
    try {
      setTaskModalInfo((v) => ({ ...v, loading: true }))

      // 非重名项目新建
      const projectList = taskList.filter(
        (item) => item.status === 1 && (item.taskName || '').length > 0 && !reNames.includes(item.taskName || ''),
      )
      await createP(projectList, sourceContext, sourceAccountIdentity)
      if (!isCurrentContext(sourceContext)) return
      // 将结束的任务已读
      const endTaskList = taskList.filter((item) => item.status === 2 && (item.taskName || '').length > 0)
      if (endTaskList.length > 0) {
        await markWebMessageRead(
          {
            isAll: false,
            hash: endTaskList.map((item) => item.hash).join(','),
          },
          sourceContext,
        )
        refresh?.()
      }

      // 新建完成后才考虑关闭
      setTaskModalInfo((v) => ({ ...v, visible: false, loading: false, data: [] }))
      // 如若存在重名项目
      if (reNames.length > 0) {
        setTaskErrModalInfo((v) => ({ ...v, visible: true, data: reNames }))
      }
    } catch (error) {
      if (isCurrentContext(sourceContext)) {
        notifyTaskError(error)
        setTaskModalInfo((v) => ({ ...v, loading: false }))
      }
    } finally {
      if (isCurrentContext(sourceContext)) actionInFlightRef.current = false
    }
  })

  /** @name 覆盖项目 */
  const coverP = useMemoizedFn(async () => {
    const sourceContext = taskContextRef.current
    const sourceAccountIdentity = taskAccountIdentityRef.current
    if (!isCurrentContext(sourceContext) || actionInFlightRef.current) return
    actionInFlightRef.current = true
    try {
      // 需考虑当前打开项目是否存在于重名列表中
      const projectReNamesList = taskList.filter(
        (item) => item.status === 1 && (item.taskName || '').length > 0 && reNames.includes(item.taskName || ''),
      )
      await createP(projectReNamesList, sourceContext, sourceAccountIdentity)
      if (!isCurrentContext(sourceContext)) return
      // 覆盖完成后才考虑关闭
      setTaskErrModalInfo((v) => ({ ...v, visible: false }))
    } catch (error) {
      if (isCurrentContext(sourceContext)) {
        notifyTaskError(error)
        setTaskErrModalInfo((v) => ({ ...v, loading: false }))
      }
    } finally {
      if (isCurrentContext(sourceContext)) actionInFlightRef.current = false
    }
  })

  /** @name 稍后处理 */
  const waitP = useMemoizedFn(() => {
    // 直接关闭，不做已读处理
    setTaskErrModalInfo((v) => ({ ...v, visible: false }))
  })

  return [loading, taskModalInfo, taskErrModalInfo, { startT, sureT, coverP, waitP }] as const
}
