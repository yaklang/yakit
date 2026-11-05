import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Badge, Tooltip, Form } from 'antd'
import { UISettingSvgIcon } from '@yakit-libs/yakit-ui-icons/oldicon/UISettingSvgIcon'
import { YakitEllipsis } from '../basics/YakitEllipsis'
import { useCreation, useDebounceEffect, useMemoizedFn, useUpdateEffect } from 'ahooks'
import { showModal } from '@/utils/showModal'
import { failed, info, yakitFailed, warn, yakitNotify } from '@/utils/notification'
import type { YakitSettingCallbackType, YakitSystem, YaklangEngineMode } from '@/yakitGVDefine'
import { useEeSystemConfig, useStore, useYakitDynamicStatus } from '@/store'
import { UserPlatformType } from '@/pages/globalVariable'
import { genDefaultPagination, type QueryGeneralResponse } from '@/pages/invoker/schema'
import type { Risk } from '@/pages/risks/schema'
import { YakitButton } from '../yakitUI/YakitButton/YakitButton'
import { YakitPopover } from '../yakitUI/YakitPopover/YakitPopover'
import { YakitMenu, type YakitMenuItemProps } from '../yakitUI/YakitMenu/YakitMenu'
import {
  getCurrentVersionSource,
  type VersionSource,
  getReleaseEditionName,
  isCommunityEdition,
  isCommunityYakit,
  isEnpriTrace,
  isEnpriTraceAgent,
  isIRify,
  isMemfit,
  isYakit,
  showDevTool,
  toDefaultYakEngineDownloadVersion,
} from '@/utils/envfile'
import { invalidCacheAndUserData } from '@/utils/InvalidCacheAndUserData'
import { YakitSwitch } from '../yakitUI/YakitSwitch/YakitSwitch'
import { LocalGV } from '@/yakitGV'
import { getLocalValue, setLocalValue } from '@/utils/kv'
import { showPcapPermission } from '@/utils/ConfigPcapPermission'
import { YakitModal } from '../yakitUI/YakitModal/YakitModal'
import { YakitInput } from '../yakitUI/YakitInput/YakitInput'
import { NetWorkApi } from '@/services/fetch'
import type { API } from '@/services/swagger/resposeType'
import { addToTab } from '@/pages/MainTabs'
import LoadingOutlined from '@ant-design/icons/lib/icons/LoadingOutlined'
import { CheckOutlined, TerminalOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { showYakitModal } from '../yakitUI/YakitModal/YakitModalConfirm'
import { useScreenRecorder } from '@/store/screenRecorder'
import useShortcutKeyTrigger from '@/utils/globalShortcutKey/events/useShortcutKeyTrigger'
import { YakitRoute } from '@/enums/yakitRoute'
import { useRunNodeStore } from '@/store/runNode'
import emiter from '@/utils/eventBus/eventBus'
import { startIdleVisibleInterval } from '@/utils/scheduleIdleTask'
import { useTemporaryProjectStore } from '@/store/temporaryProject'
import { visitorsStatisticsFun } from '@/utils/visitorsStatistics'
import { serverPushStatus } from '@/utils/duplex/duplex'
import {
  PencilAltOutlined,
  QuestionMarkCircleOutlined,
  RefreshOutlined,
  SearchOutlined,
  CloudDownloadOutlined,
  DotsCircleHorizontalOutlined,
  BugOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import { YakitEmpty } from '../yakitUI/YakitEmpty/YakitEmpty'
import { type DebugPluginRequest, apiDebugPlugin } from '@/pages/plugins/utils'
import type { YakExecutorParam } from '@/pages/invoker/YakExecutorParams'
import useHoldGRPCStream from '@/hook/useHoldGRPCStream/useHoldGRPCStream'
import { type PerformanceSamplingLog, usePerformanceSampling } from '@/store/performanceSampling'
import { isShowCodeScanDetail } from '@/pages/risks/YakitRiskTable/riskTableUtils'
import { GitHubSolid, PlaySolid, UserCircleSolid, YakitSolid } from '@yakit-libs/yakit-ui-icons/solid'
import type { YakParamProps } from '@/pages/plugins/pluginsType'
import type { CustomPluginExecuteFormValue } from '@/pages/plugins/operator/localPluginExecuteDetailHeard/LocalPluginExecuteDetailHeardType'
import { getValueByType, getYakExecutorParam } from '@/pages/plugins/editDetails/utils'
import { grpcFetchLocalPluginDetail } from '@/pages/pluginHub/utils/grpc'
import type { HTTPRequestBuilderParams } from '@/models/HTTPRequestBuilder'
import { YakitDropdownMenu } from '../yakitUI/YakitDropdownMenu/YakitDropdownMenu'
import {
  grpcFetchIntranetYakitVersion,
  grpcFetchLatestYakitVersion,
  grpcFetchLatestYakVersion,
  grpcFetchLocalYakitVersion,
  grpcFetchLocalYakVersion,
} from '@/apiUtils/grpc'
import { WebsiteGV } from '@/enums/website'
import { NotepadMenu } from '@/pages/layout/NotepadMenu/NotepadMenu'
import YakitLogo from '@/assets/yakitLogo.png'
import yakitImg from '../../assets/yakit.jpg'
import classNames from 'classnames'
import styles from './funcDomain.module.scss'
import { useEETaskNotificationHook } from '../MessageCenter/useEETaskNotificationHook'
import { useMessageUnread } from '../MessageCenter/useMessageUnread'
import { YakitRadioButtons } from '../yakitUI/YakitRadioButtons/YakitRadioButtons'
import { randomString } from '@/utils/randomUtil'
import type { ExpandAndRetractExcessiveState } from '@/pages/plugins/operator/expandAndRetract/ExpandAndRetract'
import { YakitHint } from '../yakitUI/YakitHint/YakitHint'
import {
  apiNewRiskRead,
  apiQueryNewSSARisks,
  apiQuerySSARisks,
} from '@/pages/yakRunnerAuditHole/YakitAuditHoleTable/utils'
import type {
  QueryNewSSARisksResponse,
  SSARisk,
} from '@/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTableType'
import { useCampare } from '@/hook/useCompare/useCompare'
import useEngineConsole from './hooks/useEngineConsole/useEngineConsole'
import { grpcOpenEngineLogFolder, grpcOpenPrintLogFolder, grpcOpenRenderLogFolder } from '@/utils/logCollection'
import { useDownloadYakit } from './update/useDownloadYakit'
import { JSONParseLog } from '@/utils/tool'
import { SystemInfo } from '@/constants/hardware'
import { useI18nNamespaces, type TFunction } from '@/i18n/useI18nNamespaces'
import {
  yakitApp,
  yakitEngine,
  yakitRisk,
  yakitScreenshot,
  yakitShell,
  yakitStream,
  yakitUILayout,
} from '@/services/electronBridge'
import { parseIntranetYakitVersionFromPath } from './parseIntranetYakitVersion'
import { CeUserMenuContent } from '../CeUserMenu/CeUserMenu'
import CeRechargeModal from '../CeUserMenu/CeRechargeModal'
import CeRedeemModal from '../CeUserMenu/CeRedeemModal'
const TaskNotification = React.lazy(() =>
  import('../MessageCenter/MessageCenter').then((m) => ({ default: m.TaskNotification })),
)
const TaskErrNotification = React.lazy(() =>
  import('../MessageCenter/MessageCenter').then((m) => ({ default: m.TaskErrNotification })),
)
const PluginExecuteResult = React.lazy(() =>
  import('@/pages/plugins/operator/pluginExecuteResult/PluginExecuteResult').then((m) => ({
    default: m.PluginExecuteResult,
  })),
)
const ExecuteEnterNodeByPluginParams = React.lazy(() =>
  import('@/pages/plugins/operator/localPluginExecuteDetailHeard/LocalPluginExecuteDetailHeard').then((m) => ({
    default: m.ExecuteEnterNodeByPluginParams,
  })),
)
const PluginExecuteProgress = React.lazy(() =>
  import('@/pages/plugins/operator/localPluginExecuteDetailHeard/LocalPluginExecuteDetailHeard').then((m) => ({
    default: m.PluginExecuteProgress,
  })),
)
const YakitAuditRiskDetails = React.lazy(() =>
  import('@/pages/yakRunnerAuditHole/YakitAuditHoleTable/YakitAuditHoleTable').then((m) => ({
    default: m.YakitAuditRiskDetails,
  })),
)
const YakitCodeScanRiskDetails = React.lazy(() =>
  import('@/pages/risks/YakitRiskTable/YakitRiskTable').then((m) => ({ default: m.YakitCodeScanRiskDetails })),
)
const YakitRiskDetails = React.lazy(() =>
  import('@/pages/risks/YakitRiskTable/YakitRiskTable').then((m) => ({ default: m.YakitRiskDetails })),
)
const DatabaseUpdateModal = React.lazy(() =>
  import('@/pages/cve/CVETable').then((m) => ({ default: m.DatabaseUpdateModal })),
)
const ScrecorderModal = React.lazy(() =>
  import('@/pages/screenRecorder/ScrecorderModal').then((m) => ({ default: m.ScrecorderModal })),
)

// ===== 用户功能菜单拆分模块导入 =====
import { randomAvatarColor } from './userMenu/constants'
import { UserAvatarIMBadge } from './userMenu/UserAvatarIMBadge'
import { judgeDynamic } from './userMenu/judgeDynamic'
import { useUserMenu } from './userMenu/useUserMenu'
import { UserMenuModals } from './userMenu/UserMenuModals'
import { YakitTag } from '../yakitUI/YakitTag/YakitTag'
import type { EngineConsoleOpenType } from '../baseConsole/engineConsoleOpenType'

// re-export 保持外部导入路径兼容
export { randomAvatarColor }

const removePrefixV = (version: string) => {
  return version.startsWith('v') || version.startsWith('V') ? version.substring(1) : version
}

type ComparableVersion = {
  major: number
  minor: number
  patch: number
  /** MMDD 日期；无日期的正式版 / beta / rc 为 null。日期后的 -beta/-alpha 不进入比较 */
  date: number | null
}

const MAX_DAY_OF_MONTH = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

const parseMonthDay = (mmdd: number): { month: number; day: number } | null => {
  const month = Math.floor(mmdd / 100)
  const day = mmdd % 100
  const maxDay = MAX_DAY_OF_MONTH[month]
  if (!maxDay || day < 1 || day > maxDay) return null
  return { month, day }
}

/**
 * 版本日期是不含年份的 MMDD，单看数字无法区分「同年旧版」和「次年新版」。
 * 例如 1219 对 0310：既可能是同年 3 月旧于 12 月，也可能是次年 3 月新于 12 月。
 * 更新检查按下面的启发式处理，无法 100% 还原真实年份：
 * 1. 线上日期更大：视为同年更新，如 0109 → 1219
 * 2. 线上日期回退，且月份回退不足 4 个月：视为同年旧版，不更新，如 1219 → 1030、1222 → 1219
 * 3. 线上日期回退，且月份回退达到 4 个月：视为跨年更新，如 1219 → 次年 0310、0924 → 次年 0109
 * 月份回退刚好 3 个月的跨年组合（如 0924 → 次年 0610）仍可能漏判；要消除歧义需要版本号带年份。
 */
const isNewerDate = (latest: number, current: number): boolean => {
  if (latest === current) return false
  const latestMd = parseMonthDay(latest)
  const currentMd = parseMonthDay(current)
  if (!latestMd || !currentMd) return latest > current
  if (latest > current) return true
  return currentMd.month - latestMd.month >= 4
}

const parseComparableVersion = (version: string): ComparableVersion | null => {
  const raw = removePrefixV(version).trim()
  const matched = raw.match(/^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/)
  if (!matched) return null
  const major = Number(matched[1])
  const minor = Number(matched[2])
  const patch = Number(matched[3])
  const rest = matched[4]
  if (!rest) return { major, minor, patch, date: null }

  const first = rest.split('-')[0]
  if (/^\d+$/.test(first)) {
    return { major, minor, patch, date: Number(first) }
  }

  // 兼容历史 tag：1.4.9-alpha1217d 中的 1217 视为日期
  const embedded = first.toLowerCase().match(/(\d{3,5})/)
  if (embedded) {
    return { major, minor, patch, date: Number(embedded[1]) }
  }
  return { major, minor, patch, date: null }
}

/** 仅当线上版本比当前版本新时才提示更新。只比较 major.minor.patch 与日期，忽略日期后的预发后缀 */
export const hasNewerVersion = (latest: string, current: string) => {
  if (!latest) return false
  const next = removePrefixV(latest)
  const curr = removePrefixV(current)
  if (!curr || curr === 'dev') return next !== curr

  const nextVer = parseComparableVersion(next)
  const currVer = parseComparableVersion(curr)
  if (!nextVer || !currVer) return false

  if (nextVer.major !== currVer.major) return nextVer.major > currVer.major
  if (nextVer.minor !== currVer.minor) return nextVer.minor > currVer.minor
  if (nextVer.patch !== currVer.patch) return nextVer.patch > currVer.patch

  if (nextVer.date !== null && currVer.date !== null) return isNewerDate(nextVer.date, currVer.date)
  if (nextVer.date !== null) return true
  return false
}

export interface FuncDomainProp {
  isEngineLink: boolean
  isReverse?: Boolean
  engineMode: YaklangEngineMode
  isRemoteMode: boolean
  onEngineModeChange: (type: YaklangEngineMode) => any
  typeCallback: (type: YakitSettingCallbackType) => any
  /** 远程控制 - 自动切换远程连接 */
  runDynamicControlRemote: (v: string, url: string) => void
  /** 当前是否验证License/登录 */
  isJudgeLicense: boolean

  /** @name 当前是否展示项目管理页面 */
  showProjectManage?: boolean
  /** 当前项目是临时项目，且发行版需要「保存为新项目」 */
  canSaveTemporaryProject?: boolean
  /** @name 操作系统类型 */
  system: YakitSystem

  onDevToolRefresh: () => void
  /**
   * Windows 顶栏为 row-reverse：房子单独渲染，视觉在用户右侧。
   * 分隔线跟用户区走；房子自身 border-left 充当与用户区的分隔。
   */
  homeIcon?: React.ReactNode

  /** @name 打开引擎Console（按指定方式） */
  onOpenConsole: (type: EngineConsoleOpenType) => void
  /** @name 当前选中的引擎Console打开方式（用于菜单标记） */
  consoleType: EngineConsoleOpenType
}

export const FuncDomain: React.FC<FuncDomainProp> = React.memo((props) => {
  const { t, i18nRefresh } = useI18nNamespaces(['layout', 'yakitUi'])
  const {
    isEngineLink,
    isReverse = false,
    engineMode,
    isRemoteMode,
    onEngineModeChange,
    runDynamicControlRemote,
    typeCallback,
    showProjectManage = false,
    canSaveTemporaryProject = false,
    system,
    isJudgeLicense,
    onDevToolRefresh,
    homeIcon,
    onOpenConsole,
    consoleType,
  } = props

  /** 登录用户信息 */
  const { userInfo } = useStore()

  /** 当前远程连接状态 */
  const { dynamicStatus } = useYakitDynamicStatus()
  const dynamicConnect = dynamicStatus.isDynamicStatus
  /** 头像背景色，mount 时随机一次，不参与重渲染 */
  const avatarColor = useRef<string>(randomAvatarColor())

  // ===== 用户功能菜单逻辑（拆分至 useUserMenu hook） =====
  const {
    userMenu,
    ceUserMenuShow,
    setCeUserMenuShow,
    usageStatisticsShow,
    setUsageStatisticsShow,
    rechargeVisible,
    setRechargeVisible,
    redeemVisible,
    setRedeemVisible,
    apiKeys,
    apiKeysInfo,
    apiKeysInfoLoading,
    onUpdateApiKey,
    passwordShow,
    setPasswordShow,
    passwordClose,
    uploadModalShow,
    setUploadModalShow,
    dynamicControlModal,
    setDynamicControlModal,
    controlMyselfModal,
    setControlMyselfModal,
    controlOtherModal,
    setControlOtherModal,
    dynamicMenuOpen,
    setDynamicMenuOpen,
    robotControlModal,
    setRobotControlModal,
    imControlBadge,
    imControlStatus,
    refreshIMControlStatus,
    onUserMenuClick,
    loginShow,
    setLoginShow,
  } = useUserMenu({
    isEngineLink,
    dynamicConnect,
    avatarColor,
  })

  const unreadMessageCount = useMessageUnread()
  const hasUnreadMessage = unreadMessageCount > 0
  const userMenuWithUnread = useMemo(
    () =>
      userMenu.map((item) => {
        if (!('key' in item) || item.key !== 'message-center') return item
        return {
          ...item,
          label: (
            <span className={styles['message-center-menu-label']}>
              <span>{t('FuncDomain.messageCenter')}</span>
              {unreadMessageCount > 0 && (
                <span
                  className={styles['message-center-menu-count']}
                  aria-label={`${t('FuncDomain.unreadMessages')}: ${unreadMessageCount}`}
                  title={String(unreadMessageCount)}
                >
                  {unreadMessageCount > 99 ? '99+' : unreadMessageCount}
                </span>
              )}
            </span>
          ),
        }
      }),
    [userMenu, unreadMessageCount, t, i18nRefresh],
  )

  const { screenRecorderInfo, setRecording } = useScreenRecorder()
  useEffect(() => {
    const offData = yakitStream.onData(screenRecorderInfo.token, async () => {})
    const offError = yakitStream.onError(screenRecorderInfo.token, () => {
      setRecording(false)
    })
    const offEnd = yakitStream.onEnd(screenRecorderInfo.token, () => {
      setRecording(false)
    })
    return () => {
      setRecording(false)
      yakitUILayout.cancelScreenRecorder(screenRecorderInfo.token)
      offData()
      offError()
      offEnd()
    }
  }, [screenRecorderInfo.token])
  useEffect(() => {
    const cleanup = yakitUILayout.onOpenScreenCapModal(() => {
      openScreenRecorder()
    })
    return () => {
      cleanup()
    }
  }, [])

  const openScreenRecorder = useMemoizedFn(() => {
    yakitUILayout
      .isScreenRecorderReady({})
      .then((data: { Ok: boolean; Reason: string }) => {
        if (data.Ok) {
          const m = showYakitModal({
            title: (modalT) => modalT('FuncDomain.screenRecordingNotice'),
            footer: null,
            type: 'white',
            width: 520,
            content: (
              <React.Suspense fallback={null}>
                <ScrecorderModal
                  onClose={() => {
                    m.destroy()
                  }}
                  token={screenRecorderInfo.token}
                  onStartCallback={() => {
                    setRecording(true)
                    m.destroy()
                  }}
                />
              </React.Suspense>
            ),
          })
        } else {
          addToTab('**screen-recorder')
        }
      })
      .catch((err) => {
        yakitFailed(t('FuncDomain.isScrecorderReadyFailed', { error: err }))
      })
  })

  // 引擎日志 全局监听
  useEngineConsole({})

  return (
    <div className={styles['func-domain-wrapper']} onDoubleClick={(e) => e.stopPropagation()}>
      <PerformanceSamplingController />
      <div className={classNames(styles['func-domain-body'], { [styles['func-domain-reverse-body']]: isReverse })}>
        {showDevTool() && <UIDevTool onDevToolRefresh={onDevToolRefresh} />}
        {!showProjectManage && <NotepadMenu />}
        {!showProjectManage && !isIRify() && <UIOpRisk isEngineLink={isEngineLink} />}
        <div className={styles['state-setting-wrapper']}>
          {!showProjectManage && isIRify() && <UIOpIRifyRisk isEngineLink={isEngineLink} />}
          {!showProjectManage && <UIOpEngineConsole onOpenConsole={onOpenConsole} consoleType={consoleType} />}
          {!showProjectManage && (
            <UIOpSetting
              engineMode={engineMode}
              onEngineModeChange={onEngineModeChange}
              typeCallback={typeCallback}
              token={screenRecorderInfo.token}
              isRecording={screenRecorderInfo.isRecording}
              system={system}
              canSaveTemporaryProject={canSaveTemporaryProject}
            />
          )}
        </div>
        {homeIcon}
        {!showProjectManage && !isJudgeLicense && (
          <>
            <div className={styles['divider-wrapper']}></div>
            {userInfo.isLogin ? (
              <>
                {['company', 'ccb'].includes(userInfo.platform || '') ? (
                  <YakitDropdownMenu
                    key={i18nRefresh}
                    menu={{
                      width: 206,
                      data: userMenuWithUnread.map((item) => {
                        const obj = { ...item }
                        // @ts-expect-error 类型定义不完整，需要忽略此行
                        if (obj?.label && typeof obj.label === 'string') {
                          // @ts-expect-error 类型定义不完整，需要忽略此行
                          obj.label = t(obj.label)
                        }
                        return obj
                      }),
                      onClick: (e) => {
                        const { key } = e
                        setDynamicMenuOpen(false)
                        onUserMenuClick(key)
                      },
                    }}
                    dropdown={{
                      placement: 'bottom',
                      trigger: ['click'],
                      open: dynamicMenuOpen,
                      onOpenChange: (value: boolean) => {
                        setDynamicMenuOpen(value)
                      },
                    }}
                  >
                    <div
                      data-testid="user-menu-trigger"
                      className={classNames(styles['user-wrapper'], {
                        [styles['user-wrapper-dynamic']]: dynamicConnect,
                      })}
                    >
                      <div
                        className={classNames({
                          [styles['user-info']]: !dynamicConnect,
                          [styles['user-info-dynamic']]: dynamicConnect,
                        })}
                      >
                        <UserAvatarIMBadge
                          hasUnreadMessage={hasUnreadMessage}
                          badge={imControlBadge}
                          onBadgeClick={() => setRobotControlModal(true)}
                        >
                          {judgeDynamic(userInfo, avatarColor.current, dynamicMenuOpen, dynamicConnect, t)}
                        </UserAvatarIMBadge>
                      </div>
                    </div>
                  </YakitDropdownMenu>
                ) : (
                  <YakitPopover
                    classNames={{ root: classNames(styles['ui-op-plus-dropdown']) }}
                    placement={'bottomRight'}
                    trigger={'click'}
                    destroyOnHidden={true}
                    content={
                      <CeUserMenuContent
                        menu={userMenuWithUnread}
                        onItemClick={(key) => {
                          setCeUserMenuShow(false)
                          onUserMenuClick(key)
                        }}
                      />
                    }
                    open={ceUserMenuShow && !loginShow}
                    onOpenChange={(visible) => {
                      if (loginShow) {
                        setCeUserMenuShow(false)
                        return
                      }
                      if (visible) {
                        onUpdateApiKey()
                      }
                      setCeUserMenuShow(visible)
                    }}
                  >
                    <div
                      data-testid="user-menu-trigger"
                      className={classNames(styles['user-wrapper'], {
                        [styles['user-wrapper-dynamic']]: dynamicConnect,
                      })}
                    >
                      <div className={styles['user-info']}>
                        <UserAvatarIMBadge
                          hasUnreadMessage={hasUnreadMessage}
                          badge={imControlBadge}
                          onBadgeClick={() => setRobotControlModal(true)}
                        >
                          <img
                            src={userInfo[UserPlatformType[userInfo.platform || ''].img] || yakitImg}
                            style={{ width: 24, height: 24, borderRadius: '50%' }}
                          />
                        </UserAvatarIMBadge>
                      </div>
                    </div>
                  </YakitPopover>
                )}
              </>
            ) : (
              <div
                data-testid="user-menu-trigger"
                className={classNames(styles['user-wrapper'], {
                  [styles['user-wrapper-dynamic']]: dynamicConnect,
                })}
                onClick={() => setLoginShow(true)}
              >
                <div className={styles['user-show']}>
                  <UserCircleSolid color="#CCD2DE" size={30} />
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <UserMenuModals
        loginShow={loginShow}
        onCancelLogin={() => setLoginShow(false)}
        usageStatisticsShow={usageStatisticsShow}
        apiKeysInfo={apiKeysInfo}
        apiKeys={apiKeys}
        apiKeysInfoLoading={apiKeysInfoLoading}
        onCloseUsageStatistics={() => setUsageStatisticsShow(false)}
        onUpdateApiKey={onUpdateApiKey}
        onOpenRecharge={() => {
          setUsageStatisticsShow(false)
          setRechargeVisible(true)
        }}
        passwordShow={passwordShow}
        passwordClose={passwordClose}
        onCancelPassword={() => setPasswordShow(false)}
        userInfo={userInfo}
        uploadModalShow={uploadModalShow}
        onCancelUpload={() => setUploadModalShow(false)}
        robotControlModal={robotControlModal}
        onCancelRobotControl={() => setRobotControlModal(false)}
        imControlBadge={imControlBadge}
        imControlStatus={imControlStatus}
        refreshIMControlStatus={refreshIMControlStatus}
        dynamicControlModal={dynamicControlModal}
        onCancelDynamicControl={() => setDynamicControlModal(false)}
        controlMyselfModal={controlMyselfModal}
        onCancelControlMyself={() => setControlMyselfModal(false)}
        controlOtherModal={controlOtherModal}
        onCancelControlOther={() => setControlOtherModal(false)}
        setDynamicControlModal={setDynamicControlModal}
        setControlMyselfModal={setControlMyselfModal}
        setControlOtherModal={setControlOtherModal}
        runDynamicControlRemote={runDynamicControlRemote}
      />
      <CeRechargeModal
        visible={rechargeVisible}
        onClose={() => setRechargeVisible(false)}
        onPaySuccess={() => {
          onUpdateApiKey()
          emiter.emit('onRefreshCommunityApiKeys', '')
        }}
        onNeedLogin={() => {
          setCeUserMenuShow(false)
          setLoginShow(true)
        }}
      />
      <CeRedeemModal
        open={redeemVisible}
        onClose={() => setRedeemVisible(false)}
        onSuccess={() => {
          onUpdateApiKey()
          emiter.emit('onRefreshCommunityApiKeys', '')
        }}
      />
    </div>
  )
})

// 运行节点弹窗内容
interface RunNodeContProp {
  runNodeModalVisible: boolean
  onClose: () => void
}

const initRunNodeModalParams = {
  ipOrdomain: '',
  port: '',
  nodename: '',
}

const RunNodeModal: React.FC<RunNodeContProp> = (props) => {
  const { t } = useI18nNamespaces(['layout', 'yakitUi'])
  const { runNodeModalVisible, onClose } = props
  const [visible, setVisible] = useState(false)
  const [form] = Form.useForm()
  const [params, setParams] = useState<{ ipOrdomain: string; port: string; nodename: string }>(initRunNodeModalParams)
  const { hasRunNodeInList, setRunNodeList, firstRunNodeFlag, setFirstRunNodeFlag } = useRunNodeStore()

  useEffect(() => {
    setVisible(runNodeModalVisible)
  }, [runNodeModalVisible])

  // 表单字段改变回调
  const onValuesChange = useMemoizedFn((changedValues, allValues) => {
    const key = Object.keys(changedValues)[0]
    const value = allValues[key]
    setParams({ ...params, [key]: value.trim() })
  })

  const onOKFun = useMemoizedFn(async () => {
    try {
      if (!params.ipOrdomain || !params.port || !params.nodename) {
        throw Error(t('RunNodeModal.inputNodeParamsError'))
      }
      if (hasRunNodeInList(JSON.stringify(params))) {
        throw Error(t('RunNodeModal.duplicateNodeRunning'))
      }
      const res = await yakitApp.generateRunNode({
        ipOrdomain: params.ipOrdomain,
        port: params.port,
        nodename: params.nodename,
      })
      setRunNodeList(JSON.stringify(params), res + '')
      yakitNotify('success', t('RunNodeModal.startNodeSuccess'))
      !firstRunNodeFlag && setFirstRunNodeFlag(true)
      onCloseModal()
    } catch (error) {
      yakitFailed(error + '')
    }
  })

  const onCloseModal = useMemoizedFn(() => {
    setParams(initRunNodeModalParams)
    form.setFieldsValue(initRunNodeModalParams)
    onClose()
  })

  return (
    <YakitModal
      title={t('RunNodeModal.runNode')}
      width={600}
      maskClosable={false}
      closable={true}
      open={visible}
      okText={t('YakitButton.confirm')}
      onCancel={onCloseModal}
      onOk={onOKFun}
    >
      <div>
        <div style={{ fontSize: 12, color: '#85899e', marginBottom: 10 }}>
          {t('RunNodeModal.runNodeDesc', { edition: getReleaseEditionName() })}
        </div>
        <Form
          form={form}
          colon={false}
          onSubmitCapture={(e) => e.preventDefault()}
          labelCol={{ span: 6 }}
          wrapperCol={{ span: 18 }}
          initialValues={{ ...params }}
          style={{ height: '100%' }}
          onValuesChange={onValuesChange}
        >
          <Form.Item
            label={t('RunNodeModal.platformIpDomain')}
            name="ipOrdomain"
            style={{ marginBottom: 4 }}
            rules={[{ required: true, message: t('RunNodeModal.platformIpDomain') }]}
          >
            <YakitInput placeholder={t('RunNodeModal.platformIpDomain')} maxLength={100} showCount />
          </Form.Item>
          <Form.Item
            label={t('RunNodeModal.platformPort')}
            name="port"
            style={{ marginBottom: 4 }}
            rules={[{ required: true, message: t('RunNodeModal.platformPort') }]}
          >
            <YakitInput placeholder={t('RunNodeModal.platformPort')} maxLength={50} showCount />
          </Form.Item>
          <Form.Item
            label={t('RunNodeModal.nodeName')}
            name="nodename"
            style={{ marginBottom: 4 }}
            rules={[{ required: true, message: t('RunNodeModal.nodeName') }]}
          >
            <YakitInput placeholder={t('RunNodeModal.nodeName')} maxLength={50} showCount />
          </Form.Item>
        </Form>
      </div>
    </YakitModal>
  )
}

interface UIOpSettingProp {
  /** 当前引擎模式 */
  engineMode: YaklangEngineMode
  /** yaklang引擎切换启动模式 */
  onEngineModeChange: (type: YaklangEngineMode) => any
  typeCallback: (type: YakitSettingCallbackType) => any
  /** 录屏token（用于停止录屏） */
  token: string
  /** 是否正在录屏 */
  isRecording: boolean
  /** 操作系统类型（截屏仅 macOS/Windows 支持，主进程未在 Linux 注册处理器） */
  system: YakitSystem
  /** 当前项目是临时项目时展示「保存为新项目」 */
  canSaveTemporaryProject?: boolean
}

const DBCacheManager = (t: TFunction) => {
  if (SystemInfo.mode === 'local') {
    return {
      key: 'db-cache-manager',
      label: t('FuncDomain.dbCacheManager'),
      children: [
        { key: 'invalidCache', label: t('FuncDomain.invalidCache') },
        { key: 'reclaimDatabaseSpace', label: t('FuncDomain.reclaimDatabaseSpace') },
      ],
    }
  }
  return {
    key: 'db-cache-manager',
    label: t('FuncDomain.dbCacheManager'),
    children: [{ key: 'invalidCache', label: t('FuncDomain.invalidCache') }],
  }
}

/** 录屏/截屏菜单项：一级「录屏」点击与二级「录屏」效果相同；截屏仅 macOS/Windows 提供入口 */
const GetScreenAndScreenshotMenuItems = (
  t: TFunction,
  isRecording: boolean,
  screenshotLoading: boolean,
  fullScreenshotLoading: boolean,
  system: YakitSystem,
): YakitMenuItemProps[] => {
  const items: YakitMenuItemProps[] = [
    {
      key: 'screen',
      label: isRecording ? (
        <span className={styles['stop-screen-menu-item']}>{t('FuncDomain.stopScreen')}</span>
      ) : (
        t('FuncDomain.screen')
      ),
      children: [
        {
          key: 'screenCap',
          label: isRecording ? (
            <div className={styles['stop-screen-menu-item']}>{t('FuncDomain.stopScreen')}</div>
          ) : (
            <div className={styles['screen-and-screenshot-menu-item']}>
              <span>{t('FuncDomain.screen')}</span>
            </div>
          ),
        },
        { key: 'screen-recorder', label: t('FuncDomain.screenRecorder') },
      ],
    },
  ]
  // 主进程仅在 macOS/Windows 注册 activate-screenshot 处理器，Linux 下不展示截屏入口
  if (system === 'Darwin' || system === 'Windows_NT') {
    const withLoading = (label: string, loading: boolean) => (
      <div className={styles['screen-and-screenshot-menu-item']}>
        <span>{label}</span>
        {loading && (
          <div className={styles['icon-loading-wrapper']} onClick={(e) => e.stopPropagation()}>
            <LoadingOutlined className={styles['icon-hover-style']} />
          </div>
        )}
      </div>
    )
    items.push({
      key: 'screenshot',
      label: t('FuncDomain.screenshot'),
      children: [
        { key: 'screenshot-select', label: withLoading(t('FuncDomain.screenshotSelect'), screenshotLoading) },
        {
          key: 'screenshot-fullscreen',
          label: withLoading(t('FuncDomain.screenshotFullscreen'), fullScreenshotLoading),
        },
      ],
    })
  }
  return items
}

/** 受版本限制的试验性入口：Memfit 全部保留，Yakit 企业版额外开放 AI Agent 和知识库 */
const RESTRICTED_EXPERIMENTAL_MENU_KEYS = new Set([
  'bas-chaosmaker',
  'debug-monaco-editor',
  'ai-agent',
  'ai-repository',
  'memory-base',
])

const GetUIOpSettingMenu = (
  t: TFunction,
  isRecording: boolean,
  screenshotLoading: boolean,
  fullScreenshotLoading: boolean,
  system: YakitSystem,
  isPerformanceSampling: boolean,
  canSaveTemporaryProject: boolean,
) => {
  // 便携版
  if (isEnpriTraceAgent()) {
    return [
      {
        key: 'pcapfix',
        label: t('FuncDomain.pcapfix'),
      },
      DBCacheManager(t),
      {
        key: 'link',
        label: t('FuncDomain.link'),
        children: [
          { label: t('FuncDomain.local'), key: 'local' },
          { label: t('FuncDomain.remote'), key: 'remote' },
        ],
      },
      { type: 'divider' },
      {
        key: 'performance-sampling',
        label: isPerformanceSampling ? (
          <span className={styles['stop-screen-menu-item']}>{t('FuncDomain.stopPerformanceSampling')}</span>
        ) : (
          t('FuncDomain.performanceSampling')
        ),
      },
      {
        key: 'logs',
        label: t('FuncDomain.logs'),
        children: [
          { label: t('FuncDomain.renderLog'), key: 'renderLog' },
          { label: t('FuncDomain.engineLog'), key: 'engineLog' },
          { label: t('FuncDomain.printLog'), key: 'printLog' },
          { type: 'divider' },
          {
            key: 'crash-log',
            label: t('FuncDomain.crashLog'),
          },
        ],
      },
      {
        key: 'diagnose-network',
        label: t('FuncDomain.diagnoseNetwork'),
      },
      ...GetScreenAndScreenshotMenuItems(t, isRecording, screenshotLoading, fullScreenshotLoading, system),
      { type: 'divider' },
      {
        key: 'settings',
        label: t('FuncDomain.settings'),
      },
      { type: 'divider' },
      {
        key: 'official_website',
        label: t('HelpDoc.officialWebsite'),
      },
      {
        key: 'Github',
        label: 'Github',
        children: [
          { label: t('HelpDoc.featureRequest'), key: 'feature_request' },
          { label: 'BUG', key: 'report_bug' },
        ],
      },
      {
        key: 'aboutUs',
        label: t('HelpDoc.aboutUs'),
      },
    ]
  }

  // 默认社区版
  return [
    {
      key: 'pcapfix',
      label: t('FuncDomain.pcapfix'),
    },
    {
      key: 'project',
      label: t('FuncDomain.project'),
      children: [
        { label: t('FuncDomain.changeProject'), key: 'changeProject' },
        { label: t('FuncDomain.encryptionProject'), key: 'encryptionProject' },
        { label: t('FuncDomain.plaintextProject'), key: 'plaintextProject' },
        ...(canSaveTemporaryProject
          ? [{ label: t('FuncDomain.saveTemporaryProject'), key: 'saveTemporaryProject' }]
          : []),
      ],
    },
    DBCacheManager(t),
    {
      key: 'cve-database',
      label: t('FuncDomain.cveDatabase'),
      children: [
        { label: t('FuncDomain.cveDatabaseAllUpdate'), key: 'cve-database-all-update' },
        { label: t('FuncDomain.cveDatabaseDifferentialUpdate'), key: 'cve-database-differential-update' },
      ],
    },
    {
      key: 'explab',
      label: t('FuncDomain.explab'),
      children: [
        {
          key: 'bas-chaosmaker',
          label: t('FuncDomain.basChaosmaker'),
        },
        {
          key: 'debug-monaco-editor',
          label: t('FuncDomain.debugMonacoEditor'),
        },
        {
          key: 'vulinbox-manager',
          label: t('FuncDomain.vulinboxManager'),
        },
        {
          key: 'debug-traffic-analize',
          label: t('FuncDomain.debugTrafficAnalize'),
        },
        {
          key: 'run-node',
          label: t('FuncDomain.runNode'),
        },
        {
          key: 'webshell-manager',
          label: t('FuncDomain.webshellManager'),
        },
        {
          key: 'mcp',
          label: t('GlobalState.mcp'),
          children: [
            { key: 'mcp-toggle', label: t('GlobalState.mcpToggle') },
            { key: 'mcp-history', label: t('GlobalState.mcpHistory') },
          ],
        },
        { key: 'ai-agent', label: 'AI Agent' },
        { key: 'ssa-result-diff', label: 'ssa-result-diff' },
        { key: 'ai-repository', label: t('FuncDomain.aiRepository') },
        { key: 'ssa-compile-history', label: t('FuncDomain.ssaCompileHistory') },
        { key: 'c-headers', label: t('FuncDomain.cHeaders') },
        { key: 'memory-base', label: t('FuncDomain.memoryBase') },
      ].filter(
        (item) =>
          isMemfit() ||
          !RESTRICTED_EXPERIMENTAL_MENU_KEYS.has(item.key) ||
          (isYakit() && isEnpriTrace() && (item.key === 'ai-agent' || item.key === 'ai-repository')),
      ),
    },
    {
      key: 'link',
      label: t('FuncDomain.link'),
      children: [
        { label: t('FuncDomain.local'), key: 'local' },
        { label: t('FuncDomain.remote'), key: 'remote' },
      ],
    },
    {
      key: 'refreshMenu',
      label: t('FuncDomain.refreshMenu'),
    },
    { type: 'divider' },
    {
      key: 'performance-sampling',
      label: isPerformanceSampling ? (
        <span className={styles['stop-screen-menu-item']}>{t('FuncDomain.stopPerformanceSampling')}</span>
      ) : (
        t('FuncDomain.performanceSampling')
      ),
    },
    {
      key: 'logs',
      label: t('FuncDomain.logs'),
      children: [
        { label: t('FuncDomain.renderLog'), key: 'renderLog' },
        { label: t('FuncDomain.engineLog'), key: 'engineLog' },
        { label: t('FuncDomain.printLog'), key: 'printLog' },
        { type: 'divider' },
        {
          key: 'crash-log',
          label: t('FuncDomain.crashLog'),
        },
      ],
    },
    {
      key: 'diagnose-network',
      label: t('FuncDomain.diagnoseNetwork'),
    },
    ...GetScreenAndScreenshotMenuItems(t, isRecording, screenshotLoading, fullScreenshotLoading, system),
    { type: 'divider' },
    {
      key: 'settings',
      label: t('FuncDomain.settings'),
    },
    { type: 'divider' },
    {
      key: 'official_website',
      label: t('HelpDoc.officialWebsite'),
    },
    {
      key: 'Github',
      label: 'Github',
      children: [
        { label: t('HelpDoc.featureRequest'), key: 'feature_request' },
        { label: 'BUG', key: 'report_bug' },
      ],
    },
    {
      key: 'aboutUs',
      label: t('HelpDoc.aboutUs'),
    },
  ].filter((item) => item)
}

const PerformanceSamplingController: React.FC = () => {
  const { t } = useI18nNamespaces(['home', 'layout'])
  const performanceModalRef = useRef<any>(null)
  const performanceModalLoading = useRef(false)
  const performanceParamsRef = useRef<{ timeout: string }>({ timeout: '10' })
  const { performanceSamplingInfo, setPerformanceSamplingLog, setSampling } = usePerformanceSampling()
  const [streamInfo, debugPluginStreamEvent] = useHoldGRPCStream({
    taskName: 'debug-plugin',
    apiKey: 'DebugPlugin',
    token: performanceSamplingInfo.token,
    onEnd: () => {
      debugPluginStreamEvent.stop()
      setSampling(false)
    },
  })
  const streamInfoCom = useCampare(streamInfo)
  useEffect(() => {
    try {
      if (
        streamInfo.progressState.length &&
        streamInfo.progressState[0].id === 'main' &&
        streamInfo.progressState[0].progress === 1
      ) {
        const logs: PerformanceSamplingLog[] = []
        streamInfo.logState.forEach((item) => {
          if (item.level === 'file') {
            const { title, path, dir } = JSONParseLog(item.data, { page: 'FuncDomain', fun: 'useEffect' }) || {}
            logs.push({ title, path, dir })
          }
        })
        setPerformanceSamplingLog(logs)
        yakitNotify('success', t('FuncDomain.samplingDone'))
      }
    } catch (error) {
      setPerformanceSamplingLog([])
    }
  }, [streamInfoCom])

  const handlePerformanceSampling = useMemoizedFn(() => {
    if (performanceSamplingInfo.isPerformanceSampling) return
    if (performanceModalRef.current || performanceModalLoading.current) return // 已有弹窗或正在请求
    performanceModalLoading.current = true
    grpcFetchLocalPluginDetail({ Name: '核心引擎性能采样' }, true)
      .then((res) => {
        const samplingPlugin = res
        const requiredParams = samplingPlugin.Params.filter((item) => item.Required && item.Field === 'timeout').map(
          (item) => {
            item.TypeVerbose = 'uint'
            return item
          },
        )
        let initRequiredFormValue: CustomPluginExecuteFormValue = {}
        samplingPlugin.Params.forEach((ele) => {
          const value = getValueByType(ele.DefaultValue, ele.TypeVerbose)
          initRequiredFormValue = {
            ...initRequiredFormValue,
            [ele.Field]: value,
          }
        })
        const m = showYakitModal({
          title: (modalT) => modalT('FuncDomain.performanceSampling'),
          width: 400,
          closable: true,
          centered: true,
          maskClosable: false,
          content: (
            <PerformanceSampleForm
              onPerformanceParams={(params) => {
                performanceParamsRef.current = params
              }}
              initRequiredFormValue={initRequiredFormValue}
              requiredParams={requiredParams}
            ></PerformanceSampleForm>
          ),
          okButtonProps: { icon: <PlaySolid color="currentColor" /> },
          onOkText: (modalT) => modalT('FuncDomain.startSampling'),
          onOk: () => {
            const yakExecutorParams: YakExecutorParam[] = []
            initRequiredFormValue['timeout'] = Number(performanceParamsRef.current.timeout) || 0
            if (!initRequiredFormValue['timeout']) {
              yakitNotify('error', t('FuncDomain.samplingTimeoutMustBePositive'))
              return
            }
            const executeParams: DebugPluginRequest = {
              Code: '',
              PluginType: samplingPlugin.Type,
              Input: '',
              HTTPRequestTemplate: {} as HTTPRequestBuilderParams,
              ExecParams: yakExecutorParams,
              PluginName: samplingPlugin.ScriptName,
            }
            executeParams.ExecParams = getYakExecutorParam({ ...initRequiredFormValue })
            setPerformanceSamplingLog([])
            debugPluginStreamEvent.reset()
            apiDebugPlugin({
              params: executeParams,
              token: performanceSamplingInfo.token,
              pluginCustomParams: samplingPlugin.Params,
            }).then(() => {
              debugPluginStreamEvent.start()
              setSampling(true)
              m.destroy()
              performanceModalRef.current = null
              performanceModalLoading.current = false
            })
          },
          onCancel: () => {
            m.destroy()
            performanceModalRef.current = null
            performanceModalLoading.current = false
          },
        })
        performanceModalRef.current = m
      })
      .catch(() => {
        performanceModalLoading.current = false
        yakitNotify('info', t('FuncDomain.samplingPluginNotFound', { name: '核心引擎性能采样' }))
      })
  })
  const cancelPerformanceSampling = useMemoizedFn(() => {
    // cancel 后主进程不再转发 end，需本地收尾
    debugPluginStreamEvent.cancel()
    debugPluginStreamEvent.stop()
    debugPluginStreamEvent.reset()
    setSampling(false)
  })
  useEffect(() => {
    emiter.on('performanceSampling', handlePerformanceSampling)
    emiter.on('cancelPerformanceSampling', cancelPerformanceSampling)
    return () => {
      emiter.off('cancelPerformanceSampling', cancelPerformanceSampling)
      emiter.off('performanceSampling', handlePerformanceSampling)
      setSampling(false)
    }
  }, [])
  return null
}

const UIOpSetting: React.FC<UIOpSettingProp> = React.memo((props) => {
  const {
    engineMode,
    onEngineModeChange,
    typeCallback,
    token,
    isRecording,
    system,
    canSaveTemporaryProject = false,
  } = props
  const { t } = useI18nNamespaces(['home', 'layout'])
  const [runNodeModalVisible, setRunNodeModalVisible] = useState<boolean>(false)
  const [show, setShow] = useState<boolean>(false)
  const [dataBaseUpdateVisible, setDataBaseUpdateVisible] = useState<boolean>(false)
  const [available, setAvailable] = useState(false) // cve数据库是否可用
  const [isDiffUpdate, setIsDiffUpdate] = useState(false)
  const { dynamicStatus } = useYakitDynamicStatus()
  const { delTemporaryProject } = useTemporaryProjectStore()
  const [reclaimHint, setReclaimHint] = useState<boolean>(false)
  const { setRecording } = useScreenRecorder()
  const { performanceSamplingInfo } = usePerformanceSampling()
  /** 选区截屏的 loading */
  const [screenshotLoading, setScreenshotLoading] = useState<boolean>(false)
  /** 截全屏的 loading */
  const [fullScreenshotLoading, setFullScreenshotLoading] = useState<boolean>(false)
  const fullScreenshotCapturing = useRef(false)

  const captureFullScreenshot = useMemoizedFn(async () => {
    if (fullScreenshotCapturing.current) return
    fullScreenshotCapturing.current = true
    setFullScreenshotLoading(true)
    try {
      // 等 Popover 离场动效（antd zoom-big，约 0.2s）结束后再截取，避免把淡出中的菜单拍进截图
      await new Promise<void>((resolve) => setTimeout(resolve, 250))
      const result = await yakitScreenshot.captureAndSave()
      const savedPath = (
        <span
          role="button"
          tabIndex={0}
          title={t('Screenshot.openFileLocated')}
          style={{ color: 'var(--Colors-Use-Main-Primary)', cursor: 'pointer', wordBreak: 'break-all' }}
          onClick={() =>
            yakitShell
              .openSpecifiedFile(result.path)
              .catch((error) => failed(t('Screenshot.openFileFailed', { error: String(error) })))
          }
        >
          {result.path}
        </span>
      )
      // 复制成功才声明已进剪贴板；失败时一条 warning 同时说明已保存和剪贴板错误，避免先后两条互相矛盾
      if (result.clipboardCopied) {
        yakitNotify('success', {
          message: t('Screenshot.saved'),
          description: savedPath,
        })
      } else {
        yakitNotify('warning', {
          message: t('Screenshot.clipboardFailed', { error: result.clipboardError || '' }),
          description: savedPath,
        })
      }
    } catch (error) {
      failed(t('Screenshot.failed', { error: String(error) }))
    } finally {
      fullScreenshotCapturing.current = false
      setFullScreenshotLoading(false)
    }
  })

  useShortcutKeyTrigger('screenshotFullscreen', captureFullScreenshot)

  useEffect(() => {
    onIsCVEDatabaseReady()
  }, [])
  const onIsCVEDatabaseReady = useMemoizedFn(() => {
    yakitEngine
      .isCVEDatabaseReady()
      .then((rsp: { Ok: boolean; Reason: string; ShouldUpdate: boolean }) => {
        setAvailable(rsp.Ok)
      })
      .catch((err) => {
        yakitFailed('IsCVEDatabaseReady失败：' + err)
      })
  })

  // #region 崩溃日志收集
  const [crashLogVisible, setCrashLogVisible] = useState<boolean>(false)
  const crashLogParamsRef = useRef<{
    params: DebugPluginRequest
    pluginCustomParams?: YakParamProps[]
  }>()
  const handleCrashLog = () => {
    grpcFetchLocalPluginDetail({ Name: '崩溃日志收集' }, true)
      .then((res) => {
        const executeParams: DebugPluginRequest = {
          Code: '',
          PluginType: res.Type,
          Input: '',
          HTTPRequestTemplate: {} as HTTPRequestBuilderParams,
          ExecParams: [],
          PluginName: res.ScriptName,
        }
        crashLogParamsRef.current = {
          params: executeParams,
          pluginCustomParams: res.Params,
        }
        setCrashLogVisible(true)
      })
      .catch(() => {
        yakitNotify('info', t('FuncDomain.crashLogPluginNotFound', { name: '崩溃日志收集' }))
      })
  }
  // #endregion

  const menuSelect = useMemoizedFn((type: string) => {
    if (show) setShow(false)
    switch (type) {
      // 网卡权限修复
      case 'pcapfix':
        showPcapPermission()
        return
      // 项目管理
      case 'changeProject':
      case 'encryptionProject':
      case 'plaintextProject':
      case 'saveTemporaryProject':
        typeCallback(type)
        return
      // 数据库与缓存管理
      case 'invalidCache':
        invalidCacheAndUserData(delTemporaryProject)
        return
      case 'reclaimDatabaseSpace':
        setReclaimHint(true)
        return
      // CVE 数据库
      case 'cve-database-all-update':
        setDataBaseUpdateVisible(true)
        setIsDiffUpdate(false)
        return
      case 'cve-database-differential-update':
        setDataBaseUpdateVisible(true)
        setIsDiffUpdate(true)
        return
      // 试验性功能
      case 'bas-chaosmaker':
        addToTab('**chaos-maker')
        return
      case 'debug-monaco-editor':
        addToTab('**debug-monaco-editor')
        return
      case 'vulinbox-manager':
        addToTab('**vulinbox-manager')
        return
      case 'debug-traffic-analize':
        addToTab('**beta-debug-traffic-analize')
        return
      case 'run-node':
        setRunNodeModalVisible(true)
        return
      case 'webshell-manager':
        addToTab('**webshell-manager')
        return
      case 'mcp':
      case 'mcp-toggle':
        emiter.emit('openPage', JSON.stringify({ route: YakitRoute.Settings, params: { anchor: 'yak-mcp' } }))
        return
      case 'mcp-history':
        emiter.emit('menuOpenPage', JSON.stringify({ route: YakitRoute.MCP_History }))
        return
      case 'ai-agent':
        emiter.emit('menuOpenPage', JSON.stringify({ route: YakitRoute.AI_Agent }))
        return
      case 'ssa-result-diff':
        emiter.emit('menuOpenPage', JSON.stringify({ route: YakitRoute.Ssa_Result_Diff }))
        return
      case 'ai-repository':
        emiter.emit('menuOpenPage', JSON.stringify({ route: YakitRoute.AI_REPOSITORY }))
        return
      case 'ssa-compile-history':
        emiter.emit('menuOpenPage', JSON.stringify({ route: YakitRoute.SSA_Compile_History }))
        return
      case 'c-headers':
        emiter.emit('menuOpenPage', JSON.stringify({ route: YakitRoute.C_Headers }))
        return
      case 'memory-base':
        emiter.emit('menuOpenPage', JSON.stringify({ route: YakitRoute.AI_Memory }))
        return
      // 切换连接模式
      case 'local':
        if (dynamicStatus.isDynamicStatus) {
          warn(t('UIOpSetting.remoteModeCannotModify'))
          return
        }
        if (type === engineMode) {
          warn(t('UIOpSetting.alreadyLocalMode'))
          return
        }
        onEngineModeChange(type)
        return
      case 'remote':
        if (dynamicStatus.isDynamicStatus) {
          warn(t('UIOpSetting.remoteModeCannotModify'))
          return
        }
        onEngineModeChange(type)
        return
      // 刷新菜单
      case 'refreshMenu':
        yakitUILayout.refreshMainMenu()
        return
      // 性能采样
      case 'performance-sampling':
        emiter.emit(performanceSamplingInfo.isPerformanceSampling ? 'cancelPerformanceSampling' : 'performanceSampling')
        break
      // 日志收集
      case 'renderLog':
        grpcOpenRenderLogFolder()
        return
      case 'engineLog':
        grpcOpenEngineLogFolder()
        return
      case 'printLog':
        grpcOpenPrintLogFolder()
        return
      case 'crash-log':
        handleCrashLog()
        break
      // 网络诊断
      case 'diagnose-network':
        addToTab('**diagnose-network')
        return
      // 录屏
      case 'screenCap':
      case 'screen':
        if (isRecording) {
          setRecording(false)
          yakitUILayout.cancelScreenRecorder(token)
        } else {
          yakitUILayout.requestOpenScreenCapModal()
        }
        return
      case 'screen-recorder':
        addToTab('**screen-recorder')
        return
      // 选区截屏：一级标题与二级「选区截屏」同效
      case 'screenshot':
      case 'screenshot-select':
        if (screenshotLoading) return
        setScreenshotLoading(true)
        setTimeout(() => {
          yakitUILayout.activateScreenshot()
          setTimeout(() => setScreenshotLoading(false), 1000)
        }, 250)
        return
      // 截全屏
      case 'screenshot-fullscreen':
        void captureFullScreenshot()
        return
      // 全局设置
      case 'settings':
        emiter.emit('openPage', JSON.stringify({ route: YakitRoute.Settings, params: { anchor: 'general' } }))
        break
      // 官网
      case 'official_website':
        yakitShell.openExternal(isMemfit() ? WebsiteGV.MemfitWebsite : WebsiteGV.YakHelpDocAddress)
        return
      // Github
      case 'feature_request':
        yakitShell.openExternal(`https://github.com/yaklang/yakit/issues/new?template=feature_request.yml`)
        return
      case 'report_bug':
        yakitShell.openExternal(`https://github.com/yaklang/yakit/issues/new?template=bug_report.yml`)
        return
      // 关于我们
      case 'aboutUs':
        yakitShell.openExternal(WebsiteGV.AboutUsWebsite)
        return
      default:
        return
    }
  })
  useEffect(() => {
    emiter.on('onUIOpSettingMenuSelect', menuSelect)
    return () => {
      emiter.off('onUIOpSettingMenuSelect', menuSelect)
    }
  }, [])

  const menu = (
    <YakitMenu
      width={206}
      submenuWidth={142}
      selectedKeys={[]}
      data={
        GetUIOpSettingMenu(
          t,
          isRecording,
          screenshotLoading,
          fullScreenshotLoading,
          system,
          performanceSamplingInfo.isPerformanceSampling,
          canSaveTemporaryProject,
        ) as YakitMenuItemProps[]
      }
      popupClassName={styles['ui-op-submenu']}
      onClick={({ key }) => menuSelect(key)}
      parentTitleClick
    />
  )

  return (
    <>
      <YakitPopover
        classNames={{ root: classNames(styles['ui-op-dropdown'], styles['ui-op-setting-dropdown']) }}
        placement={'bottom'}
        content={menu}
        open={show}
        onOpenChange={(visible) => setShow(visible)}
        trigger="click"
      >
        <div data-testid="ui-op-setting-trigger" className={styles['ui-op-btn-wrapper']}>
          <div className={classNames(styles['op-btn-body'], { [styles['op-btn-body-hover']]: show })}>
            <DotsCircleHorizontalOutlined
              className={classNames(styles['size-style'], show ? styles['icon-hover-style'] : styles['icon-style'])}
            />
          </div>
        </div>
      </YakitPopover>
      <React.Suspense fallback={null}>
        <DatabaseUpdateModal
          available={available}
          visible={dataBaseUpdateVisible}
          setVisible={setDataBaseUpdateVisible}
          latestMode={isDiffUpdate}
        />
      </React.Suspense>
      <RunNodeModal runNodeModalVisible={runNodeModalVisible} onClose={() => setRunNodeModalVisible(false)} />
      <YakitHint
        visible={reclaimHint}
        title={t('HomeCom.reclaimDatabaseSpaceTitle')}
        content={t('HomeCom.reclaimDatabaseSpaceCont')}
        onOk={() => {
          setReclaimHint(false)
          emiter.emit('openEngineLinkWin', 'reclaimDatabaseSpace_start')
        }}
        onCancel={() => {
          setReclaimHint(false)
        }}
      />
      {crashLogVisible && (
        <CrashLogModal
          crashLogParams={crashLogParamsRef.current}
          onClose={() => {
            setCrashLogVisible(false)
          }}
        ></CrashLogModal>
      )}
    </>
  )
})

interface UIDevTool {
  onDevToolRefresh: () => void
}
const UIDevTool: React.FC<UIDevTool> = React.memo((props) => {
  const { onDevToolRefresh } = props
  const [show, setShow] = useState<boolean>(false)

  const { delTemporaryProject } = useTemporaryProjectStore()

  const menuSelect = useMemoizedFn(async (type: string) => {
    switch (type) {
      case 'devtool':
        yakitApp.triggerDevtool()
        return
      case 'reload':
        await delTemporaryProject()
        onDevToolRefresh()
        setTimeout(() => {
          yakitApp.reload()
        }, 1000)
        return
      case 'reloadCache':
        await delTemporaryProject()
        onDevToolRefresh()
        setTimeout(() => {
          yakitApp.reloadWithCacheBypass()
        }, 1000)
        return

      default:
        return
    }
  })

  const menu = (
    <YakitMenu
      width={206}
      selectedKeys={undefined}
      data={[
        {
          key: 'devtool',
          label: '控制台',
        },
        {
          key: 'reload',
          label: '刷新',
        },
        {
          key: 'reloadCache',
          label: '强制刷新',
        },
      ]}
      onClick={({ key }) => menuSelect(key)}
    ></YakitMenu>
  )

  return (
    <YakitPopover
      classNames={{ root: classNames(styles['ui-op-dropdown'], styles['ui-op-setting-dropdown']) }}
      placement={'bottom'}
      trigger={'click'}
      content={menu}
      onOpenChange={(visible) => setShow(visible)}
    >
      <div className={styles['ui-op-btn-wrapper']}>
        <div className={classNames(styles['op-btn-body'], { [styles['op-btn-body-hover']]: show })}>
          <UISettingSvgIcon className={show ? styles['icon-hover-style'] : styles['icon-style']} />
        </div>
      </div>
    </YakitPopover>
  )
})

interface UIOpUpdateProps {
  /** 公共属性 */
  version: string
  lastVersion: string
  role?: string | null
  updateContent?: string
  onDownload: (type: 'yakit' | 'yaklang' | 'intranetYakit') => any
  onUpdateEdit?: (type: 'yakit' | 'yaklang') => any
  isUpdate: boolean

  /** yakit属性 */
  isUpdateWait?: boolean // 是否已下载未安装
  onResetUpdateWait?: () => void

  /** yaklang属性 */
  localVersion?: string // 本地引擎文件版本
  moreYaklangVersionList?: string[] // 更多引擎版本列表
  isRemoteMode?: boolean // 是否为远程模式
  onNoticeShow?: (visible: boolean) => void
  isUpdateYakit?: boolean // 下载引擎之前判断yakit是否需要先更新
  /** 当前引擎构建类型：full 标准 / slim 轻量（仅 Yakit 有意义） */
  engineBuildType?: 'full' | 'slim'
  // 是否为内网版本
  intranet?: boolean
  fetchIntranetYakitVersion?: (v: boolean) => void
}

/** @name Yakit版本以及更新内容 */
const UIOpUpdateYakit: React.FC<UIOpUpdateProps> = React.memo((props) => {
  const {
    version,
    lastVersion,
    isUpdate,
    isUpdateWait,
    onDownload,
    role,
    updateContent = '',
    onUpdateEdit,
    intranet,
    onResetUpdateWait,
    fetchIntranetYakitVersion,
  } = props

  // 是否可编辑
  const isShowModify = useMemo(() => {
    if (intranet) return false // 内网版不允许编辑
    if (isCommunityEdition() && role === 'superAdmin') return true
    if (isEnpriTrace() && role === 'admin') return true
    return false
  }, [role])

  const content: string[] = useMemo(() => {
    if (updateContent) {
      const strs = updateContent.split('\n')
      return strs
    }
    return []
  }, [updateContent])

  const versionTitle = useMemoizedFn(() => {
    if (isCommunityEdition()) {
      return '社区版'
    } else {
      if (intranet) return '内网版'
      return '官方版'
    }
  })

  const handleOpenPath = useMemoizedFn(async () => {
    const EditionName = getReleaseEditionName().replace(/\s+/g, '')
    const cleanVersion = removePrefixV(lastVersion || version)
    const filename = `${EditionName}-${cleanVersion}`
    try {
      const fileExists = await yakitShell.checkYakitInstallFile(filename)
      if (fileExists) {
        yakitShell.openYakitPath()
      } else {
        onResetUpdateWait?.()
      }
    } catch (error) {
      yakitFailed(`${error}`)
    }
  })

  return (
    <div
      className={classNames(styles['version-update-wrapper'], {
        [styles['version-has-update']]: isUpdate && !isUpdateWait,
      })}
    >
      <div className={styles['update-header-wrapper']}>
        <div className={styles['header-info']}>
          <div className={styles['update-icon']}>
            <YakitSolid color="white" size={20} />
          </div>
          <div>
            <div className={styles['update-title']}>
              {`${versionTitle()} ${getReleaseEditionName()} ${removePrefixV(lastVersion || version)}`}{' '}
              {intranet && fetchIntranetYakitVersion && (
                <RefreshOutlined onClick={() => fetchIntranetYakitVersion(true)} color="currentColor" />
              )}
            </div>
            <div className={styles['update-time']}>{`当前版本: ${removePrefixV(version)}`}</div>
          </div>
        </div>

        <div className={styles['header-btn']}>
          {isUpdateWait ? (
            <YakitButton onClick={handleOpenPath}>{`安装 `}</YakitButton>
          ) : lastVersion === '' ? (
            '获取失败'
          ) : isUpdate ? (
            <div className={styles['update-btn']} onClick={() => onDownload(intranet ? 'intranetYakit' : 'yakit')}>
              <CloudDownloadOutlined color="var(--Colors-Use-Main-Primary)" size={16} style={{ marginRight: 4 }} />
              立即下载
            </div>
          ) : (
            '已是最新'
          )}
          {isShowModify && (
            <div
              className={styles['edit-func']}
              onClick={() => {
                if (onUpdateEdit) onUpdateEdit('yakit')
              }}
            >
              <PencilAltOutlined className={styles['edit-icon']} color="currentColor" />
            </div>
          )}
        </div>
      </div>
      {!intranet && (
        <div className={styles['update-content-wrapper']}>
          <div
            className={classNames({
              [styles['update-content']]: !isShowModify,
              [styles['update-admin-content']]: isShowModify,
            })}
          >
            {content.length === 0 ? (
              <div className={isShowModify ? styles['empty-content'] : ''}>管理员未编辑更新通知</div>
            ) : (
              content.map((item, index) => {
                return (
                  <div key={index} className={classNames({ [styles['paragraph-spacing']]: index !== 0 })}>
                    {item}
                  </div>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
})
/** @name Yaklang引擎版本 */
const UIOpUpdateYaklang: React.FC<UIOpUpdateProps> = React.memo((props) => {
  const {
    version,
    lastVersion,
    localVersion = '',
    moreYaklangVersionList = [],
    isRemoteMode = false,
    onDownload,
    role,
    updateContent = '',
    onUpdateEdit,
    onNoticeShow = () => {},
    isUpdate,
    isUpdateYakit,
    engineBuildType = 'full',
  } = props

  const [updateHint, setUpdateHint] = useState<boolean>(false)
  const [moreVersionPopShow, setMoreVersionPopShow] = useState<boolean>(false)
  /** 判断连接引擎版本和本地引擎文件版本是否相同，不同提示是否重新启动引擎 */
  const isKillEngine = useMemo(() => {
    return (
      localVersion &&
      removePrefixV(localVersion) !== removePrefixV(version) &&
      removePrefixV(localVersion) === removePrefixV(lastVersion) &&
      !isUpdate
    )
  }, [localVersion, version, lastVersion, isUpdate])

  const content: string[] = useMemo(() => {
    if (updateContent) {
      const strs = updateContent.split('\n')
      return strs
    }
    return []
  }, [updateContent])

  const isShowModify = useMemo(() => {
    if (isCommunityEdition() && role === 'superAdmin') return true
    if (isEnpriTrace() && role === 'admin') return true
    return false
  }, [role])

  const showSlimBadge = isYakit() && engineBuildType === 'slim'

  const versionTextMaxWidth = useMemo(() => {
    // 更多版本 立即更新 管理员编辑
    if (isUpdate && isShowModify) return 150
    // 更多版本 获取失败 管理员编辑
    if (!lastVersion && isShowModify) return 175
    // 更多版本 立即更新
    if (isUpdate) return 179
    // 更多版本 已是最新 管理员编辑
    if (lastVersion && !isUpdate && !isKillEngine && isShowModify) return 170
    // 更多版本 其他
    return 190
  }, [isUpdate, isShowModify, lastVersion, isKillEngine])

  return (
    <div
      className={classNames(styles['version-update-wrapper'], {
        [styles['version-has-update']]: !isRemoteMode && (isUpdate || isKillEngine),
      })}
    >
      <div className={styles['update-header-wrapper']}>
        <div className={styles['header-info']}>
          <div className={styles['update-icon']}>
            <img src={YakitLogo} width={30} />
          </div>
          <div
            style={{
              width: versionTextMaxWidth,
            }}
          >
            <div className={styles['update-title']}>{`Yaklang ${removePrefixV(lastVersion || version)}`}</div>
            <div className={styles['update-time']}>
              {`当前版本: ${removePrefixV(version)}`}
              {showSlimBadge ? <span className={styles['engine-build-type-tag']}>轻量</span> : null}
            </div>
          </div>
        </div>

        <div className={styles['header-btn']}>
          {isRemoteMode ? (
            <>{isUpdate && '远程连接无法更新'}</>
          ) : (
            <>
              <YakitPopover
                open={moreVersionPopShow}
                classNames={{ root: styles['more-versions-popover'] }}
                placement="bottomLeft"
                trigger="click"
                content={
                  <MoreYaklangVersion
                    moreYaklangVersionList={moreYaklangVersionList}
                    currentBuildType={engineBuildType}
                    onClosePop={() => {
                      setMoreVersionPopShow(false)
                      onNoticeShow(false)
                    }}
                  />
                }
                onOpenChange={(visible) => {
                  setMoreVersionPopShow(visible)
                }}
              >
                <div className={styles['more-version-btn']}>更多版本</div>
              </YakitPopover>
              {isUpdate && (
                <div
                  className={styles['update-btn']}
                  onClick={() => {
                    if (isUpdateYakit) {
                      onNoticeShow(false)
                      setUpdateHint(true)
                    } else {
                      onDownload('yaklang')
                    }
                  }}
                >
                  <CloudDownloadOutlined color="var(--Colors-Use-Main-Primary)" size={16} style={{ marginRight: 4 }} />
                  立即更新
                </div>
              )}
              <YakitHint
                visible={updateHint}
                title="更新提示"
                content={`更新${getReleaseEditionName()}可同步更新引擎，建议先更新${getReleaseEditionName()}`}
                okButtonText={`更新${getReleaseEditionName()}`}
                cancelButtonText="更新引擎"
                footerExtra={
                  <YakitButton
                    size="max"
                    type="outline2"
                    onClick={() => {
                      setUpdateHint(false)
                    }}
                  >
                    取消
                  </YakitButton>
                }
                onOk={() => {
                  setUpdateHint(false)
                  onDownload('yakit')
                }}
                onCancel={() => {
                  setUpdateHint(false)
                  onDownload('yaklang')
                }}
              />
              {isKillEngine && <YakitButton onClick={() => yakitEngine.killOldEngineProcess()}>{`更新 `}</YakitButton>}
              {!lastVersion ? '获取失败' : !isUpdate && !isKillEngine && '已是最新'}
            </>
          )}
          {isShowModify && (
            <div
              className={styles['edit-func']}
              onClick={() => {
                if (onUpdateEdit) onUpdateEdit('yaklang')
              }}
            >
              <PencilAltOutlined className={styles['edit-icon']} color="currentColor" />
            </div>
          )}
        </div>
      </div>
      <div className={styles['update-content-wrapper']}>
        <div
          className={classNames({
            [styles['update-content']]: !isShowModify,
            [styles['update-admin-content']]: isShowModify,
          })}
        >
          {content.length === 0 ? (
            <div className={isShowModify ? styles['empty-content'] : ''}>管理员未编辑更新通知</div>
          ) : (
            content.map((item, index) => {
              return (
                <div key={index} className={classNames({ [styles['paragraph-spacing']]: index !== 0 })}>
                  {item}
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
})

interface MoreYaklangVersionProps {
  moreYaklangVersionList: string[]
  currentBuildType?: 'full' | 'slim'
  onClosePop: (visible: boolean) => void
}
/** @name 更多Yaklang版本 */
export const MoreYaklangVersion: React.FC<MoreYaklangVersionProps> = React.memo((props) => {
  const { moreYaklangVersionList, currentBuildType = 'full', onClosePop } = props
  const { t } = useI18nNamespaces(['layout'])
  const [versionList, setVersionList] = useState<string[]>(moreYaklangVersionList)
  const [searchVersionVal, setSearchVersionVal] = useState<string>('')
  const [searchVersionList, setSearchVersionList] = useState<string[]>([])
  /** 仅 Yakit 开放轻量版本选择；IRify/Memfit 不展示 */
  const showSlimOption = isYakit()
  const [engineBuildType, setEngineBuildType] = useState<'full' | 'slim'>(() => {
    if (!showSlimOption) return 'full'
    if (isCommunityYakit() || currentBuildType === 'slim') return 'slim'
    return 'full'
  })

  useEffect(() => {
    setVersionList(moreYaklangVersionList)
  }, [moreYaklangVersionList])

  useEffect(() => {
    if (!showSlimOption) {
      setEngineBuildType('full')
      return
    }
    // 社区版默认停在轻量。已经装的是全量也不改回全量选项；轻量包不存在时的回退在主进程下载。
    if (isCommunityYakit()) return
    setEngineBuildType(currentBuildType === 'slim' ? 'slim' : 'full')
  }, [currentBuildType, showSlimOption])

  const onSearchVersion = (version: string) => {
    setSearchVersionVal(version)
    const arr = versionList.filter((v) => v.includes(version))
    setSearchVersionList(arr)
  }

  const renderVersionList = useMemo(() => {
    const base = searchVersionVal ? searchVersionList : versionList
    // 轻量选项只给正式/预发版本，去掉 dev/。选中后请求 slim/；产物没有时主进程再下同版本全量，这里不改选项。
    if (showSlimOption && engineBuildType === 'slim') {
      return base.filter((v) => !v.startsWith('dev'))
    }
    return base
  }, [searchVersionVal, searchVersionList, versionList, showSlimOption, engineBuildType])

  const versionListItemClick = (version: string) => {
    onClosePop(false)
    const downloadVersion = showSlimOption && engineBuildType === 'slim' ? `slim/${version}` : version
    emiter.emit(
      'downYaklangSpecifyVersion',
      JSON.stringify({
        version: downloadVersion,
        killPssText: {
          title: '替换引擎，需关闭所有本地进程',
          content:
            showSlimOption && engineBuildType === 'slim'
              ? '确认下载并安装此轻量版本引擎，将会关闭所有引擎，包括正在连接的本地引擎进程，同时页面将进入加载页。'
              : '确认下载并安装此版本引擎，将会关闭所有引擎，包括正在连接的本地引擎进程，同时页面将进入加载页。',
        },
      }),
    )
  }

  return (
    <div className={styles['more-versions-popover-content']}>
      {showSlimOption && (
        <div className={styles['engine-build-type-header']}>
          <YakitRadioButtons
            size="small"
            buttonStyle="solid"
            value={engineBuildType}
            onChange={(e) => setEngineBuildType(e.target.value)}
            options={[
              { label: t('MoreYaklangVersion.slimVersion'), value: 'slim' },
              { label: t('MoreYaklangVersion.standardVersion'), value: 'full' },
            ]}
          />
          <Tooltip title={t('MoreYaklangVersion.slimVersionTip')}>
            <YakitButton type="text2" icon={<QuestionMarkCircleOutlined color="currentColor" />} size="small" />
          </Tooltip>
        </div>
      )}
      <div className={styles['search-version-header']}>
        <YakitInput
          value={searchVersionVal}
          size="middle"
          prefix={<SearchOutlined className="search-icon" color="currentColor" />}
          onChange={(e) => onSearchVersion(e.target.value.trim())}
        />
      </div>
      <div className={styles['version-list-wrap']}>
        {renderVersionList.length ? (
          <>
            {renderVersionList.map((v, index) => (
              <div className={styles['version-list-item']} key={index} onClick={() => versionListItemClick(v)}>
                {v}
                {showSlimOption && engineBuildType === 'slim' ? (
                  <YakitTag color="warning" size="small">
                    {t('MoreYaklangVersion.slim')}
                  </YakitTag>
                ) : null}
              </div>
            ))}
          </>
        ) : (
          <YakitEmpty></YakitEmpty>
        )}
      </div>
    </div>
  )
})

interface UIOpNoticeProp {
  isEngineLink: boolean
  isRemoteMode: boolean
}

export interface UpdateContentProp {
  version: string
  content: string
}

export interface FetchUpdateContentProp {
  type: 'yakit' | 'yaklang'
}

export interface FetchEnpriTraceUpdateContentProp {
  version: string
}

export interface UpdateEnpriTraceInfoProps {
  version: string
}

interface SetUpdateContentProp extends FetchUpdateContentProp {
  updateContent: string
  // 默认为yakit
  source?: VersionSource
}

export const UIOpNotice: React.FC<UIOpNoticeProp> = React.memo((props) => {
  const { isEngineLink, isRemoteMode } = props
  const { t, i18nRefresh } = useI18nNamespaces(['layout', 'yakitUi', 'components'])

  const { userInfo } = useStore()

  const [show, setShow] = useState<boolean>(false)

  /** Yakit版本号 */
  const [yakitVersion, setYakitVersion] = useState<string>('dev')
  const [yakitLastVersion, setYakitLastVersion] = useState<string>('')

  /** Yaklang引擎版本号 */
  const [yaklangVersion, setYaklangVersion] = useState<string>('dev') // 当前连接引擎的版本号
  const [yaklangLastVersion, setYaklangLastVersion] = useState<string>('') // 官方推荐的最新版
  const [yaklangLocalVersion, setYaklangLocalVersion] = useState<string>('') // 本地引擎文件版本号
  const [yaklangBuildType, setYaklangBuildType] = useState<'full' | 'slim'>('full') // 当前引擎标准/轻量

  /** 更多引擎列表 */
  const [moreYaklangVersionList, setMoreYaklangVersionList] = useState<string[]>([]) // 更多引擎版本list

  // 是否低于主推引擎版本
  const lowerYaklangLastVersion = useMemo(() => {
    // 如果是远程模式，不显示更新
    if (isRemoteMode) return false
    if (!moreYaklangVersionList.length) return false
    if (!yaklangLastVersion) return false
    const versionList = moreYaklangVersionList.map(removePrefixV)
    const index1 = versionList.indexOf(removePrefixV(yaklangLastVersion))
    const index2 = versionList.indexOf(removePrefixV(yaklangVersion))
    if (index2 === -1) return true
    if (index2 > index1) return true
    return false
  }, [isRemoteMode, moreYaklangVersionList, yaklangLastVersion, yaklangVersion])

  const [communityYakitContent, setCommunityYakitContent] = useState<UpdateContentProp>({ version: '', content: '' })
  const [communityYaklangContent, setCommunityYaklangContent] = useState<UpdateContentProp>({
    version: '',
    content: '',
  })

  const communityYakit: string = useMemo(() => {
    if (!yakitLastVersion) return ''
    const lastVersion = removePrefixV(yakitLastVersion)
    const contentVersion = removePrefixV(communityYakitContent.version)
    if (lastVersion === contentVersion) return communityYakitContent.content
    return ''
  }, [yakitLastVersion, communityYakitContent])
  const communityYaklang: string = useMemo(() => {
    if (!yaklangLastVersion) return ''
    const lastVersion = removePrefixV(yaklangLastVersion)
    const contentVersion = removePrefixV(communityYaklangContent.version)
    if (lastVersion === contentVersion) return communityYaklangContent.content
    return ''
  }, [yaklangLastVersion, communityYaklangContent])

  /** 是否启动检测更新 */
  const [isCheck, setIsCheck] = useState<boolean>(true)

  /**获取社区版yakit&yaklang更新内容 */
  const fetchYakitAndYaklangVersionInfo = useMemoizedFn(() => {
    return NetWorkApi<any, API.YakVersionsInfoResponse>({
      method: 'get',
      url: 'yak/versions/info',
      params: {
        source: getCurrentVersionSource(),
      },
    })
      .then((res: API.YakVersionsInfoResponse) => {
        if (!res) return
        const data = res.data || []
        try {
          data.forEach((item) => {
            if (item.type === 'yakit') {
              const content: UpdateContentProp = JSONParseLog(item.content, {
                page: 'FuncDomain',
                fun: 'fetchYakitAndYaklangVersionInfo-yakit',
              })
              setCommunityYakitContent({ ...content })
            } else if (item.type === 'yaklang') {
              const content: UpdateContentProp = JSONParseLog(item.content, {
                page: 'FuncDomain',
                fun: 'fetchYakitAndYaklangVersionInfo-yaklang',
              })
              setCommunityYaklangContent({ ...content })
            }
          })
        } catch (error) {}
      })
      .catch((err) => {})
  })

  const isUpdateEnpriTraceRef = useRef<boolean>(true)
  const { eeSystemConfig } = useEeSystemConfig()
  const [isShowEnpriTraceUpdateVisible, setShowEnpriTraceUpdateVisible] = useState<boolean>(false)
  const [intranetHintLoading, setIntranetHintLoading] = useState<boolean>(false)
  // 是否从内网读取版本号
  const [isIntranet, setIsIntranet] = useState<boolean>(false)
  // 内网版号
  const [yakitLastIntranetVersion, setYakitLastIntranetVersion] = useState<string>('')
  // 内网版是否下载中
  const [isYakitIntranetDownloading, setYakitIntranetDownloading] = useState<boolean>(false)
  // 内网版下载后的文件路径，仅安装按钮回调使用，不参与渲染
  const yakitIntranetFilePathRef = useRef<string>('')

  const onDownloadFinish = useMemoizedFn((filePath: string, status: boolean) => {
    // 下载完成后的处理逻辑
    if (status) {
      yakitIntranetFilePathRef.current = filePath
      setShowEnpriTraceUpdateVisible(true)
      setIsIntranetYakitUpdateWait(true)
    }
    setYakitIntranetDownloading(false)
  })
  // 后台隐藏下载内网版
  const [_, { onDownloadStart }] = useDownloadYakit({ onDownloadFinish })

  useDebounceEffect(
    () => {
      if (!isEnpriTrace()) return
      // 是否从内网读取版本号
      let intranet = false
      eeSystemConfig.forEach((item) => {
        if (item.configName === 'clientUpdateType' && item.isOpen) {
          intranet = true
        }
      })
      if (isIntranet && intranet) {
        fetchIntranetYakitVersion()
      } else {
        setIsIntranet(intranet)
      }
    },
    [eeSystemConfig],
    { wait: 200 },
  )

  // 获取最新内网版本号
  const fetchIntranetYakitVersion = useMemoizedFn((isShowInfo: boolean = false) => {
    if (isIntranet) {
      // 从内网读取版本号
      return grpcFetchIntranetYakitVersion()
        .then((filePath: string) => {
          const data = parseIntranetYakitVersionFromPath(filePath, getReleaseEditionName())

          // 企业版初次进入时 如若配置文件为强制更新则隐藏下载更新内容后弹出提示框
          if (isUpdateEnpriTraceRef.current && data.length > 0) {
            const isUpdateYakit = hasNewerVersion(data, yakitVersion)
            // 是否强制更新
            let forceUpdate = false
            eeSystemConfig.forEach((item) => {
              if (item.configName === 'forceUpdate') {
                forceUpdate = item.isOpen
              }
            })
            if (isUpdateYakit && forceUpdate) {
              isUpdateEnpriTraceRef.current = false
              setYakitIntranetDownloading(true)
              onDownloadStart()
            }
          }
          setYakitLastIntranetVersion(data)
          if (isShowInfo) {
            info('内网版版本号刷新成功')
          }
        })
        .catch(() => {
          isShowInfo && yakitNotify('error', '获取版本失败')
        })
    }
    isShowInfo && yakitNotify('error', '获取版本失败')
    return Promise.resolve()
  })

  useUpdateEffect(() => {
    fetchIntranetYakitVersion()
  }, [isIntranet])

  /** 获取最新Yakit版本号 */
  const fetchYakitLastVersion = useMemoizedFn(() => {
    /** 社区版埋点 */
    if (isCommunityEdition()) visitorsStatisticsFun()
    return grpcFetchLatestYakitVersion(undefined, true)
      .then((data: string) => {
        setYakitLastVersion(data)
      })
      .catch(() => {
        setYakitLastVersion('')
      })
  })
  /** 获取最新官方推荐Yaklang版本号和本地版本号 */
  const fetchYaklangLastVersion = useMemoizedFn(() => {
    const latest = grpcFetchLatestYakVersion(true)
      .then((data: string) => {
        setYaklangLastVersion(data)
      })
      .catch((err) => {
        setYaklangLastVersion('')
      })
    if (isRemoteMode) return latest
    const local = grpcFetchLocalYakVersion(true)
      .then((data: string) => {
        !isRemoteMode && setYaklangLocalVersion(data)
      })
      .catch(() => {})
    return Promise.all([latest, local])
  })
  /** 获取更多Yaklang引擎版本 */
  const fetchMoreYaklangLastVersion = useMemoizedFn(() => {
    return yakitEngine
      .fetchYaklangVersionList()
      .then((data: string) => {
        const arr = data.split('\n').filter((v) => v)
        const devPrefix: string[] = []
        const noPrefix: string[] = []
        arr.forEach((item) => {
          if (item.startsWith('dev')) {
            devPrefix.push(item)
          } else {
            noPrefix.push(item)
          }
        })
        setMoreYaklangVersionList(noPrefix.concat(devPrefix))
      })
      .catch((err) => {
        setMoreYaklangVersionList([])
      })
  })
  const [refreshing, setRefreshing] = useState(false)
  const refreshingRef = useRef(false)
  const refreshUnmountedRef = useRef(false)
  const refreshStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** 手动刷新更新通知：版本号、更新内容和更多引擎列表 */
  const refreshUpdateNotice = useMemoizedFn(() => {
    if (refreshingRef.current) return
    refreshingRef.current = true
    setRefreshing(true)
    const startedAt = Date.now()
    Promise.all([
      fetchYakitAndYaklangVersionInfo(),
      fetchYakitLastVersion(),
      fetchYaklangLastVersion(),
      fetchMoreYaklangLastVersion(),
      fetchIntranetYakitVersion(),
    ])
      .catch(() => {})
      .finally(() => {
        const stop = () => {
          refreshStopTimerRef.current = null
          refreshingRef.current = false
          if (!refreshUnmountedRef.current) setRefreshing(false)
        }
        if (refreshUnmountedRef.current) return
        // 请求太快时也至少转一会儿，避免看起来像没点上
        const remain = 500 - (Date.now() - startedAt)
        if (remain > 0) refreshStopTimerRef.current = setTimeout(stop, remain)
        else stop()
      })
  })
  useEffect(() => {
    refreshUnmountedRef.current = false
    return () => {
      refreshUnmountedRef.current = true
      if (refreshStopTimerRef.current) {
        clearTimeout(refreshStopTimerRef.current)
        refreshStopTimerRef.current = null
      }
    }
  }, [])

  /** 接收当前正在连接引擎的版本号 */
  useEffect(() => {
    if (isEngineLink) {
      const cleanup = yakitEngine.onYakVersion((data: string) => {
        setYaklangVersion(data || 'dev')
      })
      return () => {
        cleanup()
      }
    }
  }, [isEngineLink])

  /** 获取当前引擎是标准版还是轻量版（仅 Yakit） */
  useEffect(() => {
    if (!isEngineLink || !isYakit() || !yaklangVersion || yaklangVersion === 'dev') {
      setYaklangBuildType('full')
      return
    }
    yakitEngine
      .fetchYakEngineBuildType(yaklangVersion)
      .then((type) => {
        setYaklangBuildType(type === 'slim' ? 'slim' : 'full')
      })
      .catch(() => {
        setYaklangBuildType('full')
      })
  }, [isEngineLink, yaklangVersion])

  useEffect(() => {
    if (!isEngineLink) {
      setYakitLastVersion('')
      setYaklangVersion('dev')
      setYaklangLastVersion('')
      setYaklangLocalVersion('')
      setMoreYaklangVersionList([])
      return
    }
    // 获取是否 启动检测更新 的缓存状态
    getLocalValue(LocalGV.NoAutobootLatestVersionCheck).then((val: boolean) => {
      setIsCheck(val)
    })
    grpcFetchLocalYakitVersion(true).then((v: string) => setYakitVersion(`v${v}`))
    yakitEngine.requestYakVersion()
    return startIdleVisibleInterval(
      () => {
        fetchYakitAndYaklangVersionInfo()
        fetchYakitLastVersion()
        fetchYaklangLastVersion()
        fetchMoreYaklangLastVersion()
      },
      60000,
      { runImmediately: true },
    )
  }, [isEngineLink])

  // intranetYakit为内网Yakit
  const onDownload = useMemoizedFn((type: 'yakit' | 'yaklang' | 'intranetYakit') => {
    setShow(false)
    if (['yakit', 'intranetYakit'].includes(type)) {
      emiter.emit('activeUpdateYakitOrYaklang', type)
    } else {
      emiter.emit(
        'downYaklangSpecifyVersion',
        JSON.stringify({ version: toDefaultYakEngineDownloadVersion(yaklangLastVersion) }),
      )
    }
  })

  const [isYakitUpdateWait, setIsYakitUpdateWait] = useState<boolean>(false)
  const [isIntranetYakitUpdateWait, setIsIntranetYakitUpdateWait] = useState<boolean>(false)
  /** 监听 yakit 下载后不安装，在 UI 上提示安装按钮 */
  useEffect(() => {
    const onsetIsYakitUpdateWait = () => {
      setIsYakitUpdateWait(true)
    }
    const onsetIsYakitIntranetUpdateWait = () => {
      setIsIntranetYakitUpdateWait(true)
    }
    emiter.on('downloadedYakitFlag', onsetIsYakitUpdateWait)
    emiter.on('downloadedYakitIntranetFlag', onsetIsYakitIntranetUpdateWait)
    return () => {
      emiter.off('downloadedYakitFlag', onsetIsYakitUpdateWait)
      emiter.off('downloadedYakitIntranetFlag', onsetIsYakitIntranetUpdateWait)
    }
  }, [])

  const [editLoading, setEditLoading] = useState<boolean>(false)
  const [editShow, setEditShow] = useState<{ visible: boolean; type: 'yakit' | 'yaklang' }>({
    visible: false,
    type: 'yakit',
  })
  const [editInfo, setEditInfo] = useState<string>('')
  const UpdateContentEdit = useMemoizedFn((type: 'yakit' | 'yaklang') => {
    if (editShow.visible) return
    setEditInfo(type === 'yakit' ? communityYakit : communityYaklang)
    setEditShow({ visible: true, type: type })
    setShow(false)
  })
  const onSubmitEdit = useMemoizedFn(() => {
    if (editShow.type === 'yakit' && yakitLastVersion.length === 0) {
      warn(t('FuncDomain.noYakitLatestVersion', { edition: getReleaseEditionName() }))
      return
    }
    if (editShow.type !== 'yakit' && yaklangLastVersion.length === 0) {
      warn(t('FuncDomain.noYaklangLatestVersion'))
      return
    }
    setEditLoading(true)
    const params: SetUpdateContentProp = {
      type: editShow.type,
      updateContent: JSON.stringify({
        version: editShow.type === 'yakit' ? yakitLastVersion : yaklangLastVersion,
        content: editInfo || '',
      }),
      source: getCurrentVersionSource(),
    }

    NetWorkApi<SetUpdateContentProp, API.ActionSucceeded>({
      method: 'post',
      url: 'yak/versions',
      data: params,
    })
      .then((res) => {
        info(t('FuncDomain.updateContentSuccess'))
        fetchYakitAndYaklangVersionInfo()
        if (editShow.type === 'yakit') fetchYakitLastVersion()
        else fetchYaklangLastVersion()
        setTimeout(() => setEditShow({ visible: false, type: 'yakit' }), 100)
      })
      .catch((e) => failed(t('YakitNotification.updateContentFailed', { error: e })))
      .finally(() => {
        setTimeout(() => setEditLoading(false), 300)
      })
  })

  const isUpdateYakit = hasNewerVersion(yakitLastVersion, yakitVersion)
  const isUpdateYakitIntranet = hasNewerVersion(yakitLastIntranetVersion, yakitVersion)
  const isUpdateYaklang = lowerYaklangLastVersion
  const isUpdate = isUpdateYakitIntranet || isUpdateYakit || isUpdateYaklang

  const notice = useMemo(() => {
    return (
      <div className={styles['ui-op-plus-wrapper']}>
        <div className={styles['ui-op-notice-body']}>
          <div className={styles['notice-version-header']}>
            <div className={styles['notice-version-title-wrap']}>
              <span className={styles['notice-version-title']}>更新通知</span>
              <button
                type="button"
                title={t('YakitButton.refresh')}
                aria-label={t('YakitButton.refresh')}
                aria-busy={refreshing}
                className={classNames(styles['notice-refresh'], { [styles['notice-refreshing']]: refreshing })}
                onClick={refreshUpdateNotice}
              >
                <RefreshOutlined color="currentColor" className={refreshing ? 'icon-rotate-animation' : undefined} />
              </button>
            </div>
            <div className={styles['switch-title']}>
              启动检测更新
              <YakitSwitch
                style={{ marginLeft: 4 }}
                showInnerText={true}
                size="large"
                checked={!isCheck}
                onChange={(val: boolean) => {
                  setLocalValue(LocalGV.NoAutobootLatestVersionCheck, !val)
                  setIsCheck(!val)
                }}
              />
            </div>
          </div>

          <div className={styles['notice-version-wrapper']}>
            <div className={styles['version-wrapper']}>
              {/* 企业版内网Yakit更新 - 无需显示更新内容 */}
              {isEnpriTrace() && !isYakitIntranetDownloading && (
                <UIOpUpdateYakit
                  version={yakitVersion}
                  lastVersion={yakitLastIntranetVersion}
                  isUpdateWait={isIntranetYakitUpdateWait}
                  onDownload={onDownload}
                  role={userInfo.role}
                  isUpdate={isUpdateYakitIntranet}
                  intranet={true}
                  onResetUpdateWait={() => setIsIntranetYakitUpdateWait(false)}
                  fetchIntranetYakitVersion={fetchIntranetYakitVersion}
                />
              )}

              <UIOpUpdateYakit
                version={yakitVersion}
                lastVersion={yakitLastVersion}
                isUpdateWait={isYakitUpdateWait}
                onDownload={onDownload}
                role={userInfo.role}
                updateContent={communityYakit}
                onUpdateEdit={UpdateContentEdit}
                isUpdate={isUpdateYakit}
                onResetUpdateWait={() => setIsYakitUpdateWait(false)}
              />
              <UIOpUpdateYaklang
                version={yaklangVersion}
                lastVersion={yaklangLastVersion}
                localVersion={yaklangLocalVersion}
                moreYaklangVersionList={moreYaklangVersionList}
                isRemoteMode={isRemoteMode}
                onDownload={onDownload}
                role={userInfo.role}
                updateContent={communityYaklang}
                onUpdateEdit={UpdateContentEdit}
                onNoticeShow={setShow}
                isUpdate={isUpdateYaklang}
                isUpdateYakit={isUpdateYakit}
                engineBuildType={yaklangBuildType}
              />
            </div>
            <div className={styles['history-version']}>
              <div
                className={styles['content-style']}
                onClick={() => yakitShell.openExternal(WebsiteGV.YakitHistoryVersionAddress)}
              >
                <GitHubSolid className={styles['icon-style']} /> 历史版本
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }, [
    isCheck,
    userInfo.role,
    isYakitIntranetDownloading,
    yakitVersion,
    yakitLastIntranetVersion,
    isIntranetYakitUpdateWait,
    isUpdateYakitIntranet,
    yakitLastVersion,
    isYakitUpdateWait,
    communityYakit,
    isUpdateYakit,
    yaklangVersion,
    yaklangLastVersion,
    yaklangLocalVersion,
    moreYaklangVersionList,
    isRemoteMode,
    communityYaklang,
    isUpdateYaklang,
    yaklangBuildType,
    refreshUpdateNotice,
    refreshing,
    i18nRefresh,
  ])

  const [__, taskModalInfo, taskErrModalInfo, debugTaskEvent] = useEETaskNotificationHook({})
  useEffect(() => {
    debugTaskEvent.startT()
  }, [userInfo.isLogin])

  return (
    <YakitPopover
      classNames={{ root: classNames(styles['ui-op-dropdown'], styles['ui-op-plus-dropdown']) }}
      placement={'bottomRight'}
      trigger={'click'}
      content={notice}
      open={show}
      onOpenChange={(visible) => {
        if (isShowEnpriTraceUpdateVisible) return
        if (editShow.visible) setShow(false)
        else setShow(visible)
      }}
    >
      <YakitButton radius type={isUpdate ? 'primary' : 'secondary2'} size="small">
        {isUpdate ? t('FuncDomain.update') : yakitVersion}
      </YakitButton>
      <YakitModal
        title={
          editShow.type === 'yakit'
            ? `${getReleaseEditionName()} ${removePrefixV(yakitLastVersion)} 更新通知`
            : `Yaklang ${removePrefixV(yaklangLastVersion)} 更新通知`
        }
        centered={true}
        closable={true}
        type="white"
        size="large"
        open={editShow.visible}
        cancelButtonProps={{ loading: editLoading }}
        okButtonProps={{ loading: editLoading }}
        onCancel={() => setEditShow({ visible: false, type: 'yakit' })}
        onOk={onSubmitEdit}
        bodyStyle={{ padding: '16px 24px' }}
      >
        <div>
          <YakitInput.TextArea
            rows={10}
            value={editInfo}
            onChange={(e) => setEditInfo(e.target.value)}
          ></YakitInput.TextArea>
        </div>
      </YakitModal>

      <YakitModal
        type="white"
        size="large"
        open={isShowEnpriTraceUpdateVisible}
        title={`检测到 内网版 ${getReleaseEditionName()} 版本升级`}
        children={`检测到有新版本${removePrefixV(yakitLastIntranetVersion)}，请立即更新`}
        onCancel={() => {
          setShowEnpriTraceUpdateVisible(false)
        }}
        maskClosable={false}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, width: '100%' }}>
            <YakitButton size="max" type="outline1" onClick={() => yakitShell.openYakitPath()}>
              打开路径
            </YakitButton>
            <YakitButton
              loading={intranetHintLoading}
              size="max"
              onClick={() => {
                setIntranetHintLoading(true)
                yakitShell
                  .installIntranetYakit(yakitIntranetFilePathRef.current)
                  .then(() => {
                    setShowEnpriTraceUpdateVisible(false)
                  })
                  .catch((e) => {
                    failed(`内网版更新失败：${e}`)
                  })
                  .finally(() => {
                    setIntranetHintLoading(false)
                  })
              }}
            >
              立即更新
            </YakitButton>
          </div>
        }
      />

      {/* 任务通知 */}
      <YakitHint
        visible={taskModalInfo.visible}
        title={taskModalInfo.title}
        content={
          <React.Suspense fallback={null}>
            <TaskNotification taskList={taskModalInfo.data} />
          </React.Suspense>
        }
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
        content={
          <React.Suspense fallback={null}>
            <TaskErrNotification reNames={taskErrModalInfo.data} />
          </React.Suspense>
        }
        okButtonText={taskErrModalInfo.okButtonText}
        cancelButtonText={taskErrModalInfo.cancelButtonText}
        onOk={debugTaskEvent.coverP}
        onCancel={debugTaskEvent.waitP}
        wrapClassName={styles['task-notification-wrap']}
        width={600}
      />
    </YakitPopover>
  )
})

interface UIOpRiskProp {
  isEngineLink: boolean
}

/** 最新漏洞与风险信息 */
interface LatestRiskInfo {
  Title: string
  Id: number
  CreatedAt: number
  UpdatedAt: number
  Verbose: string
  TitleVerbose: string
  IsRead: boolean
}

interface RisksProps {
  Data: LatestRiskInfo[]
  Total: number
  NewRiskTotal: number
  /**全部未读 */
  Unread: number
}

/** 漏洞与风险等级对应关系 */
const RiskType: { [key: string]: string } = {
  信息: 'info',
  低危: 'low',
  中危: 'middle',
  高危: 'high',
  严重: 'critical',
}
const UIOpRisk: React.FC<UIOpRiskProp> = React.memo((props) => {
  const { isEngineLink } = props

  const [show, setShow] = useState<boolean>(false)

  /** 查询最新漏洞与风险信息节点 */
  const fetchNode = useRef<Risk['Id']>(0)
  const [risks, setRisks] = useState<RisksProps>({
    Data: [],
    Total: 0,
    NewRiskTotal: 0,
    Unread: 0,
  })

  /** 定时器 */
  const timeRef = useRef<(() => void) | null>(null)
  /** 风险详情弹窗（保证同时只存在一个） */
  const riskDetailModalRef = useRef<{ destroy: () => void } | null>(null)
  /** 打开详情中，防止同一次/连续点击叠多个弹窗 */
  const isOpeningDetailRef = useRef(false)

  /** 查询最新的风险数据 */
  const update = useMemoizedFn(() => {
    yakitRisk
      .fetchLatestInfo({ AfterId: fetchNode.current })
      .then((res: RisksProps) => {
        if (
          JSON.stringify(risks.Data) === JSON.stringify(res.Data) &&
          risks.NewRiskTotal === res.NewRiskTotal &&
          risks.Total === res.Total
        ) {
          return
        }

        const risksOjb: RisksProps = {
          Total: res.Total,
          NewRiskTotal: res.NewRiskTotal,
          Unread: res.Unread,
          Data: [...res.Data],
        }
        setRisks({ ...risksOjb })
      })
      .catch(() => {})
  })

  /** 获取最新的漏洞与风险信息(5秒一次) */
  useEffect(() => {
    let cancelled = false
    const clearPoll = () => {
      timeRef.current?.()
      timeRef.current = null
    }
    if (isEngineLink) {
      clearPoll()
      yakitRisk
        .queryRisks({
          Pagination: { Limit: 1, Page: 1, Order: 'desc', OrderBy: 'id' },
        })
        .then((res: QueryGeneralResponse<Risk>) => {
          const { Data } = res
          fetchNode.current = Data.length === 0 ? 0 : Data[0].Id
        })
        .catch((e) => {})
        .finally(() => {
          if (cancelled) return
          update()
          emiter.on('onRefreshQueryNewRisk', update)
          // 以下为兼容以前的引擎 PS:以前的引擎依然为轮询
          if (!serverPushStatus) {
            timeRef.current = startIdleVisibleInterval(() => {
              if (serverPushStatus) {
                clearPoll()
                return
              }
              update()
            }, 5000)
          }
        })
      emiter.on('onRefRisksRead', onRefRisksRead)
      return () => {
        cancelled = true
        clearPoll()
        emiter.off('onRefreshQueryNewRisk', update)
        emiter.off('onRefRisksRead', onRefRisksRead)
      }
    } else {
      clearPoll()
      fetchNode.current = 0
      setRisks({ Data: [], Total: 0, NewRiskTotal: 0, Unread: 0 })
    }
  }, [isEngineLink])

  const onRefRisksRead = useMemoizedFn((res) => {
    try {
      const value = JSONParseLog(res, { page: 'FuncDomain', fun: 'onRefRisksRead' })
      if (value.isAllRead) {
        // 全部已读
        setRisks({
          ...risks,
          Unread: 0,
          NewRiskTotal: 0,
          Data: risks.Data.map((item) => ({ ...item, IsRead: true })),
        })
      } else if (value.Id) {
        // 单条已读
        const newRiskTotal = risks.NewRiskTotal - 1
        const newUnread = risks.Unread - 1
        setRisks({
          ...risks,
          Unread: newUnread > 0 ? newUnread : 0,
          NewRiskTotal: newRiskTotal > 0 ? newRiskTotal : 0,
          Data: risks.Data.map((item) => {
            if (item.Id === value.Id) item.IsRead = true
            return item
          }),
        })
      }
    } catch (error) {}
  })

  /** 单条点击阅读 */
  const singleRead = useMemoizedFn((info: LatestRiskInfo) => {
    if (isOpeningDetailRef.current) return
    isOpeningDetailRef.current = true
    setShow(false)

    yakitRisk
      .setInfoRead({ AfterId: fetchNode.current, Ids: [info.Id] })
      .then(() => {
        const newUnread = risks.Unread - 1 > 0 ? risks.Unread - 1 : 0
        const newRiskTotal = risks.NewRiskTotal - 1 > 0 ? risks.NewRiskTotal - 1 : 0
        setRisks({
          ...risks,
          NewRiskTotal: info.IsRead ? risks.NewRiskTotal : newRiskTotal,
          Unread: info.IsRead ? risks.Unread : newUnread,
          Data: risks.Data.map((item) => {
            if (item.Id === info.Id && item.Title === info.Title) item.IsRead = true
            return item
          }),
        })
      })
      .catch(() => {})
    yakitRisk
      .query({ Id: info.Id })
      .then((res: Risk) => {
        if (!res) return
        riskDetailModalRef.current?.destroy()
        const m = showYakitModal({
          width: '80%',
          title: '详情',
          content: (
            <div style={{ overflow: 'auto', maxHeight: '70vh' }}>
              <React.Suspense fallback={null}>
                {isShowCodeScanDetail(res) ? (
                  <YakitCodeScanRiskDetails info={res} />
                ) : (
                  <YakitRiskDetails info={res} boxStyle={{ height: 400 }} />
                )}
              </React.Suspense>
            </div>
          ),
          onOk: () => {
            m.destroy()
          },
          modalAfterClose: () => {
            if (riskDetailModalRef.current === m) {
              riskDetailModalRef.current = null
            }
          },
        })
        riskDetailModalRef.current = m
      })
      .catch(() => {})
      .finally(() => {
        isOpeningDetailRef.current = false
      })
  })
  /** 全部已读 */
  const allRead = useMemoizedFn(() => {
    yakitRisk
      .setInfoRead({ Ids: [] })
      .then(() => {
        setRisks({
          ...risks,
          Unread: 0,
          NewRiskTotal: 0,
          Data: risks.Data.map((item) => {
            item.IsRead = true
            return item
          }),
        })
        emiter.emit('onRefRiskList')
      })
      .catch(() => {})
  })
  /** 查看全部 */
  const viewAll = useMemoizedFn(() => {
    addToTab(YakitRoute.DB_Risk)
    emiter.emit('onRefRiskList')
  })

  const notice = useMemo(() => {
    return (
      <div className={styles['ui-op-plus-wrapper']}>
        <div className={styles['ui-op-risk-body']}>
          <div className={styles['risk-header']}>
            漏洞和风险统计（共 {risks.Total || 0} 条，其中未读 {risks.Unread || 0} 条）
          </div>

          <div className={styles['risk-info']}>
            {risks.Data.map((item) => {
              const type = RiskType[item.Verbose]
              if (type) {
                return (
                  <div className={styles['risk-info-opt']} key={item.Id} onClick={() => singleRead(item)}>
                    <div className={classNames(styles['opt-icon-style'], styles[`opt-${type}-icon`])}>
                      {item.Verbose}
                    </div>
                    <Badge dot={!item.IsRead} offset={[3, 0]}>
                      <YakitEllipsis text={item.TitleVerbose || item.Title} width={type === 'info' ? 280 : 310} />
                    </Badge>
                  </div>
                )
              } else {
                return (
                  <div className={styles['risk-info-opt']} key={item.Id} onClick={() => singleRead(item)}>
                    <Badge dot={!item.IsRead} offset={[3, 0]}>
                      <YakitEllipsis text={`${item.Title} ${item.Verbose}}`} width={350} />
                    </Badge>
                  </div>
                )
              }
            })}
          </div>

          <div className={styles['risk-footer']}>
            <div className={styles['risk-footer-btn']} onClick={allRead}>
              全部已读
            </div>
            <div className={styles['risk-footer-btn']} onClick={viewAll}>
              查看全部
            </div>
          </div>
        </div>
      </div>
    )
  }, [risks])

  return (
    <YakitPopover
      classNames={{ root: classNames(styles['ui-op-dropdown'], styles['ui-op-plus-dropdown']) }}
      placement={'bottomRight'}
      trigger={'click'}
      content={notice}
      onOpenChange={(visible) => setShow(visible)}
    >
      <div className={styles['ui-op-btn-wrapper']}>
        <div className={classNames(styles['op-btn-body'], { [styles['op-btn-body-hover']]: show })}>
          <Badge count={risks.NewRiskTotal} offset={[2, 15]}>
            <BugOutlined
              className={classNames(styles['size-style'], show ? styles['icon-hover-style'] : styles['icon-style'])}
            />
          </Badge>
        </div>
      </div>
    </YakitPopover>
  )
})
const UIOpIRifyRisk: React.FC<UIOpRiskProp> = React.memo((props) => {
  const { isEngineLink } = props

  const [show, setShow] = useState<boolean>(false)

  /** 查询最新漏洞与风险信息节点 */
  const fetchNode = useRef<number>(0)
  const [risks, setRisks] = useState<QueryNewSSARisksResponse>({
    Data: [],
    Total: 0,
    NewRiskTotal: 0,
    Unread: 0,
  })

  /** 定时器 */
  const timeRef = useRef<(() => void) | null>(null)
  /** 风险详情弹窗（保证同时只存在一个） */
  const riskDetailModalRef = useRef<{ destroy: () => void } | null>(null)
  /** 打开详情中，防止同一次/连续点击叠多个弹窗 */
  const isOpeningDetailRef = useRef(false)

  /** 查询最新的风险数据 */
  const update = useMemoizedFn(() => {
    apiQueryNewSSARisks({
      AfterID: fetchNode.current,
    }).then((res: QueryNewSSARisksResponse) => {
      if (
        JSON.stringify(risks.Data) === JSON.stringify(res.Data) &&
        risks.NewRiskTotal === res.NewRiskTotal &&
        risks.Total === res.Total
      ) {
        return
      }
      setRisks({ ...res })
    })
  })

  /** 获取最新的漏洞与风险信息(5秒一次) */
  useEffect(() => {
    let cancelled = false
    const clearPoll = () => {
      timeRef.current?.()
      timeRef.current = null
    }

    if (isEngineLink) {
      clearPoll()
      apiQuerySSARisks({
        Pagination: {
          Limit: 1,
          Page: 1,
          Order: 'desc',
          OrderBy: 'id',
        },
        Filter: {},
      })
        .then((res) => {
          const { Data } = res
          fetchNode.current = Data.length === 0 ? 0 : Data[0].Id
        })
        .catch((e) => {})
        .finally(() => {
          if (cancelled) return
          update()
          emiter.on('onRefreshQuerySSARisks', update)
          // 以下为兼容以前的引擎 PS:以前的引擎依然为轮询
          if (!serverPushStatus) {
            timeRef.current = startIdleVisibleInterval(() => {
              if (serverPushStatus) {
                clearPoll()
                return
              }
              update()
            }, 5000)
          }
        })
      emiter.on('onRefRisksRead', onRefRisksRead)
      return () => {
        cancelled = true
        clearPoll()
        emiter.off('onRefreshQuerySSARisks', update)
        emiter.off('onRefRisksRead', onRefRisksRead)
      }
    } else {
      clearPoll()
      fetchNode.current = 0
      setRisks({ Data: [], Total: 0, NewRiskTotal: 0, Unread: 0 })
    }
  }, [isEngineLink])

  const onRefRisksRead = useMemoizedFn((res) => {
    try {
      const value = JSONParseLog(res, { page: 'FuncDomain', fun: 'onRefRisksRead-IRify' })
      if (value.isAllRead) {
        // 全部已读
        setRisks({
          ...risks,
          Unread: 0,
          NewRiskTotal: 0,
          Data: risks.Data.map((item) => ({ ...item, IsRead: true })),
        })
      } else if (value.Id) {
        // 单条已读
        const newRiskTotal = risks.NewRiskTotal - 1
        const newUnread = risks.Unread - 1
        setRisks({
          ...risks,
          Unread: newUnread > 0 ? newUnread : 0,
          NewRiskTotal: newRiskTotal > 0 ? newRiskTotal : 0,
          Data: risks.Data.map((item) => {
            if (item.Id === value.Id) item.IsRead = true
            return item
          }),
        })
      }
    } catch (error) {}
  })

  /** 单条点击阅读 */
  const singleRead = useMemoizedFn((info: SSARisk) => {
    if (isOpeningDetailRef.current) return
    isOpeningDetailRef.current = true
    setShow(false)
    apiNewRiskRead({ ID: [info.Id] }).then(() => {
      const newUnread = risks.Unread - 1 > 0 ? risks.Unread - 1 : 0
      const newRiskTotal = risks.NewRiskTotal - 1 > 0 ? risks.NewRiskTotal - 1 : 0
      setRisks({
        ...risks,
        NewRiskTotal: info.IsRead ? risks.NewRiskTotal : newRiskTotal,
        Unread: info.IsRead ? risks.Unread : newUnread,
        Data: risks.Data.map((item) => {
          if (item.Id === info.Id && item.Title === info.Title) item.IsRead = true
          return item
        }),
      })
    })
    apiQuerySSARisks({
      Pagination: { ...genDefaultPagination() },
      Filter: {
        ID: [info.Id],
      },
    })
      .then((res) => {
        if (!res || res.Data.length === 0) return
        riskDetailModalRef.current?.destroy()
        const m = showModal({
          width: '80%',
          title: '详情',
          content: (
            <div style={{ overflow: 'auto', maxHeight: '70vh' }}>
              <React.Suspense fallback={null}>
                <YakitAuditRiskDetails info={res.Data[0]} isShowExtra={true} isExtraClick={() => m.destroy()} />
              </React.Suspense>
            </div>
          ),
          modalAfterClose: () => {
            if (riskDetailModalRef.current === m) {
              riskDetailModalRef.current = null
            }
          },
        })
        riskDetailModalRef.current = m
      })
      .finally(() => {
        isOpeningDetailRef.current = false
      })
  })
  /** 全部已读 */
  const allRead = useMemoizedFn(() => {
    apiNewRiskRead({ ID: [] }).then(() => {
      setRisks({
        ...risks,
        Unread: 0,
        NewRiskTotal: 0,
        Data: risks.Data.map((item) => {
          item.IsRead = true
          return item
        }),
      })
      emiter.emit('onRefAuditRiskList')
    })
  })
  /** 查看全部 */
  const viewAll = useMemoizedFn(() => {
    addToTab(YakitRoute.YakRunner_Audit_Hole)
    emiter.emit('onRefAuditRiskList')
  })

  const notice = useMemo(() => {
    return (
      <div className={styles['ui-op-plus-wrapper']}>
        <div className={styles['ui-op-risk-body']}>
          <div className={styles['risk-header']}>
            漏洞和风险统计（共 {risks.Total || 0} 条，其中未读 {risks.Unread || 0} 条）
          </div>

          <div className={styles['risk-info']}>
            {risks.Data.map((item) => {
              const title = Object.keys(RiskType).filter((key) => RiskType[key] === item.Severity)?.[0]
              if (title) {
                return (
                  <div className={styles['risk-info-opt']} key={item.Id} onClick={() => singleRead(item)}>
                    <div className={classNames(styles['opt-icon-style'], styles[`opt-${item.Severity}-icon`])}>
                      {title}
                    </div>
                    <Badge dot={!item.IsRead} offset={[3, 0]}>
                      <YakitEllipsis
                        text={item.TitleVerbose || item.Title}
                        width={item.Severity === 'info' ? 280 : 310}
                      />
                    </Badge>
                  </div>
                )
              } else {
                return (
                  <div className={styles['risk-info-opt']} key={item.Id} onClick={() => singleRead(item)}>
                    <Badge dot={!item.IsRead} offset={[3, 0]}>
                      <YakitEllipsis text={`${item.Title} ${title}}`} width={350} />
                    </Badge>
                  </div>
                )
              }
            })}
          </div>

          <div className={styles['risk-footer']}>
            <div className={styles['risk-footer-btn']} onClick={allRead}>
              全部已读
            </div>
            <div className={styles['risk-footer-btn']} onClick={viewAll}>
              查看全部
            </div>
          </div>
        </div>
      </div>
    )
  }, [risks])

  return (
    <YakitPopover
      classNames={{ root: classNames(styles['ui-op-dropdown'], styles['ui-op-plus-dropdown']) }}
      placement={'bottomRight'}
      trigger={'click'}
      content={notice}
      open={show}
      onOpenChange={(visible) => setShow(visible)}
    >
      <div className={styles['ui-op-btn-wrapper']}>
        <div className={classNames(styles['op-btn-body'], { [styles['op-btn-body-hover']]: show })}>
          <Badge count={risks.NewRiskTotal} offset={[2, 15]}>
            <BugOutlined
              className={classNames(styles['size-style'], show ? styles['icon-hover-style'] : styles['icon-style'])}
            />
          </Badge>
        </div>
      </div>
    </YakitPopover>
  )
})

/** 引擎 Console 打开方式菜单项 */
const getEngineConsoleMenuChildren = (t: TFunction, consoleType: EngineConsoleOpenType): YakitMenuItemProps[] => [
  {
    label: (
      <div className={styles['engine-console-menu-item']}>
        <span>{t('FuncDomain.engineConsoleFloat')}</span>
        {consoleType === 'float' && <CheckOutlined className={styles['engine-console-menu-check']} />}
      </div>
    ),
    key: 'engine-console-float',
  },
  {
    label: (
      <div className={styles['engine-console-menu-item']}>
        <span>{t('FuncDomain.engineConsoleLeft')}</span>
        {consoleType === 'left' && <CheckOutlined className={styles['engine-console-menu-check']} />}
      </div>
    ),
    key: 'engine-console-left',
  },
  {
    label: (
      <div className={styles['engine-console-menu-item']}>
        <span>{t('FuncDomain.engineConsoleRight')}</span>
        {consoleType === 'right' && <CheckOutlined className={styles['engine-console-menu-check']} />}
      </div>
    ),
    key: 'engine-console-right',
  },
  {
    label: (
      <div className={styles['engine-console-menu-item']}>
        <span>{t('FuncDomain.engineConsoleBottom')}</span>
        {consoleType === 'bottom' && <CheckOutlined className={styles['engine-console-menu-check']} />}
      </div>
    ),
    key: 'engine-console-bottom',
  },
]

interface UIOpEngineConsoleProps {
  /** 打开引擎Console（按指定方式） */
  onOpenConsole: (type: EngineConsoleOpenType) => void
  /** 当前选中的引擎Console打开方式（用于菜单标记） */
  consoleType: EngineConsoleOpenType
}
/** @name 顶栏引擎Console入口：点击终端图标下拉选择打开方式 */
const UIOpEngineConsole: React.FC<UIOpEngineConsoleProps> = React.memo((props) => {
  const { onOpenConsole, consoleType } = props
  const [show, setShow] = useState<boolean>(false)
  const { t } = useI18nNamespaces(['layout'])

  const menuSelect = useMemoizedFn((type: string) => {
    setShow(false)
    switch (type) {
      case 'engine-console-float':
        onOpenConsole('float')
        break
      case 'engine-console-left':
        onOpenConsole('left')
        break
      case 'engine-console-right':
        onOpenConsole('right')
        break
      case 'engine-console-bottom':
        onOpenConsole('bottom')
        break
      default:
        break
    }
  })

  const menu = (
    <YakitMenu
      width={206}
      selectedKeys={[]}
      data={getEngineConsoleMenuChildren(t, consoleType)}
      onClick={({ key }) => menuSelect(key)}
    />
  )

  return (
    <YakitPopover
      classNames={{ root: classNames(styles['ui-op-dropdown'], styles['ui-op-setting-dropdown']) }}
      placement={'bottom'}
      content={menu}
      open={show}
      onOpenChange={(visible) => setShow(visible)}
      trigger={'click'}
    >
      <div data-testid="engine-console-trigger" className={styles['ui-op-btn-wrapper']}>
        <div className={classNames(styles['op-btn-body'], { [styles['op-btn-body-hover']]: show })}>
          <Tooltip placement="bottom" title={t('FuncDomain.engineConsole')}>
            <TerminalOutlined
              size={16}
              className={classNames(styles['size-style'], show ? styles['icon-hover-style'] : styles['icon-style'])}
            />
          </Tooltip>
        </div>
      </div>
    </YakitPopover>
  )
})

interface CrashLogModalProps {
  crashLogParams?: {
    params: DebugPluginRequest
    pluginCustomParams?: YakParamProps[]
  }
  onClose: () => void
}
const CrashLogModal: React.FC<CrashLogModalProps> = (props) => {
  const { crashLogParams, onClose } = props
  const { t } = useI18nNamespaces(['plugin', 'layout', 'yakitUi'])

  const tokenRef = useRef<string>(randomString(40))
  const [executeStatus, setExecuteStatus] = useState<ExpandAndRetractExcessiveState>('default')
  const [runtimeId, setRuntimeId] = useState<string>('')

  const [streamInfo, debugPluginStreamEvent] = useHoldGRPCStream({
    taskName: 'debug-plugin',
    apiKey: 'DebugPlugin',
    token: tokenRef.current,
    onEnd: () => {
      debugPluginStreamEvent.stop()
      setTimeout(() => {
        setExecuteStatus('finished')
      }, 300)
    },
    setRuntimeId: (rId) => {
      yakitNotify('info', t('FuncDomain.debugTaskStarted', { id: rId }))
      setRuntimeId(rId)
    },
  })

  const isExecuting = useCreation(() => {
    if (executeStatus === 'process') return true
    return false
  }, [executeStatus])

  const onStartExecute = useMemoizedFn(() => {
    if (crashLogParams) {
      debugPluginStreamEvent.reset()
      apiDebugPlugin({
        params: crashLogParams.params,
        token: tokenRef.current,
        pluginCustomParams: crashLogParams.pluginCustomParams,
      }).then(() => {
        debugPluginStreamEvent.start()
        setExecuteStatus('process')
      })
    }
  })

  useEffect(() => {
    onStartExecute()
  }, [])

  const onCancel = useMemoizedFn(() => {
    debugPluginStreamEvent.stop()
    setRuntimeId('')
    onClose()
  })

  return (
    <YakitModal
      title={t('FuncDomain.crashLogCollect')}
      width={'70%'}
      open={!!runtimeId}
      destroyOnHidden
      onCancel={onCancel}
      footer={
        <div className={styles['crash-log-footer']}>
          <YakitButton onClick={onCancel}>{t('YakitButton.cancel')}</YakitButton>
        </div>
      }
    >
      <div className={styles['crash-log-wrapper']}>
        {streamInfo.progressState.length === 1 && (
          <div className={styles['crash-log-progress']}>
            <React.Suspense fallback={null}>
              <PluginExecuteProgress
                percent={streamInfo.progressState[0].progress}
                name={streamInfo.progressState[0].id}
              />
            </React.Suspense>
          </div>
        )}
        <React.Suspense fallback={null}>
          <PluginExecuteResult
            streamInfo={streamInfo}
            runtimeId={runtimeId}
            loading={isExecuting}
            defaultActiveKey={t('PluginExecResultDefaultTabs.log')}
            pluginExecuteResultWrapper={styles['plugin-execute-result-wrapper']}
          />
        </React.Suspense>
      </div>
    </YakitModal>
  )
}

interface PerformanceSampleFormProp {
  onPerformanceParams: (params: { timeout: string }) => void
  initRequiredFormValue: CustomPluginExecuteFormValue
  requiredParams: YakParamProps[]
}
const PerformanceSampleForm: React.FC<PerformanceSampleFormProp> = (props) => {
  const { onPerformanceParams, initRequiredFormValue, requiredParams } = props
  const [form] = Form.useForm()

  return (
    <Form
      form={form}
      layout={'horizontal'}
      labelCol={{ span: 8 }}
      wrapperCol={{ span: 15 }}
      style={{ marginTop: 10 }}
      initialValues={initRequiredFormValue}
      onValuesChange={(changedValues, allValues) => {
        onPerformanceParams({ ...allValues })
      }}
    >
      <React.Suspense fallback={null}>
        <ExecuteEnterNodeByPluginParams paramsList={requiredParams} pluginType={'yak'} isExecuting={false} />
      </React.Suspense>
    </Form>
  )
}
