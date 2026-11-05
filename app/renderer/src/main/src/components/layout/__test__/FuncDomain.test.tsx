vi.hoisted(() => {
  ;(window as any).require = (id: string) => {
    if (id === 'electron') {
      return {
        ipcRenderer: {
          invoke: async () => ({}),
          on: () => {},
          off: () => {},
          send: () => {},
          removeAllListeners: () => {},
        },
      }
    }
    return {}
  }
  ;(window as any).matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })
})

vi.mock('lottie-web', () => ({ default: vi.fn() }))

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  startIdleVisibleInterval,
  queryRisks,
  edition,
  messageState,
  userInfo,
  menuActions,
  eeConfig,
  versionSlots,
  engineList,
  engineFetchList,
  screenRecorderState,
  performanceSamplingState,
  setSampling,
  screenshotCapture,
  screenshotOpenSpecifiedFile,
  startTaskNotification,
} = vi.hoisted(() => {
  // UIOpNotice 更新链路的可变 mock 状态（describe「UIOpNotice 更新按钮状态与文案」中按用例赋值）
  const eeConfig = { value: [] as Array<{ configName: string; isOpen: boolean }> }
  const versionSlots = {
    latestYakit: { version: 'v1.4.9', ok: true },
    localYakit: '1.4.9',
    latestYak: '1.4.9',
    currentYak: 'dev',
    intranetFile: '',
  }
  const engineList = { value: [] as string[] }
  // 性能采样全局状态（模拟 zustand store 的共享对象语义，setSampling 回写）
  const performanceSamplingState = {
    isSampling: false,
    isPerformanceSampling: false,
    token: '',
    log: [],
  }
  return {
    startIdleVisibleInterval: vi.fn(() => vi.fn()),
    queryRisks: vi.fn(),
    edition: { community: true, yakit: true, enterprise: false, agent: false, memfit: false },
    messageState: { unread: 0, menuOpen: false },
    menuActions: {
      setDynamicMenuOpen: vi.fn(),
      setCeUserMenuShow: vi.fn(),
      setLoginShow: vi.fn(),
      onUpdateApiKey: vi.fn(),
    },
    userInfo: { isLogin: false, platform: 'github', user_id: 0, token: '' },
    startTaskNotification: vi.fn(),
    screenRecorderState: { isRecording: false },
    performanceSamplingState,
    setSampling: vi.fn((b: boolean) => {
      performanceSamplingState.isPerformanceSampling = b
    }),
    screenshotCapture: vi.fn(),
    screenshotOpenSpecifiedFile: vi.fn().mockResolvedValue(undefined),
    eeConfig,
    versionSlots,
    engineList,
    engineFetchList: vi.fn(() => Promise.resolve(engineList.value.join('\n'))),
  }
})

vi.mock('@/utils/scheduleIdleTask', () => ({ startIdleVisibleInterval }))

vi.mock('@/services/electronBridge', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    yakitRisk: {
      queryRisks,
      fetchLatestInfo: vi.fn().mockResolvedValue({ Data: [], Total: 0, NewRiskTotal: 0, Unread: 0 }),
    },
    yakitStream: {
      onData: vi.fn(() => vi.fn()),
      onError: vi.fn(() => vi.fn()),
      onEnd: vi.fn(() => vi.fn()),
    },
    yakitUILayout: {
      cancelScreenRecorder: vi.fn(),
      onOpenScreenCapModal: vi.fn(() => vi.fn()),
      isScreenRecorderReady: vi.fn().mockResolvedValue({ Ok: false, Reason: '' }),
      refreshMainMenu: vi.fn(),
      requestOpenScreenCapModal: vi.fn(),
      activateScreenshot: vi.fn(),
    },
    yakitScreenshot: {
      captureAndSave: screenshotCapture,
    },
    yakitShell: {
      openSpecifiedFile: screenshotOpenSpecifiedFile,
      openExternal: vi.fn(),
      checkYakitInstallFile: vi.fn().mockResolvedValue(false),
      openYakitPath: vi.fn().mockResolvedValue(undefined),
    },
    yakitEngine: new Proxy(
      {
        fetchYaklangVersionList: engineFetchList,
        onYakVersion: (cb: (version: string) => void) => {
          cb(versionSlots.currentYak)
          return () => {}
        },
      },
      {
        get: (target, prop) => {
          if (Object.prototype.hasOwnProperty.call(target, prop)) {
            return (target as Record<string, unknown>)[prop as string]
          }
          if (String(prop).startsWith('on')) return vi.fn(() => vi.fn())
          return vi.fn().mockResolvedValue(undefined)
        },
      },
    ),
  }
})

vi.mock('@/apiUtils/grpc', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    grpcFetchLatestYakitVersion: vi.fn(() =>
      versionSlots.latestYakit.ok
        ? Promise.resolve(versionSlots.latestYakit.version)
        : Promise.reject(new Error('network unreachable')),
    ),
    grpcFetchLatestYakVersion: vi.fn(() => Promise.resolve(versionSlots.latestYak)),
    grpcFetchLocalYakVersion: vi.fn(() => Promise.resolve(versionSlots.latestYak)),
    grpcFetchLocalYakitVersion: vi.fn(() => Promise.resolve(versionSlots.localYakit)),
    grpcFetchIntranetYakitVersion: vi.fn(() =>
      versionSlots.intranetFile ? Promise.resolve(versionSlots.intranetFile) : Promise.reject(new Error('no file')),
    ),
  }
})

vi.mock('@/utils/kv', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    getLocalValue: vi.fn(() => Promise.resolve(undefined)),
    setLocalValue: vi.fn(() => Promise.resolve(undefined)),
  }
})

vi.mock('@/services/fetch', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    NetWorkApi: vi.fn(() => Promise.resolve(undefined)),
  }
})

vi.mock('@/utils/visitorsStatistics', () => ({
  visitorsStatisticsFun: vi.fn(),
}))

// i18n mock：无参数返回 key 本身；带插值参数返回 `key?k=v&k2=v2`，供插件名等插值断言
const tMock = vi.hoisted(() =>
  vi.fn((key: string, params?: Record<string, unknown>) => {
    if (!params) return key
    const qs = Object.entries(params)
      .map(([k, v]) => `${k}=${String(v)}`)
      .join('&')
    return `${key}?${qs}`
  }),
)
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: tMock, i18n: { language: 'zh' }, i18nRefresh: 0 }),
}))

vi.mock('@/utils/duplex/duplex', () => ({
  serverPushStatus: false,
}))

vi.mock('@/utils/envfile', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    isIRify: () => false,
    isCommunityEdition: () => true,
    isCommunityYakit: () => edition.community,
    isEnpriTrace: () => edition.enterprise,
    isEnpriTraceAgent: () => edition.agent,
    isMemfit: () => edition.memfit,
    isYakit: () => edition.yakit,
    showDevTool: () => false,
    getReleaseEditionName: () => 'Yakit',
    getCurrentVersionSource: () => 'community',
  }
})

vi.mock('@/store', () => ({
  useStore: () => ({ userInfo }),
  useYakitDynamicStatus: () => ({
    dynamicStatus: { isDynamicStatus: false },
  }),
  useEeSystemConfig: () => ({ eeSystemConfig: eeConfig.value }),
}))

vi.mock('@/store/screenRecorder', () => ({
  useScreenRecorder: () => ({
    screenRecorderInfo: { token: 't', isRecording: screenRecorderState.isRecording },
    setRecording: vi.fn(),
  }),
}))

vi.mock('@/store/runNode', () => ({
  useRunNodeStore: () => ({ runNodeList: new Map() }),
}))

vi.mock('@/store/temporaryProject', () => ({
  useTemporaryProjectStore: () => ({ delTemporaryProject: vi.fn() }),
}))

vi.mock('@/store/performanceSampling', () => ({
  usePerformanceSampling: () => ({
    // 与真实 store 一致：状态更新是替换对象而非原地修改，监听闭包捕获的旧对象不会随后续 set 变化
    performanceSamplingInfo: { ...performanceSamplingState },
    setPerformanceSamplingLog: vi.fn(),
    setSampling,
  }),
}))

vi.mock('../userMenu/useUserMenu', () => ({
  useUserMenu: () => ({
    userMenu: [{ key: 'message-center', label: 'FuncDomain.messageCenter' }],
    ceUserMenuShow: messageState.menuOpen,
    setCeUserMenuShow: menuActions.setCeUserMenuShow,
    usageStatisticsShow: false,
    setUsageStatisticsShow: vi.fn(),
    rechargeVisible: false,
    setRechargeVisible: vi.fn(),
    redeemVisible: false,
    setRedeemVisible: vi.fn(),
    apiKeys: '',
    apiKeysInfo: {},
    apiKeysInfoLoading: false,
    onUpdateApiKey: menuActions.onUpdateApiKey,
    passwordShow: false,
    setPasswordShow: vi.fn(),
    passwordClose: vi.fn(),
    uploadModalShow: false,
    setUploadModalShow: vi.fn(),
    dynamicControlModal: false,
    setDynamicControlModal: vi.fn(),
    controlMyselfModal: false,
    setControlMyselfModal: vi.fn(),
    controlOtherModal: false,
    setControlOtherModal: vi.fn(),
    dynamicMenuOpen: messageState.menuOpen,
    setDynamicMenuOpen: menuActions.setDynamicMenuOpen,
    robotControlModal: false,
    setRobotControlModal: vi.fn(),
    imControlBadge: 0,
    imControlStatus: '',
    refreshIMControlStatus: vi.fn(),
    onUserMenuClick: vi.fn(),
    loginShow: false,
    setLoginShow: menuActions.setLoginShow,
  }),
}))

vi.mock('../hooks/useEngineConsole/useEngineConsole', () => ({
  default: () => undefined,
}))

vi.mock('../update/useDownloadYakit', () => ({
  // UIOpNotice 按 [state, { onDownloadStart }] 数组解构
  useDownloadYakit: () => [{ downloadProgress: 0 }, { onDownloadStart: vi.fn() }],
}))

vi.mock('../../MessageCenter/useEETaskNotificationHook', () => ({
  // UIOpNotice 按 [loading, taskModalInfo, taskErrModalInfo, debugTaskEvent] 数组解构
  useEETaskNotificationHook: () => [
    false,
    { visible: false, title: '', okButtonText: '', data: [] },
    { visible: false, title: '', okButtonText: '', data: [] },
    { startT: startTaskNotification, sureT: vi.fn(), coverP: vi.fn(), waitP: vi.fn() },
  ],
}))

vi.mock('@/pages/layout/NotepadMenu/NotepadMenu', () => ({
  NotepadMenu: () => null,
}))

vi.mock('../userMenu/UserMenuModals', () => ({
  UserMenuModals: () => null,
}))

vi.mock('../userMenu/UserAvatarIMBadge', () => ({
  UserAvatarIMBadge: ({ hasUnreadMessage }: { hasUnreadMessage: boolean }) => (
    <span data-testid="avatar-unread" data-unread={String(hasUnreadMessage)} />
  ),
}))

vi.mock('../../MessageCenter/useMessageUnread', () => ({
  useMessageUnread: () => messageState.unread,
}))

// 暴露成功操作入口，覆盖 FuncDomain 接线：菜单刷新 + 面板事件广播
vi.mock('../../CeUserMenu/CeRechargeModal', () => ({
  default: (props: { onPaySuccess?: () => void }) => (
    <button type="button" data-testid="ce-recharge-pay-success" onClick={props.onPaySuccess} />
  ),
}))

vi.mock('../../CeUserMenu/CeRedeemModal', () => ({
  default: (props: { onSuccess?: () => void }) => (
    <button type="button" data-testid="ce-redeem-success" onClick={props.onSuccess} />
  ),
}))

vi.mock('../userMenu/constants', () => ({
  randomAvatarColor: () => '#000',
}))

// 事件总线 mock：保留 vi.fn 调用记录的同时让 on/off/emit 真正联动，
// 以便断言「组件卸载后 performanceSampling 等监听是否存活」
vi.mock('@/utils/eventBus/eventBus', () => {
  const handlers = new Map<string, Set<(...args: unknown[]) => void>>()
  return {
    default: {
      on: vi.fn((name: string, handler: (...args: unknown[]) => void) => {
        if (!handlers.has(name)) handlers.set(name, new Set())
        handlers.get(name)!.add(handler)
      }),
      off: vi.fn((name: string, handler: (...args: unknown[]) => void) => {
        handlers.get(name)?.delete(handler)
      }),
      emit: vi.fn((name: string, ...args: unknown[]) => {
        handlers.get(name)?.forEach((handler) => handler(...args))
      }),
    },
  }
})

vi.mock('@/utils/notification', () => ({
  failed: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  yakitFailed: vi.fn(),
  yakitNotify: vi.fn(),
}))

vi.mock('@/hook/useHoldGRPCStream/useHoldGRPCStream', () => ({
  default: () => [
    { progressState: [], logState: [] },
    { stop: vi.fn(), start: vi.fn(), reset: vi.fn(), cancel: vi.fn() },
  ],
}))

// 插件详情 mock：性能采样/崩溃日志收集的 grpcFetchLocalPluginDetail
const grpcFetchLocalPluginDetail = vi.hoisted(() => vi.fn().mockRejectedValue(new Error('not found')))
vi.mock('@/pages/pluginHub/utils/grpc', () => ({
  grpcFetchLocalPluginDetail,
}))

vi.mock('@/utils/logCollection', () => ({
  grpcOpenRenderLogFolder: vi.fn(),
  grpcOpenEngineLogFolder: vi.fn(),
  grpcOpenPrintLogFolder: vi.fn(),
}))

import { FuncDomain, hasNewerVersion, MoreYaklangVersion, UIOpNotice } from '../FuncDomain'
import type { FuncDomainProp } from '../FuncDomain'
import { yakitUILayout } from '@/services/electronBridge'
import emiter from '@/utils/eventBus/eventBus'
import { failed, yakitNotify } from '@/utils/notification'
import { grpcFetchIntranetYakitVersion, grpcFetchLatestYakitVersion, grpcFetchLatestYakVersion } from '@/apiUtils/grpc'
import { NetWorkApi } from '@/services/fetch'
import { setLocalValue } from '@/utils/kv'

const baseProps: FuncDomainProp = {
  isEngineLink: true,
  engineMode: 'local',
  isRemoteMode: false,
  onEngineModeChange: vi.fn(),
  typeCallback: vi.fn(),
  runDynamicControlRemote: vi.fn(),
  isJudgeLicense: true,
  system: 'Windows_NT',
  onDevToolRefresh: vi.fn(),
  showProjectManage: false,
  onOpenConsole: vi.fn(),
  consoleType: 'float',
}

describe('MoreYaklangVersion 轻量选项', () => {
  beforeEach(() => {
    edition.community = true
    edition.yakit = true
  })

  const slimRadio = () => screen.getByRole('radio', { name: 'MoreYaklangVersion.slimVersion' })

  it('社区版初始为轻量，当前引擎变成全量后仍保持轻量', () => {
    const { rerender } = render(
      <MoreYaklangVersion moreYaklangVersionList={['1.4.8-beta19']} currentBuildType="slim" onClosePop={vi.fn()} />,
    )
    expect(slimRadio()).toBeChecked()

    rerender(
      <MoreYaklangVersion moreYaklangVersionList={['1.4.8-beta19']} currentBuildType="full" onClosePop={vi.fn()} />,
    )
    expect(slimRadio()).toBeChecked()
  })

  it('非社区版初始为全量', () => {
    edition.community = false
    render(
      <MoreYaklangVersion moreYaklangVersionList={['1.4.8-beta19']} currentBuildType="full" onClosePop={vi.fn()} />,
    )
    expect(screen.getByRole('radio', { name: 'MoreYaklangVersion.standardVersion' })).toBeChecked()
  })
})

describe('FuncDomain 引擎Console终端图标下拉', () => {
  const openConsole = vi.fn()
  beforeEach(() => {
    vi.clearAllMocks()
    queryRisks.mockResolvedValue({ Data: [] })
  })

  it('点击终端图标展开四种打开方式并回调 onOpenConsole', async () => {
    render(<FuncDomain {...baseProps} onOpenConsole={openConsole} />)

    fireEvent.click(screen.getByTestId('engine-console-trigger'))
    // i18n mock 的 t 返回 key 本身
    expect(await screen.findByText('FuncDomain.engineConsoleFloat')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.engineConsoleLeft')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.engineConsoleRight')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.engineConsoleBottom')).toBeInTheDocument()

    fireEvent.click(screen.getByText('FuncDomain.engineConsoleBottom'))
    await waitFor(() => expect(openConsole).toHaveBeenCalledWith('bottom'))
  })

  it('当前打开方式的菜单项带选中标记', async () => {
    render(<FuncDomain {...baseProps} onOpenConsole={openConsole} consoleType="right" />)

    fireEvent.click(screen.getByTestId('engine-console-trigger'))
    await screen.findByText('FuncDomain.engineConsoleFloat', { selector: 'span' })
    // 仅当前 consoleType 的菜单项渲染 CheckOutlined 的 svg
    const checked = [
      'FuncDomain.engineConsoleFloat',
      'FuncDomain.engineConsoleLeft',
      'FuncDomain.engineConsoleRight',
      'FuncDomain.engineConsoleBottom',
    ]
      .map((label) => screen.getByText(label).closest('div'))
      .filter((div) => div?.querySelector('svg'))
    expect(checked).toHaveLength(1)
    expect(checked[0]).toHaveTextContent('FuncDomain.engineConsoleRight')
  })
})

describe('FuncDomain 设置菜单（UIOpSetting）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryRisks.mockResolvedValue({ Data: [] })
    screenRecorderState.isRecording = false
    edition.memfit = false
    edition.enterprise = false
    edition.yakit = true
  })

  afterEach(() => {
    edition.memfit = false
    edition.enterprise = false
    edition.yakit = true
  })

  /** 设置入口（UIOpSetting 触发按钮）；定位用 testid，勿用 class 选择器（根 vitest 配置会把 scss stub 成空对象） */
  const openSettingMenu = () => {
    fireEvent.click(screen.getByTestId('ui-op-setting-trigger'))
  }

  const EXPERIMENTAL_MENU_TIMEOUT = 5000

  const openExperimentalMenu = async () => {
    openSettingMenu()
    const explab = await screen.findByText('FuncDomain.explab', undefined, { timeout: EXPERIMENTAL_MENU_TIMEOUT })
    fireEvent.mouseEnter(explab.closest('.ant-menu-submenu-title') ?? explab)
  }

  const restrictedExperimentalLabels = [
    'FuncDomain.basChaosmaker',
    'FuncDomain.debugMonacoEditor',
    'AI Agent',
    'FuncDomain.aiRepository',
    'FuncDomain.memoryBase',
  ]
  const sharedExperimentalLabels = [
    'FuncDomain.debugTrafficAnalize',
    'FuncDomain.vulinboxManager',
    'FuncDomain.runNode',
    'FuncDomain.webshellManager',
    'GlobalState.mcp',
    'ssa-result-diff',
    'FuncDomain.ssaCompileHistory',
    'FuncDomain.cHeaders',
  ]

  it('设置菜单按顺序展示 i18n 后的菜单项', async () => {
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()

    expect(await screen.findByText('FuncDomain.pcapfix')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.project')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.dbCacheManager')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.cveDatabase')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.explab')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.link')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.refreshMenu')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.performanceSampling')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.logs')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.diagnoseNetwork')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.screen')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.screenshot')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.settings')).toBeInTheDocument()
    expect(screen.getByText('HelpDoc.officialWebsite')).toBeInTheDocument()
    expect(screen.getByText('Github')).toBeInTheDocument()
    expect(screen.getByText('HelpDoc.aboutUs')).toBeInTheDocument()
  })

  const openProjectMenu = async () => {
    openSettingMenu()
    const project = await screen.findByText('FuncDomain.project')
    fireEvent.mouseEnter(project.closest('.ant-menu-submenu-title') ?? project)
    await screen.findByText('FuncDomain.changeProject', undefined, { timeout: 5000 })
  }

  it('非临时项目的项目管理子菜单不展示保存为新项目', async () => {
    render(<FuncDomain {...baseProps} />)
    await openProjectMenu()
    expect(screen.queryByText('FuncDomain.saveTemporaryProject')).not.toBeInTheDocument()
  })

  it('临时项目点击保存为新项目时回调 saveTemporaryProject', async () => {
    const typeCallback = vi.fn()
    render(<FuncDomain {...baseProps} canSaveTemporaryProject typeCallback={typeCallback} />)
    await openProjectMenu()
    fireEvent.click(screen.getByText('FuncDomain.saveTemporaryProject'))
    expect(typeCallback).toHaveBeenCalledWith('saveTemporaryProject')
  })

  it('点击「刷新菜单」触发 refreshMainMenu', async () => {
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()

    fireEvent.click(await screen.findByText('FuncDomain.refreshMenu'))
    await waitFor(() => expect(yakitUILayout.refreshMainMenu).toHaveBeenCalled())
  })

  it('父级菜单标题点击收起弹层但不触发动作：点「切换连接模式」不切换', async () => {
    const onEngineModeChange = vi.fn()
    render(<FuncDomain {...baseProps} onEngineModeChange={onEngineModeChange} />)
    openSettingMenu()

    const trigger = screen.getByTestId('ui-op-setting-trigger')
    await waitFor(() => expect(trigger).toHaveClass('ant-popover-open'))

    fireEvent.click(screen.getByText('FuncDomain.link'))
    expect(onEngineModeChange).not.toHaveBeenCalled()
    // 父级标题点击也收起弹层；Popover 关闭后内容仍挂载 DOM，用触发器 open class 移除断言
    await waitFor(() => expect(trigger).not.toHaveClass('ant-popover-open'))
  })

  it('点击「全局设置」发出 openPage 事件', async () => {
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()

    fireEvent.click(await screen.findByText('FuncDomain.settings'))
    const calls = (emiter.emit as ReturnType<typeof vi.fn>).mock.calls.filter(([name]) => name === 'openPage')
    expect(calls.length).toBeGreaterThan(0)
    const payload = calls[calls.length - 1][1] as string
    // route 枚举序列化形式与转换器有关，只断言锚点参数
    expect(payload).toContain('"anchor":"general"')
  })

  it.each([
    ['Yakit 社区版', true, false],
    ['IRify 社区版', false, false],
    ['IRify 企业版', false, true],
  ] as const)('%s 的试验性功能不展示 AI 相关入口，其余项保留', async (_name, yakit, enterprise) => {
    edition.yakit = yakit
    edition.enterprise = enterprise
    render(<FuncDomain {...baseProps} />)
    await openExperimentalMenu()

    expect(
      await screen.findByText('FuncDomain.vulinboxManager', undefined, { timeout: EXPERIMENTAL_MENU_TIMEOUT }),
    ).toBeInTheDocument()
    for (const label of sharedExperimentalLabels) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    for (const label of restrictedExperimentalLabels) {
      expect(screen.queryByText(label)).not.toBeInTheDocument()
    }
  }, 15000)

  it.each([
    ['AI Agent', 'ai-agent'],
    ['FuncDomain.aiRepository', 'ai-repository'],
  ])('Yakit 企业版展示 %s 且点击打开对应页面', async (label, route) => {
    edition.enterprise = true
    render(<FuncDomain {...baseProps} />)
    await openExperimentalMenu()

    expect(await screen.findByText('AI Agent')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.aiRepository')).toBeInTheDocument()
    for (const hiddenLabel of restrictedExperimentalLabels.filter(
      (item) => item !== 'AI Agent' && item !== 'FuncDomain.aiRepository',
    )) {
      expect(screen.queryByText(hiddenLabel)).not.toBeInTheDocument()
    }
    for (const sharedLabel of sharedExperimentalLabels) {
      expect(screen.getByText(sharedLabel)).toBeInTheDocument()
    }

    fireEvent.click(screen.getByText(label))
    expect(emiter.emit).toHaveBeenCalledWith('menuOpenPage', JSON.stringify({ route }))
  })

  it('Memfit 的试验性功能保留 AI 相关入口与其余项', async () => {
    edition.memfit = true
    render(<FuncDomain {...baseProps} />)
    await openExperimentalMenu()

    expect(
      await screen.findByText('FuncDomain.basChaosmaker', undefined, { timeout: EXPERIMENTAL_MENU_TIMEOUT }),
    ).toBeInTheDocument()
    for (const label of [...restrictedExperimentalLabels, ...sharedExperimentalLabels]) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
  }, 15000)
})

describe('FuncDomain 设置菜单录屏/截屏', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    screenshotCapture.mockReset()
    queryRisks.mockResolvedValue({ Data: [] })
    screenRecorderState.isRecording = false
  })

  /** 设置入口（UIOpSetting 触发按钮）；定位用 testid，勿用 class 选择器（根 vitest 配置会把 scss stub 成空对象） */
  const openSettingMenu = () => {
    fireEvent.click(screen.getByTestId('ui-op-setting-trigger'))
  }

  it('一级「录屏」与二级「录屏」点击同效：未录制时拉起录屏弹窗', async () => {
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()

    expect(await screen.findByText('FuncDomain.screen')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.screenshot')).toBeInTheDocument()

    // 点击一级「录屏」标题（parentTitleClick 与二级同效）
    fireEvent.click(screen.getByText('FuncDomain.screen'))
    await waitFor(() => expect(yakitUILayout.requestOpenScreenCapModal).toHaveBeenCalled())
  })

  it('录制中一级与二级显示停止录屏，点击即停止', async () => {
    screenRecorderState.isRecording = true
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()

    // 一级「录屏」变为停止录屏
    const stopItem = await screen.findByText('FuncDomain.stopScreen')
    fireEvent.click(stopItem)
    await waitFor(() => expect(yakitUILayout.cancelScreenRecorder).toHaveBeenCalledWith('t'))
  })

  const SUBMENU_TIMEOUT = 5000

  /** 展开「截屏」二级菜单 */
  const openScreenshotSubmenu = async () => {
    const parent = await screen.findByText('FuncDomain.screenshot')
    const title = parent.closest('.ant-menu-submenu-title') ?? parent
    fireEvent.mouseEnter(title)
    fireEvent.mouseMove(title)
    await screen.findByText('FuncDomain.screenshotSelect', undefined, { timeout: SUBMENU_TIMEOUT })
  }

  type CaptureResult = { path: string; clipboardCopied: boolean; clipboardError: string }
  const shot = (path: string, clipboardError = ''): CaptureResult => ({
    path,
    clipboardCopied: !clipboardError,
    clipboardError,
  })

  it('一级「截屏」标题点击等同于「选区截屏」，1 秒内 loading 不重复触发', async () => {
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()

    const screenshotItem = await screen.findByText('FuncDomain.screenshot')
    fireEvent.click(screenshotItem)
    expect(yakitUILayout.activateScreenshot).not.toHaveBeenCalled()
    await waitFor(() => expect(yakitUILayout.activateScreenshot).toHaveBeenCalledTimes(1))

    // loading 期间再次点击不触发第二次
    fireEvent.click(screen.getByText('FuncDomain.screenshot'))
    expect(yakitUILayout.activateScreenshot).toHaveBeenCalledTimes(1)
  })

  it('「选区截屏」与「截全屏」为并列二级菜单，选区截屏触发 activateScreenshot', async () => {
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()
    await openScreenshotSubmenu()

    expect(screen.getByText('FuncDomain.screenshotSelect')).toBeInTheDocument()
    expect(screen.getByText('FuncDomain.screenshotFullscreen')).toBeInTheDocument()

    fireEvent.click(screen.getByText('FuncDomain.screenshotSelect'))
    expect(yakitUILayout.activateScreenshot).not.toHaveBeenCalled()
    await waitFor(() => expect(yakitUILayout.activateScreenshot).toHaveBeenCalledTimes(1))
    expect(screenshotCapture).not.toHaveBeenCalled()
  })

  it('「截全屏」调用 captureAndSave，截图中重复点击不触发第二次并提示可点击的保存路径', async () => {
    let resolveCapture!: (result: CaptureResult) => void
    screenshotCapture.mockReturnValue(
      new Promise((done) => {
        resolveCapture = done
      }),
    )
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()
    await openScreenshotSubmenu()

    const fullscreenItem = screen.getByText('FuncDomain.screenshotFullscreen')
    fireEvent.click(fullscreenItem)
    fireEvent.click(fullscreenItem)
    await waitFor(() => expect(screenshotCapture).toHaveBeenCalledTimes(1))
    expect(yakitNotify).not.toHaveBeenCalledWith('success', expect.anything())

    await act(async () => resolveCapture(shot('/local/screenshots/test.png')))
    await waitFor(() =>
      expect(yakitNotify).toHaveBeenCalledWith('success', expect.objectContaining({ description: expect.anything() })),
    )
    const successCall = (yakitNotify as ReturnType<typeof vi.fn>).mock.calls.find(([type]) => type === 'success')
    expect(successCall?.[1]?.message).toBe('Screenshot.saved')
    const description = successCall?.[1]?.description
    expect(description.props.children).toBe('/local/screenshots/test.png')
    await act(async () => {
      await description.props.onClick()
    })
    expect(screenshotOpenSpecifiedFile).toHaveBeenCalledWith('/local/screenshots/test.png')
    expect(yakitNotify).not.toHaveBeenCalledWith('warning', expect.anything())
  })

  it('「截全屏」剪贴板写入失败时只提示已保存和路径，不声称已复制到剪贴板', async () => {
    screenshotCapture.mockResolvedValueOnce(shot('/saved.png', 'clipboard unavailable'))
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()
    await openScreenshotSubmenu()

    fireEvent.click(screen.getByText('FuncDomain.screenshotFullscreen'))
    await waitFor(
      () =>
        expect(yakitNotify).toHaveBeenCalledWith(
          'warning',
          expect.objectContaining({
            message: 'Screenshot.clipboardFailed?error=clipboard unavailable',
          }),
        ),
      { timeout: SUBMENU_TIMEOUT },
    )
    const warningCall = (yakitNotify as ReturnType<typeof vi.fn>).mock.calls.find(([type]) => type === 'warning')
    expect(warningCall?.[1]?.description.props.children).toBe('/saved.png')
    expect(yakitNotify).not.toHaveBeenCalledWith('success', expect.anything())
    expect(yakitNotify).toHaveBeenCalledTimes(1)
  })

  it('截全屏快捷键触发截图并复用同一逻辑', async () => {
    screenshotCapture.mockResolvedValueOnce(shot('/shortcut.png'))
    render(<FuncDomain {...baseProps} />)
    act(() => {
      emiter.emit('onGlobalShortcutKey', JSON.stringify({ eventName: 'screenshotFullscreen', currentFocus: null }))
    })

    await waitFor(() => expect(screenshotCapture).toHaveBeenCalledTimes(1), { timeout: SUBMENU_TIMEOUT })
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('success', expect.anything()), {
      timeout: SUBMENU_TIMEOUT,
    })
  })

  it('「截全屏」失败时提示错误且允许再次点击', async () => {
    screenshotCapture.mockRejectedValueOnce(new Error('disk full')).mockResolvedValueOnce(shot('/saved.png'))
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()
    await openScreenshotSubmenu()

    fireEvent.click(screen.getByText('FuncDomain.screenshotFullscreen'))
    await waitFor(() => expect(failed).toHaveBeenCalled())
    expect(yakitNotify).not.toHaveBeenCalledWith('success', expect.anything())

    fireEvent.click(screen.getByText('FuncDomain.screenshotFullscreen'))
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('success', expect.anything()))
  })

  it('Linux 不展示截屏入口（主进程未注册处理器），录屏入口保留', async () => {
    render(<FuncDomain {...baseProps} system="Linux" />)
    openSettingMenu()

    expect(await screen.findByText('FuncDomain.screen')).toBeInTheDocument()
    expect(screen.queryByText('FuncDomain.screenshot')).not.toBeInTheDocument()
  })
})

describe('FuncDomain 性能采样与崩溃日志', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryRisks.mockResolvedValue({ Data: [] })
    grpcFetchLocalPluginDetail.mockRejectedValue(new Error('not found'))
  })

  /** 设置入口（UIOpSetting 触发按钮）；定位用 testid，勿用 class 选择器（根 vitest 配置会把 scss stub 成空对象） */
  const openSettingMenu = () => {
    fireEvent.click(screen.getByTestId('ui-op-setting-trigger'))
  }

  it('插件不存在时性能采样提示带原文插件名', async () => {
    render(<FuncDomain {...baseProps} />)
    openSettingMenu()

    fireEvent.click(await screen.findByText('FuncDomain.performanceSampling'))
    await waitFor(() => expect(grpcFetchLocalPluginDetail).toHaveBeenCalledWith({ Name: '核心引擎性能采样' }, true))
    // 插件名不进翻译，作为插值原样传入
    await waitFor(() =>
      expect(yakitNotify).toHaveBeenCalledWith('info', 'FuncDomain.samplingPluginNotFound?name=核心引擎性能采样'),
    )
  })

  it('onUIOpSettingMenuSelect 事件可触发崩溃日志收集（Home.tsx 复用路径）', async () => {
    render(<FuncDomain {...baseProps} />)

    // UIOpSetting 通过 emiter 监听 onUIOpSettingMenuSelect；直接调用监听回调等价于 emit
    const calls = (emiter.on as ReturnType<typeof vi.fn>).mock.calls.filter(
      ([name]) => name === 'onUIOpSettingMenuSelect',
    )
    expect(calls.length).toBeGreaterThan(0)
    const handler = calls[calls.length - 1][1] as (key: string) => void
    await act(async () => {
      handler('crash-log')
    })
    await waitFor(() => expect(grpcFetchLocalPluginDetail).toHaveBeenCalledWith({ Name: '崩溃日志收集' }, true))
    await waitFor(() =>
      expect(yakitNotify).toHaveBeenCalledWith('info', 'FuncDomain.crashLogPluginNotFound?name=崩溃日志收集'),
    )
  })
})

describe('FuncDomain 切页采样常驻与便携版设置入口（回归）', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryRisks.mockResolvedValue({ Data: [] })
    grpcFetchLocalPluginDetail.mockRejectedValue(new Error('not found'))
    screenRecorderState.isRecording = false
    edition.agent = false
    performanceSamplingState.isPerformanceSampling = false
  })

  afterEach(() => {
    edition.agent = false
    performanceSamplingState.isPerformanceSampling = false
  })

  it('采样期间切换项目管理页：设置菜单卸载但取消采样监听存活，切页不清采样状态', () => {
    const { rerender } = render(<FuncDomain {...baseProps} />)
    // 模拟采样进行中（真实链路由采样启动成功写入全局 store）
    performanceSamplingState.isPerformanceSampling = true

    // 切到项目管理页：UIOpSetting（设置菜单）随之卸载，采样控制器常驻 FuncDomain 不受影响
    rerender(<FuncDomain {...baseProps} showProjectManage={true} />)
    expect(screen.queryByTestId('ui-op-setting-trigger')).not.toBeInTheDocument()
    // 切页本身不应清除采样状态（采样仍在进行）
    expect(setSampling).not.toHaveBeenCalled()

    // 顶栏「采样中」停止按钮发出取消事件，监听仍能收尾全局状态
    act(() => {
      emiter.emit('cancelPerformanceSampling')
    })
    expect(setSampling).toHaveBeenCalledWith(false)
  })

  it('采样期间 FuncDomain 整体卸载时收尾采样状态，避免残留「采样中」', () => {
    performanceSamplingState.isPerformanceSampling = true
    const { unmount } = render(<FuncDomain {...baseProps} />)
    unmount()
    expect(setSampling).toHaveBeenCalledWith(false)
  })

  it('便携版设置菜单含全局设置入口，点击发出 openPage 事件', async () => {
    edition.agent = true
    render(<FuncDomain {...baseProps} />)
    fireEvent.click(screen.getByTestId('ui-op-setting-trigger'))

    // 「刷新菜单」仅社区版菜单存在，缺失可证明当前走的是便携版分支
    expect(await screen.findByText('FuncDomain.settings')).toBeInTheDocument()
    expect(screen.queryByText('FuncDomain.refreshMenu')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('FuncDomain.settings'))
    const calls = (emiter.emit as ReturnType<typeof vi.fn>).mock.calls.filter(([name]) => name === 'openPage')
    expect(calls.length).toBeGreaterThan(0)
    const payload = calls[calls.length - 1][1] as string
    expect(payload).toContain('"anchor":"general"')
  })
})

describe('FuncDomain 性能采样防重与停止入口', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryRisks.mockResolvedValue({ Data: [] })
    grpcFetchLocalPluginDetail.mockRejectedValue(new Error('not found'))
    performanceSamplingState.isPerformanceSampling = false
  })

  afterEach(() => {
    performanceSamplingState.isPerformanceSampling = false
  })

  it('采样进行中重复触发启动事件不会再次打开采样流程', () => {
    const { rerender } = render(<FuncDomain {...baseProps} />)
    performanceSamplingState.isPerformanceSampling = true
    // 模拟真实 store 替换状态对象后引发的重渲染（onOpenConsole 传新值以穿透 FuncDomain 的 memo）
    rerender(<FuncDomain {...baseProps} onOpenConsole={vi.fn()} />)

    act(() => {
      emiter.emit('performanceSampling')
    })
    // 防重检查读到最新状态，不再拉取插件详情打开启动弹窗
    expect(grpcFetchLocalPluginDetail).not.toHaveBeenCalled()
  })

  it('采样中菜单项变为「停止性能采样」，点击发出取消事件并复位状态', async () => {
    performanceSamplingState.isPerformanceSampling = true
    render(<FuncDomain {...baseProps} />)
    fireEvent.click(screen.getByTestId('ui-op-setting-trigger'))

    const stopItem = await screen.findByText('FuncDomain.stopPerformanceSampling')
    expect(screen.queryByText('FuncDomain.performanceSampling')).not.toBeInTheDocument()

    fireEvent.click(stopItem)
    const cancels = (emiter.emit as ReturnType<typeof vi.fn>).mock.calls.filter(
      ([name]) => name === 'cancelPerformanceSampling',
    )
    expect(cancels.length).toBeGreaterThan(0)
    expect(setSampling).toHaveBeenCalledWith(false)
  })

  it('未采样时菜单项保持「性能采样」，点击发出启动事件', async () => {
    render(<FuncDomain {...baseProps} />)
    fireEvent.click(screen.getByTestId('ui-op-setting-trigger'))

    const startItem = await screen.findByText('FuncDomain.performanceSampling')
    expect(screen.queryByText('FuncDomain.stopPerformanceSampling')).not.toBeInTheDocument()

    fireEvent.click(startItem)
    const starts = (emiter.emit as ReturnType<typeof vi.fn>).mock.calls.filter(
      ([name]) => name === 'performanceSampling',
    )
    expect(starts.length).toBeGreaterThan(0)
    await waitFor(() => expect(grpcFetchLocalPluginDetail).toHaveBeenCalledWith({ Name: '核心引擎性能采样' }, true))
  })
})

describe('FuncDomain 风险轮询卸载竞态', () => {
  beforeEach(() => {
    edition.community = true
    edition.yakit = true
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('queryRisks 完成前卸载则不再启动轮询', async () => {
    let resolveQuery: ((value: { Data: { Id: number }[] }) => void) | undefined
    queryRisks.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveQuery = resolve
        }),
    )

    const { unmount } = render(<FuncDomain {...baseProps} />)
    expect(queryRisks).toHaveBeenCalled()
    expect(startIdleVisibleInterval).not.toHaveBeenCalled()

    unmount()
    await act(async () => {
      resolveQuery?.({ Data: [] })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(startIdleVisibleInterval).not.toHaveBeenCalled()
  })

  it('引擎已连接且请求完成后启动轮询', async () => {
    queryRisks.mockResolvedValue({ Data: [] })
    render(<FuncDomain {...baseProps} />)

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(startIdleVisibleInterval).toHaveBeenCalled()
  })
})

describe('FuncDomain 头像消息提示接线', () => {
  afterEach(() => {
    userInfo.isLogin = false
    messageState.unread = 0
    messageState.menuOpen = false
  })

  it.each(['github', 'company'])('%s 头像随未读状态更新，未读消除后移除红点', (platform) => {
    userInfo.isLogin = true
    userInfo.platform = platform
    messageState.unread = 3
    queryRisks.mockResolvedValue({ Data: [] })
    const { rerender } = render(<FuncDomain {...baseProps} isJudgeLicense={false} />)
    expect(screen.getByTestId('avatar-unread')).toHaveAttribute('data-unread', 'true')
    messageState.unread = 0
    rerender(<FuncDomain {...baseProps} isJudgeLicense={false} onDevToolRefresh={vi.fn()} />)
    expect(screen.getByTestId('avatar-unread')).toHaveAttribute('data-unread', 'false')
  })

  it.each([
    ['github', 0, null],
    ['github', 12, '12'],
    ['github', 99, '99'],
    ['github', 120, '99+'],
    ['company', 0, null],
    ['company', 12, '12'],
    ['company', 99, '99'],
    ['company', 120, '99+'],
  ] as const)('%s 消息菜单显示未读总数 %s', async (platform, count, display) => {
    userInfo.isLogin = true
    userInfo.platform = platform
    messageState.unread = count
    messageState.menuOpen = true
    queryRisks.mockResolvedValue({ Data: [] })
    render(<FuncDomain {...baseProps} isJudgeLicense={false} />)
    expect(await screen.findByText('FuncDomain.messageCenter')).toBeInTheDocument()
    if (display) {
      expect(await screen.findByLabelText(`FuncDomain.unreadMessages: ${count}`)).toHaveTextContent(display)
    } else {
      expect(screen.queryByLabelText(/FuncDomain.unreadMessages:/)).not.toBeInTheDocument()
    }
  })
})

describe('FuncDomain 头像按钮点击区域', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryRisks.mockResolvedValue({ Data: [] })
  })

  afterEach(() => {
    userInfo.isLogin = false
    userInfo.platform = 'github'
  })

  it.each(['company', 'github'])('%s 点击头像周围留白也打开菜单', (platform) => {
    userInfo.isLogin = true
    userInfo.platform = platform
    render(<FuncDomain {...baseProps} isJudgeLicense={false} />)
    fireEvent.click(screen.getByTestId('user-menu-trigger'))
    expect(
      platform === 'company' ? menuActions.setDynamicMenuOpen : menuActions.setCeUserMenuShow,
    ).toHaveBeenCalledWith(true)
    if (platform === 'github') expect(menuActions.onUpdateApiKey).toHaveBeenCalledOnce()
  })

  it('未登录时点击头像周围留白打开登录', () => {
    userInfo.isLogin = false
    render(<FuncDomain {...baseProps} isJudgeLicense={false} />)
    fireEvent.click(screen.getByTestId('user-menu-trigger'))
    expect(menuActions.setLoginShow).toHaveBeenCalledWith(true)
  })
})

describe('FuncDomain 兑换/充值成功双端刷新', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    queryRisks.mockResolvedValue({ Data: [] })
  })

  it('兑换成功时调用 onUpdateApiKey 并广播 onRefreshCommunityApiKeys 各一次', () => {
    render(<FuncDomain {...baseProps} />)
    vi.mocked(menuActions.onUpdateApiKey).mockClear()
    vi.mocked(emiter.emit).mockClear()

    fireEvent.click(screen.getByTestId('ce-redeem-success'))

    expect(menuActions.onUpdateApiKey).toHaveBeenCalledOnce()
    expect(emiter.emit).toHaveBeenCalledOnce()
    expect(emiter.emit).toHaveBeenCalledWith('onRefreshCommunityApiKeys', '')
  })

  it('充值成功时调用 onUpdateApiKey 并广播 onRefreshCommunityApiKeys 各一次', () => {
    render(<FuncDomain {...baseProps} />)
    vi.mocked(menuActions.onUpdateApiKey).mockClear()
    vi.mocked(emiter.emit).mockClear()

    fireEvent.click(screen.getByTestId('ce-recharge-pay-success'))

    expect(menuActions.onUpdateApiKey).toHaveBeenCalledOnce()
    expect(emiter.emit).toHaveBeenCalledOnce()
    expect(emiter.emit).toHaveBeenCalledWith('onRefreshCommunityApiKeys', '')
  })
})

describe('UIOpNotice 更新按钮状态与文案', () => {
  beforeEach(() => {
    edition.community = true
    edition.yakit = true
    edition.enterprise = false
    eeConfig.value = []
    versionSlots.latestYakit = { version: 'v1.4.9', ok: true }
    versionSlots.localYakit = '1.4.9'
    versionSlots.latestYak = '1.4.9'
    versionSlots.currentYak = 'dev'
    versionSlots.intranetFile = ''
    engineList.value = []
    // 挂载时立即执行一次版本拉取（替代真实轮询的 runImmediately）
    ;(startIdleVisibleInterval as unknown as { mockImplementation: (fn?: () => void) => unknown }).mockImplementation(
      (fn?: () => void) => {
        fn?.()
        return () => {}
      },
    )
  })

  afterEach(() => {
    ;(startIdleVisibleInterval as unknown as { mockImplementation: (fn?: () => void) => unknown }).mockImplementation(
      () => () => {},
    )
    edition.enterprise = false
    eeConfig.value = []
    Object.assign(userInfo, { isLogin: false, platform: 'github', user_id: 0, token: '' })
  })

  it('退出后重新登录会触发任务检查，仅刷新凭证不会重复触发', () => {
    Object.assign(userInfo, { isLogin: true, platform: 'company', user_id: 1, token: 'account-one' })
    startTaskNotification.mockClear()
    const view = render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(startTaskNotification).toHaveBeenCalledTimes(1)
    Object.assign(userInfo, { token: 'refreshed-token' })
    view.rerender(<UIOpNotice isEngineLink={false} isRemoteMode={false} />)
    expect(startTaskNotification).toHaveBeenCalledTimes(1)
    Object.assign(userInfo, { isLogin: false, user_id: 0, token: '' })
    view.rerender(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(startTaskNotification).toHaveBeenCalledTimes(2)
    Object.assign(userInfo, { isLogin: true, user_id: 2, token: 'account-two' })
    view.rerender(<UIOpNotice isEngineLink={false} isRemoteMode={false} />)
    expect(startTaskNotification).toHaveBeenCalledTimes(3)
  })

  // css modules 在 vitest 中被 stub 为空对象（见 vitest.config.ts stub-style-modules），
  // 无法断言 yakit-button-primary 类名，这里以按钮文案区分：有更新显示“更新”，无更新显示版本号。
  // 冷缓存环境首例要承担模块懒编译成本，测试超时给足余量（CI 同为冷环境）。
  it('社区版官方有新版时按钮显示更新', async () => {
    versionSlots.latestYakit = { version: 'v1.4.10', ok: true }
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'FuncDomain.update' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('社区版无更新时按钮显示当前本地版本号', async () => {
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'v1.4.9' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('官方版本拉取失败时按钮仍显示本地版本号', async () => {
    versionSlots.latestYakit = { version: '', ok: false }
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'v1.4.9' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('引擎低于主推版本时按钮显示更新', async () => {
    engineList.value = ['v1.4.9', 'v1.4.8']
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'FuncDomain.update' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('内网模式下官方不可达但内网有新版时按钮仍显示更新', async () => {
    edition.enterprise = true
    eeConfig.value = [{ configName: 'clientUpdateType', isOpen: true }]
    versionSlots.latestYakit = { version: '', ok: false }
    versionSlots.intranetFile = 'D:/release/EnpriTrace-1.4.10-windows-amd64.exe'
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    // 内网配置经 200ms 防抖生效后再拉取内网版本号
    expect(await screen.findByRole('button', { name: 'FuncDomain.update' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('内网模式下无更新时按钮显示本地版本号', async () => {
    edition.enterprise = true
    eeConfig.value = [{ configName: 'clientUpdateType', isOpen: true }]
    versionSlots.intranetFile = 'D:/release/EnpriTrace-1.4.9-windows-amd64.exe'
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'v1.4.9' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('当前版本高于线上版本时不显示更新', async () => {
    versionSlots.localYakit = '1.4.9-1222-beta2'
    versionSlots.latestYakit = { version: 'v1.4.9-1219', ok: true }
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'v1.4.9-1222-beta2' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('当前版本低于线上版本时显示更新', async () => {
    versionSlots.localYakit = '1.4.9-1219'
    versionSlots.latestYakit = { version: 'v1.4.9-1222', ok: true }
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'FuncDomain.update' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('同日期仅后缀不同时不显示更新', async () => {
    versionSlots.localYakit = '1.4.9-1223-beta1'
    versionSlots.latestYakit = { version: 'v1.4.9-1223-beta2', ok: true }
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'v1.4.9-1223-beta1' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('alpha 日期版落后于后续日期版时显示更新', async () => {
    versionSlots.localYakit = '1.4.9-alpha1217d'
    versionSlots.latestYakit = { version: 'v1.4.9-1219', ok: true }
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'FuncDomain.update' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('更新通知里的版本号不带 v 前缀', async () => {
    versionSlots.localYakit = '1.4.9-1222-beta2'
    versionSlots.latestYakit = { version: 'v1.4.9-1219', ok: true }
    versionSlots.currentYak = 'v1.4.9-beta12'
    versionSlots.latestYak = '1.4.9-beta12'
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    fireEvent.click(await screen.findByRole('button', { name: 'v1.4.9-1222-beta2' }, { timeout: 3000 }))
    expect(await screen.findByText('当前版本: 1.4.9-1222-beta2')).toBeInTheDocument()
    expect(screen.getByText('当前版本: 1.4.9-beta12')).toBeInTheDocument()
    expect(screen.getByText(/社区版 Yakit 1\.4\.9-1219/)).toBeInTheDocument()
    expect(screen.getByText('Yaklang 1.4.9-beta12')).toBeInTheDocument()
    expect(screen.queryByText('当前版本: v1.4.9-1222-beta2')).not.toBeInTheDocument()
    expect(screen.queryByText('当前版本: v1.4.9-beta12')).not.toBeInTheDocument()
    expect(screen.queryByText(/社区版 Yakit v1\.4\.9-1219/)).not.toBeInTheDocument()
    expect(screen.queryByText('Yaklang v1.4.9-beta12')).not.toBeInTheDocument()
  }, 15000)

  it('Yaklang 当前版本带 v 且与主推版本相同时不显示更新', async () => {
    versionSlots.currentYak = 'v1.4.9-beta12'
    versionSlots.latestYak = '1.4.9-beta12'
    engineList.value = ['1.4.9-beta12', '1.4.9-beta11']
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'v1.4.9' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('大写 V 前缀版本号同样被去除并参与 Yaklang 比对', async () => {
    versionSlots.currentYak = 'V1.4.9-beta12'
    versionSlots.latestYak = 'V1.4.9-beta12'
    engineList.value = ['1.4.9-beta12', '1.4.9-beta11']
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    expect(await screen.findByRole('button', { name: 'v1.4.9' }, { timeout: 3000 })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'v1.4.9' }))
    expect(await screen.findByText('当前版本: 1.4.9-beta12')).toBeInTheDocument()
    expect(screen.getByText('Yaklang 1.4.9-beta12')).toBeInTheDocument()
    expect(screen.queryByText(/V1\.4\.9-beta12/)).not.toBeInTheDocument()
  }, 15000)

  const openUpdateNotice = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'v1.4.9' }, { timeout: 3000 }))
    expect(await screen.findByText('更新通知')).toBeInTheDocument()
  }

  it('打开更新通知后显示刷新按钮', async () => {
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    expect(screen.getByRole('button', { name: 'YakitButton.refresh' })).toBeInTheDocument()
  }, 15000)

  it('点击刷新时图标转动，结束后停止', async () => {
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    const refreshBtn = screen.getByTitle('YakitButton.refresh')

    fireEvent.click(refreshBtn)

    expect(screen.getByTitle('YakitButton.refresh')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByTitle('YakitButton.refresh').querySelector('.icon-rotate-animation')).toBeInTheDocument()
    await waitFor(
      () => {
        expect(screen.getByTitle('YakitButton.refresh')).toHaveAttribute('aria-busy', 'false')
      },
      { timeout: 3000 },
    )
    expect(screen.getByTitle('YakitButton.refresh').querySelector('.icon-rotate-animation')).not.toBeInTheDocument()
  }, 15000)

  it('刷新进行中再次点击不会重复请求', async () => {
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    vi.mocked(grpcFetchLatestYakitVersion).mockClear()

    fireEvent.click(screen.getByTitle('YakitButton.refresh'))
    fireEvent.click(screen.getByTitle('YakitButton.refresh'))

    await waitFor(() => {
      expect(grpcFetchLatestYakitVersion).toHaveBeenCalledTimes(1)
    })
  }, 15000)

  it('点击刷新会重新拉取版本和更新内容', async () => {
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    vi.mocked(grpcFetchLatestYakitVersion).mockClear()
    vi.mocked(grpcFetchLatestYakVersion).mockClear()
    vi.mocked(engineFetchList).mockClear()
    vi.mocked(NetWorkApi).mockClear()

    fireEvent.click(screen.getByTitle('YakitButton.refresh'))

    await waitFor(() => {
      expect(grpcFetchLatestYakitVersion).toHaveBeenCalled()
      expect(grpcFetchLatestYakVersion).toHaveBeenCalled()
      expect(engineFetchList).toHaveBeenCalled()
      expect(NetWorkApi).toHaveBeenCalledWith(expect.objectContaining({ url: 'yak/versions/info' }))
    })
  }, 15000)

  it('刷新后发现新版本时按钮变为更新', async () => {
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    versionSlots.latestYakit = { version: 'v1.4.10', ok: true }

    fireEvent.click(screen.getByTitle('YakitButton.refresh'))

    expect(await screen.findByRole('button', { name: 'FuncDomain.update' }, { timeout: 3000 })).toBeInTheDocument()
  }, 15000)

  it('内网模式下点击刷新会重新拉取内网版本', async () => {
    edition.enterprise = true
    eeConfig.value = [{ configName: 'clientUpdateType', isOpen: true }]
    versionSlots.intranetFile = 'D:/release/EnpriTrace-1.4.9-windows-amd64.exe'
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    await waitFor(() => {
      expect(grpcFetchIntranetYakitVersion).toHaveBeenCalled()
    })
    vi.mocked(grpcFetchIntranetYakitVersion).mockClear()

    fireEvent.click(screen.getByTitle('YakitButton.refresh'))

    await waitFor(() => {
      expect(grpcFetchIntranetYakitVersion).toHaveBeenCalled()
    })
  }, 15000)

  it('切换启动检测更新只保存开关，不重新拉取版本', async () => {
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    vi.mocked(grpcFetchLatestYakitVersion).mockClear()
    vi.mocked(grpcFetchLatestYakVersion).mockClear()
    vi.mocked(NetWorkApi).mockClear()
    vi.mocked(setLocalValue).mockClear()

    fireEvent.click(screen.getByRole('switch'))

    expect(setLocalValue).toHaveBeenCalledWith('no-autoboot-latest-version-check', expect.any(Boolean))
    expect(grpcFetchLatestYakitVersion).not.toHaveBeenCalled()
    expect(grpcFetchLatestYakVersion).not.toHaveBeenCalled()
    expect(NetWorkApi).not.toHaveBeenCalled()
  }, 15000)

  it('刷新请求失败时转圈仍会停止', async () => {
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    vi.mocked(grpcFetchLatestYakitVersion).mockImplementationOnce(() => Promise.reject(new Error('failed')))

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.refresh' }))
    expect(screen.getByRole('button', { name: 'YakitButton.refresh' })).toHaveAttribute('aria-busy', 'true')

    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: 'YakitButton.refresh' })).toHaveAttribute('aria-busy', 'false')
      },
      { timeout: 3000 },
    )
  }, 15000)

  it('请求耗时超过最短转圈时间时保持转圈直到请求完成', async () => {
    render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    let resolveLatest: (value: string) => void = () => {}
    vi.mocked(grpcFetchLatestYakitVersion).mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveLatest = resolve
        }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.refresh' }))
    expect(screen.getByRole('button', { name: 'YakitButton.refresh' })).toHaveAttribute('aria-busy', 'true')

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600))
    })
    expect(screen.getByRole('button', { name: 'YakitButton.refresh' })).toHaveAttribute('aria-busy', 'true')

    await act(async () => {
      resolveLatest('v1.4.9')
    })
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: 'YakitButton.refresh' })).toHaveAttribute('aria-busy', 'false')
      },
      { timeout: 1000 },
    )
  }, 15000)

  it('请求未完成时卸载不会在请求结束后残留状态更新', async () => {
    const view = render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    let resolveLatest: (value: string) => void = () => {}
    vi.mocked(grpcFetchLatestYakitVersion).mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveLatest = resolve
        }),
    )
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.refresh' }))
    expect(screen.getByRole('button', { name: 'YakitButton.refresh' })).toHaveAttribute('aria-busy', 'true')
    view.unmount()

    await act(async () => {
      resolveLatest('v1.4.9')
      await Promise.resolve()
    })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600))
    })
    expect(errorSpy.mock.calls.flat().join(' ')).not.toMatch(/unmounted|setState/i)
    errorSpy.mockRestore()
  }, 15000)

  it('最短转圈定时器未结束时卸载会清掉定时器', async () => {
    const view = render(<UIOpNotice isEngineLink={true} isRemoteMode={false} />)
    await openUpdateNotice()
    const clearSpy = vi.spyOn(global, 'clearTimeout')

    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.refresh' }))
    expect(screen.getByRole('button', { name: 'YakitButton.refresh' })).toHaveAttribute('aria-busy', 'true')
    await waitFor(() => expect(grpcFetchLatestYakitVersion).toHaveBeenCalled())
    view.unmount()

    expect(clearSpy).toHaveBeenCalled()
    clearSpy.mockRestore()
  }, 15000)
})

describe('hasNewerVersion 只比较日期前缀', () => {
  it.each([
    ['v1.4.9-1224-beta2', '1.4.9-1223-beta1', true],
    ['v1.4.9-1222', '1.4.9-1219', true],
    ['v1.4.10', '1.4.9-1219', true],
    ['v1.5.0-0109', '1.4.9-1219', true],
    ['v1.4.9-1219', '1.4.9', true],
    ['v1.4.9-1218', '1.4.9-alpha1217d', true],
    ['v1.4.9-1219', '1.4.9-alpha1217d', true],
    ['v1.4.9-0109', '1.4.9-1219', true],
    ['v1.4.9-0109', '1.4.9-1030', true],
    ['v1.4.9-0109', '1.4.9-0924', true],
    ['v1.4.9-0109', '1.4.9-0711', true],
    ['v1.4.9-0310', '1.4.9-1219', true],
    ['v1.4.9-0310', '1.4.9-0924', true],
    ['v1.4.9-1219', '1.4.9-0109', true],
    ['v1.4.9-0711', '1.4.9-0109', true],
    ['v1.4.9-0301', '1.4.9-0229', true],
    ['v2.0.0', '1.4.9-1219', true],
    // 非法 MMDD（月份 13）回退按数字比较
    ['v1.4.9-1301', '1.4.9-1219', true],
    ['v1.4.9', 'dev', true],
    ['v1.4.9', 'vdev', true],
  ] as const)('线上 %s 相对当前 %s 需要更新', (latest, current, expected) => {
    expect(hasNewerVersion(latest, current)).toBe(expected)
  })

  it.each([
    ['v1.4.9-1223-beta2', '1.4.9-1223-beta1', false],
    ['v1.4.9-1223', '1.4.9-1223-beta1', false],
    ['v1.4.9-1223-beta1', '1.4.9-1223', false],
    ['v1.4.9-1222', '1.4.9-1222-beta2', false],
    ['v1.4.9', '1.4.9-beta1', false],
    ['v1.4.9-beta1', '1.4.9', false],
    ['v1.4.9-beta1', '1.4.9-beta2', false],
    ['v1.4.9-1219', '1.4.9-1222-beta2', false],
    ['v1.4.9-1030', '1.4.9-1219', false],
    ['v1.4.9-0924', '1.4.9-1219', false],
    ['v1.4.9', '1.4.9-1219', false],
    ['v1.4.9-0229', '1.4.9-0301', false],
    ['v1.4.9-alpha1217d', '1.4.9-alpha1217c', false],
    ['v1.4.9', '1.4.9', false],
    ['V1.4.9-1223', 'v1.4.9-1223-beta9', false],
    ['v1.4.9-1219', '2.0.0', false],
    // 非法 MMDD（日期 99 / 月份 13）回退按数字比较
    ['v1.4.9-0999', '1.4.9-1219', false],
    ['v1.4.9-1219', '1.4.9-1301', false],
    // 版本号无法解析为 major.minor.patch
    ['v1.4', '1.4.9', false],
    ['foo', '1.4.9', false],
    ['v1.4.9', '1.4.9.1', false],
    ['', '1.4.9', false],
  ] as const)('线上 %s 相对当前 %s 无需更新', (latest, current, expected) => {
    expect(hasNewerVersion(latest, current)).toBe(expected)
  })
})
