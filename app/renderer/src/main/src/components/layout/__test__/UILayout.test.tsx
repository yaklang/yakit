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

import { useEffect, type ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  startIdleVisibleInterval,
  grpcFetchYakInstallResult,
  headerState,
  watchdogCallbacks,
  temporaryProjectState,
  projectModalProps,
  saveTemporaryProjectAsProject,
  setCurrentProjectRpc,
  enterpriseUsageStatistics,
  layoutStore,
} = vi.hoisted(() => ({
  headerState: {
    system: 'Darwin',
    portable: true,
    ready: true,
    community: true,
    memfit: false,
    irify: false,
    projectManage: false,
    engineMode: 'remote',
  },
  watchdogCallbacks: {
    onReady: undefined as (() => void) | undefined,
    onFailed: undefined as ((count: number) => void) | undefined,
  },
  startIdleVisibleInterval: vi.fn(() => vi.fn()),
  grpcFetchYakInstallResult: vi.fn().mockResolvedValue(true),
  temporaryProjectState: {
    temporaryProjectId: '',
    delTemporaryProject: vi.fn(async (): Promise<boolean> => true),
  },
  projectModalProps: {
    current: null as null | {
      visible?: boolean
      setVisible: (open: boolean) => void
      onModalSubmit: (
        type: string,
        value?: { ProjectName?: string; Description?: string; FolderId?: number; ChildFolderId?: number },
      ) => void
    },
  },
  saveTemporaryProjectAsProject: vi.fn(),
  setCurrentProjectRpc: vi.fn(),
  enterpriseUsageStatistics: vi.fn(),
  layoutStore: {
    userInfo: { isLogin: false, token: undefined as string | undefined },
    eeSystemConfig: [] as Array<{ configName: string; isOpen: boolean }>,
  },
}))

const layoutMocks = vi.hoisted(() => ({
  setCurrentProject: setCurrentProjectRpc,
  flushWebFuzzerBeforeProjectSwitch: vi.fn(async () => {}),
  saveAIAgentCache: { flush: vi.fn(async () => {}) },
}))

const eventBusMock = vi.hoisted(() => {
  const listeners = new Map<string, Set<(...args: any[]) => void>>()
  return {
    on: vi.fn((event: string, handler: (...args: any[]) => void) => {
      const set = listeners.get(event) ?? new Set()
      set.add(handler)
      listeners.set(event, set)
    }),
    off: vi.fn((event: string, handler: (...args: any[]) => void) => {
      listeners.get(event)?.delete(handler)
    }),
    emit: vi.fn((event: string, ...args: any[]) => {
      listeners.get(event)?.forEach((handler) => handler(...args))
    }),
    clear: () => listeners.clear(),
  }
})

const notificationMock = vi.hoisted(() => ({
  failed: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  yakitFailed: vi.fn(),
  yakitNotify: vi.fn(),
}))

const hintMock = vi.hoisted(() => ({ props: undefined as Record<string, any> | undefined }))

vi.mock('@/utils/scheduleIdleTask', () => ({ startIdleVisibleInterval }))

vi.mock('@/apiUtils/grpc', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    grpcFetchYakInstallResult,
    grpcFetchLatestYakVersion: vi.fn().mockResolvedValue(''),
  }
})

vi.mock('@/components/layout/YaklangEngineWatchDog', () => ({
  YaklangEngineWatchDog: ({ onReady, onFailed }: { onReady?: () => void; onFailed?: (count: number) => void }) => {
    watchdogCallbacks.onReady = onReady
    watchdogCallbacks.onFailed = onFailed
    const { useEffect } = require('react')
    useEffect(() => {
      if (headerState.ready) onReady?.()
    }, [])
    return null
  },
}))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: 'zh' }, i18nRefresh: 0 }),
}))

vi.mock('@/utils/envfile', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    isEnpriTraceAgent: () => headerState.portable,
    isEnpriTrace: () => false,
    isEnterpriseEdition: () => false,
    isCommunityYakit: () => false,
    isCommunityEdition: () => headerState.community,
    isMemfit: () => headerState.memfit,
    isIRify: () => headerState.irify,
    getReleaseEditionName: () => 'Yakit',
    GetConnectPort: () => 9011,
  }
})

vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn().mockResolvedValue(''),
  setRemoteValue: vi.fn(),
  getLocalValue: vi.fn().mockResolvedValue(''),
  setLocalValue: vi.fn(),
}))

vi.mock('@/utils/eventBus/eventBus', () => ({
  default: eventBusMock,
}))

vi.mock('@/utils/notification', () => notificationMock)

vi.mock('@/store', () => ({
  useStore: () => ({ userInfo: layoutStore.userInfo }),
  useYakitDynamicStatus: () => ({
    dynamicStatus: { isDynamicStatus: false },
    setDynamicStatus: vi.fn(),
  }),
  useEeSystemConfig: () => ({ eeSystemConfig: layoutStore.eeSystemConfig }),
}))

vi.mock('../useEnterpriseUsageStatistics', () => ({
  useEnterpriseUsageStatistics: enterpriseUsageStatistics,
}))

vi.mock('@/store/temporaryProject', () => ({
  useTemporaryProjectStore: Object.assign(
    () => ({ setTemporaryProjectNoPromptFlag: vi.fn(), ...temporaryProjectState }),
    { getState: () => temporaryProjectState },
  ),
}))

vi.mock('@/store/screenRecorder', () => ({
  useScreenRecorder: () => ({
    screenRecorderInfo: { isRecording: false, token: '' },
    setRecording: vi.fn(),
  }),
}))

vi.mock('@/store/performanceSampling', () => ({
  usePerformanceSampling: () => ({
    performanceSamplingInfo: { isSampling: false, log: [] },
    resetPerformanceSampling: vi.fn(),
  }),
}))

vi.mock('@/store/yakMcpStream', () => ({
  useSyncYakMcpStream: () => ({
    mcpStreamInfo: { mcpCurrent: null, mcpServerUrl: '' },
  }),
}))

vi.mock('@/constants/hardware', () => ({
  SystemInfo: {
    get isDev() {
      return !headerState.projectManage
    },
  },
  handleFetchArchitecture: vi.fn(),
  handleFetchIsDev: vi.fn(),
}))

vi.mock('@/services/electronBridge', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  const unsubscribe = () => undefined
  return {
    ...actual,
    yakitSystem: {
      ...(actual.yakitSystem as Record<string, unknown>),
      fetchSystemName: vi.fn(async () => headerState.system),
    },
    yakitProject: {
      ...(actual.yakitProject as Record<string, unknown>),
      getDefaultProjectEx: vi.fn().mockResolvedValue({ Id: 1, ProjectName: '[default]' }),
      getCurrentProjectEx: vi.fn().mockResolvedValue({ Id: 1, ProjectName: '[default]' }),
      saveTemporaryProjectAsProject,
      setCurrentProject: setCurrentProjectRpc,
    },
    yakitUILayout: new Proxy(
      {},
      {
        get: (_target, prop) => {
          if (prop === 'onFromEngineLinkWindow') {
            return vi.fn((callback) => {
              callback({ credential: { Mode: headerState.engineMode } })
              return unsubscribe
            })
          }
          if (String(prop).startsWith('on')) return vi.fn(() => unsubscribe)
          return vi.fn().mockResolvedValue(undefined)
        },
      },
    ),
  }
})

vi.mock('lottie-web', () => ({ default: vi.fn() }))
vi.mock('../basics/NewYakitLoading', () => ({
  NewYakitLoading: () => null,
}))

vi.mock('@/utils/duplex/duplex', () => ({
  closeDuplexConn: vi.fn(),
  startupDuplexConn: vi.fn(),
  serverPushStatus: false,
}))

vi.mock('@/store/softMode', () => ({
  useSoftMode: () => ({ softMode: '', setSoftMode: vi.fn() }),
}))

vi.mock('@/utils/visitorsStatistics', () => ({
  visitorsStatisticsFun: vi.fn(),
}))

vi.mock('@/pages/dynamicControl/remoteOperation', () => ({
  remoteOperation: vi.fn(),
}))

vi.mock('@/pages/spaceEngine/utils', () => ({
  handleAIConfig: vi.fn(),
  apiGetGlobalNetworkConfig: vi.fn().mockResolvedValue({}),
  apiSetGlobalNetworkConfig: vi.fn(),
}))

vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  showYakitModal: vi.fn(),
}))

vi.mock('@/utils/openWebsite', () => ({
  openABSFileLocated: vi.fn(),
}))

vi.mock('@/utils/logCollection', () => ({
  debugToPrintLog: vi.fn(),
}))

vi.mock('@/utils/getMainOperatorPageBodyContainer', () => ({
  getMainOperatorPageBodyContainer: () => document.body,
}))

vi.mock('../utils', () => ({
  apiSplitUpload: vi.fn(),
  grpcExportProject: vi.fn(),
  grpcGetProjects: vi.fn().mockResolvedValue({ Projects: [] }),
}))

vi.mock('@/pages/pluginHub/utils/grpc', () => ({
  grpcFetchLocalPluginDetail: vi.fn(),
}))

vi.mock('../MacUIOp', () => ({ MacUIOp: () => null }))
vi.mock('../WinUIOp', () => ({
  WinUIOp: () => null,
  TemporaryProjectPop: ({ onCancel }: { onCancel: () => void }) => (
    <div>
      UIOp.exitTempProject
      <button onClick={onCancel}>取消退出</button>
    </div>
  ),
}))
vi.mock('../PerformanceDisplay', () => ({ PerformanceDisplay: () => null }))
vi.mock('../FuncDomain', () => ({
  FuncDomain: ({
    homeIcon,
    canSaveTemporaryProject,
    typeCallback,
  }: {
    homeIcon?: ReactNode
    canSaveTemporaryProject?: boolean
    typeCallback: (type: string) => void
  }) => (
    <>
      {homeIcon}
      {canSaveTemporaryProject && (
        <button onClick={() => typeCallback('saveTemporaryProject')}>FuncDomain.saveTemporaryProject</button>
      )}
    </>
  ),
  UIOpNotice: () => null,
}))
vi.mock('../YakitGlobalHost', () => ({ YakitGlobalHost: () => null }))
vi.mock('@yakit-libs/yakit-ui-icons/solid', async (importOriginal) => ({
  ...((await importOriginal()) as Record<string, unknown>),
  HomeSolid: () => <svg aria-label="home" />,
}))
vi.mock('../MenuCollapseIcon', () => ({
  MenuCollapseIcon: () => <svg aria-label="park-above" />,
}))
vi.mock('../menuVisibilityGuide/MenuVisibilityGuide', () => ({
  MENU_VISIBILITY_GUIDE_HEADER_TARGET: 'menu-visibility-guide-header',
  MENU_VISIBILITY_GUIDE_TAB_ADD_TARGET: 'menu-visibility-guide-tab-add',
  MenuVisibilityGuide: () => null,
}))
vi.mock('../GlobalState', () => ({ GlobalState: () => null }))
vi.mock('../AllKillEngineConfirm', () => ({ AllKillEngineConfirm: () => null }))
vi.mock('../basics/YakitLoading', () => ({ EngineModeVerbose: () => 'local' }))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({ children }: { children?: React.ReactNode }) => <button>{children}</button>,
}))
vi.mock('@/store/pageInfo', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    flushWebFuzzerBeforeProjectSwitch: layoutMocks.flushWebFuzzerBeforeProjectSwitch,
    saveAIAgentCache: layoutMocks.saveAIAgentCache,
  }
})

vi.mock('@/components/yakitUI/YakitHint/YakitHint', () => ({
  YakitHint: (props: Record<string, any>) => {
    hintMock.props = props
    return props.visible ? <span>{props.title}</span> : null
  },
}))
vi.mock('@/components/yakitUI/YakitSpin/YakitSpin', () => ({
  YakitSpin: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/components/yakitUI/YakitPopover/YakitPopover', () => ({
  YakitPopover: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}))
vi.mock('@/pages/softwareSettings/ProjectManage', () => ({
  default: () => null,
  NewProjectAndFolder: (props: {
    visible?: boolean
    setVisible: (open: boolean) => void
    onModalSubmit: (
      type: string,
      value?: { ProjectName?: string; Description?: string; FolderId?: number; ChildFolderId?: number },
    ) => void
  }) => {
    projectModalProps.current = props
    return null
  },
  TransferProject: () => null,
}))
vi.mock('@/pages/softwareSettings/SoftwareSettings', () => ({
  SoftwareSettings: ({ onFinish }: { onFinish: () => void }) => (
    <div data-testid="project-manager">
      <button onClick={onFinish}>进入项目</button>
    </div>
  ),
}))
vi.mock('@/pages/mitm/MITMServerHijacking/MITMPluginOnline', () => ({
  YakitGetOnlinePlugin: () => null,
}))
vi.mock('@/pages/yakRunner/BottomEditorDetails/TerminalBox/TerminalMap', () => ({
  clearTerminalMap: vi.fn(),
  getMapAllTerminalKey: () => [],
}))
vi.mock('@/pages/pluginHub/hooks/useGetSetState', () => {
  const { useRef, useState } = require('react')
  const useGetSetState = (init?: unknown) => {
    const [v, setV] = useState(init)
    const ref = useRef(init)
    const set = (next: unknown) => {
      const value = typeof next === 'function' ? (next as (prev: unknown) => unknown)(ref.current) : next
      ref.current = value
      setV(value)
    }
    return [v, set, () => ref.current]
  }
  return { default: useGetSetState }
})

// 根级 Vitest 将样式映射为空对象，固定本测试依赖的类名以保留 DOM 断言。
vi.mock('../uiLayout.module.scss', () => ({
  default: {
    'mac-header-body': 'mac-header-body',
    'header-body': 'header-body',
    'header-left': 'header-left',
    'header-navigation-wrapper': 'header-navigation-wrapper',
    'header-border-yakit-mask': 'header-border-yakit-mask',
    'yakit-mode-icon': 'yakit-mode-icon',
    'yakit-mode-icon-reverse': 'yakit-mode-icon-reverse',
    'park-above-icon-active': 'park-above-icon-active',
  },
}))

import {
  MENU_VISIBLE_LARGE_SCREEN_MIN_HEIGHT,
  MENU_VISIBLE_LARGE_SCREEN_MIN_WIDTH,
  useMenuHeight,
} from '@/store/menuHeight'
import { CodeGV } from '@/yakitGV'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { failed, success, warn } from '@/utils/notification'
import { yakitProject } from '@/services/electronBridge'
import { NowProjectDescription } from '@/pages/globalVariable'
import UILayout from '../UILayout'
import styles from '../uiLayout.module.scss'

beforeEach(() => {
  vi.stubGlobal('innerWidth', MENU_VISIBLE_LARGE_SCREEN_MIN_WIDTH + 140)
  vi.stubGlobal('innerHeight', MENU_VISIBLE_LARGE_SCREEN_MIN_HEIGHT + 200)
  useMenuHeight.getState().toggleMenuVisibility.cancel()
  headerState.projectManage = false
  headerState.memfit = false
  headerState.irify = false
  headerState.engineMode = 'remote'
  watchdogCallbacks.onReady = undefined
  watchdogCallbacks.onFailed = undefined
  useMenuHeight.setState({ isMenuVisible: true, isMenuVisibilityLoading: true })
  vi.mocked(getRemoteValue).mockReset().mockResolvedValue('')
  vi.mocked(setRemoteValue).mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  cleanup()
  useMenuHeight.getState().toggleMenuVisibility.cancel()
  useMenuHeight.setState({ isMenuVisible: true })
  vi.unstubAllGlobals()
})

describe('UILayout 引擎连接后的安装探测轮询', () => {
  beforeEach(() => {
    startIdleVisibleInterval.mockClear()
    grpcFetchYakInstallResult.mockClear()
    enterpriseUsageStatistics.mockClear()
    layoutStore.userInfo = { isLogin: false, token: undefined }
    layoutStore.eeSystemConfig = []
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('探活 Ready 后置 engineLink 并启动引擎安装探测', async () => {
    render(<UILayout />)
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(startIdleVisibleInterval).toHaveBeenCalled()
  })

  it('将企业采集配置和登录凭证接入使用统计 hook', () => {
    layoutStore.userInfo = { isLogin: true, token: 'enterprise-token' }
    layoutStore.eeSystemConfig = [{ configName: 'collectData', isOpen: true }]

    render(<UILayout />)

    expect(enterpriseUsageStatistics).toHaveBeenCalledWith(true, true, 'enterprise-token')
  })
})

describe('UILayout 标题栏导航图标', () => {
  beforeEach(() => {
    headerState.portable = false
    headerState.ready = true
    headerState.community = true
  })

  afterEach(() => {
    cleanup()
    headerState.portable = true
    headerState.ready = true
    headerState.system = 'Darwin'
    headerState.community = true
    vi.clearAllMocks()
  })

  it.each(['Darwin', 'Windows_NT', 'Linux'])('%s 中 Home 后展示 Park，点击切换菜单状态和选中背景', async (system) => {
    headerState.system = system
    const { container } = render(<UILayout />)
    await waitFor(() => expect(screen.getByLabelText('park-above')).toBeInTheDocument())
    await waitFor(() =>
      expect(container.querySelector('.' + styles['mac-header-body']) !== null).toBe(system === 'Darwin'),
    )
    const navigation = container.querySelector('.' + styles['header-navigation-wrapper'])
    expect(navigation).not.toBeNull()
    const home = screen.getByLabelText('home').closest('.' + styles['yakit-mode-icon'])!
    if (system === 'Darwin') {
      expect(home).not.toHaveClass(styles['yakit-mode-icon-reverse'])
    } else {
      expect(home).toHaveClass(styles['yakit-mode-icon-reverse'])
    }
    expect(Array.from(navigation!.querySelectorAll('svg')).map((icon) => icon.getAttribute('aria-label'))).toEqual([
      'home',
      'park-above',
    ])
    const header = container.querySelector('.' + styles['header-body']) as HTMLElement
    expect(header.style.borderBottomWidth).toBe('')
    const button = screen.getByLabelText('UILayout.toggleMenu')
    fireEvent.mouseEnter(button)
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('UILayout.hideMenu'))
    fireEvent.mouseLeave(button)
    expect(button.tagName).toBe('DIV')
    expect(button).toContainElement(screen.getByLabelText('park-above'))
    expect(button).not.toHaveAttribute('role')
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveClass(styles['park-above-icon-active'])
    fireEvent.click(button)
    expect(useMenuHeight.getState().isMenuVisible).toBe(false)
    expect(setRemoteValue).toHaveBeenCalledWith(CodeGV.MenuVisible, 'false')
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(button).not.toHaveClass(styles['park-above-icon-active'])
    expect(header).toHaveStyle({ borderBottomWidth: '0px' })
    fireEvent.mouseEnter(button)
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('UILayout.showMenu'))
    fireEvent.mouseLeave(button)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 500))
    })
    fireEvent.click(button)
    expect(useMenuHeight.getState().isMenuVisible).toBe(true)
    expect(setRemoteValue).toHaveBeenCalledWith(CodeGV.MenuVisible, 'true')
    expect(header.style.borderBottomWidth).toBe('')
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(button).toHaveClass(styles['park-above-icon-active'])
  })

  it.each(['true', 'false'])('引擎连接后从缓存 %s 恢复菜单显隐', async (cached) => {
    vi.mocked(getRemoteValue).mockImplementation((key) => Promise.resolve(key === CodeGV.MenuVisible ? cached : ''))

    render(<UILayout />)

    await waitFor(() => expect(screen.getByLabelText('UILayout.toggleMenu')).toHaveAttribute('aria-pressed', cached))
    expect(getRemoteValue).toHaveBeenCalledWith(CodeGV.MenuVisible)
    expect(setRemoteValue).not.toHaveBeenCalledWith(CodeGV.MenuVisible, expect.anything())
  })

  it('缓存恢复完成前不显示菜单开关', async () => {
    let resolveCache!: (value: string) => void
    const cache = new Promise<string>((resolve) => {
      resolveCache = resolve
    })
    vi.mocked(getRemoteValue).mockImplementation((key) => (key === CodeGV.MenuVisible ? cache : Promise.resolve('')))

    render(<UILayout />)

    await waitFor(() => expect(getRemoteValue).toHaveBeenCalledWith(CodeGV.MenuVisible))
    expect(screen.queryByLabelText('UILayout.toggleMenu')).not.toBeInTheDocument()
    await act(async () => resolveCache('false'))
    await waitFor(() => expect(screen.getByLabelText('UILayout.toggleMenu')).toHaveAttribute('aria-pressed', 'false'))
  })

  it('切换后重新挂载布局会恢复已保存的显隐状态', async () => {
    let cached = 'false'
    vi.mocked(getRemoteValue).mockImplementation((key) => Promise.resolve(key === CodeGV.MenuVisible ? cached : ''))
    vi.mocked(setRemoteValue).mockImplementation(async (key, value) => {
      if (key === CodeGV.MenuVisible) cached = value
    })
    const first = render(<UILayout />)
    await waitFor(() => expect(screen.getByLabelText('UILayout.toggleMenu')).toHaveAttribute('aria-pressed', 'false'))

    fireEvent.click(screen.getByLabelText('UILayout.toggleMenu'))
    expect(cached).toBe('true')
    first.unmount()
    useMenuHeight.setState({ isMenuVisible: false })
    render(<UILayout />)

    await waitFor(() => expect(screen.getByLabelText('UILayout.toggleMenu')).toHaveAttribute('aria-pressed', 'true'))
  })

  it('本地引擎恢复时复用未完成的初始化，成功后才能切换菜单', async () => {
    headerState.engineMode = 'local'
    let resolveCache!: (value: string) => void
    const cache = new Promise<string>((resolve) => {
      resolveCache = resolve
    })
    const readMenuCache = vi.fn().mockReturnValue(cache)
    vi.mocked(getRemoteValue).mockImplementation((key) =>
      key === CodeGV.MenuVisible ? readMenuCache() : Promise.resolve(''),
    )

    render(<UILayout />)
    await waitFor(() => expect(readMenuCache).toHaveBeenCalledTimes(1))
    expect(screen.queryByLabelText('UILayout.toggleMenu')).not.toBeInTheDocument()

    act(() => watchdogCallbacks.onFailed?.(1))
    act(() => watchdogCallbacks.onReady?.())
    expect(readMenuCache).toHaveBeenCalledTimes(1)
    expect(screen.queryByLabelText('UILayout.toggleMenu')).not.toBeInTheDocument()
    expect(useMenuHeight.getState().isMenuVisibilityLoading).toBe(true)

    await act(async () => resolveCache('false'))
    await waitFor(() => expect(screen.getByLabelText('UILayout.toggleMenu')).toHaveAttribute('aria-pressed', 'false'))
    expect(screen.getByLabelText('UILayout.toggleMenu')).toHaveAttribute('aria-disabled', 'false')
    expect(screen.getByLabelText('UILayout.toggleMenu')).toHaveAttribute('aria-busy', 'false')

    fireEvent.click(screen.getByLabelText('UILayout.toggleMenu'))
    expect(screen.getByLabelText('UILayout.toggleMenu')).toHaveAttribute('aria-pressed', 'true')
    expect(setRemoteValue).toHaveBeenCalledExactlyOnceWith(CodeGV.MenuVisible, 'true')

    expect(useMenuHeight.getState().isMenuVisible).toBe(true)
  })

  it('菜单初始化期间按钮 loading 且不能切换，成功后恢复点击', async () => {
    render(<UILayout />)
    const button = await screen.findByLabelText('UILayout.toggleMenu')
    let resolveCache!: (value: string) => void
    vi.mocked(getRemoteValue).mockReturnValueOnce(
      new Promise<string>((resolve) => {
        resolveCache = resolve
      }),
    )
    let initialization!: Promise<void>
    act(() => {
      initialization = useMenuHeight.getState().initMenuVisibility()
    })

    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAttribute('aria-busy', 'true')
    fireEvent.click(button)
    expect(setRemoteValue).not.toHaveBeenCalled()

    await act(async () => {
      resolveCache('false')
      await initialization
    })

    expect(button).toHaveAttribute('aria-disabled', 'false')
    expect(button).toHaveAttribute('aria-busy', 'false')
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-pressed', 'true')
    expect(setRemoteValue).toHaveBeenCalledExactlyOnceWith(CodeGV.MenuVisible, 'true')
  })

  it.each(['Darwin', 'Windows_NT', 'Linux'])('%s 非社区版保留 Home，隐藏 Park', async (system) => {
    headerState.system = system
    headerState.community = false
    const { container } = render(<UILayout />)
    await waitFor(() => expect(screen.getByLabelText('home')).toBeInTheDocument())
    await waitFor(() =>
      expect(container.querySelector('.' + styles['mac-header-body']) !== null).toBe(system === 'Darwin'),
    )
    expect(screen.queryByLabelText('park-above')).not.toBeInTheDocument()
    expect(getRemoteValue).not.toHaveBeenCalledWith(CodeGV.MenuVisible)
  })

  it.each(['Darwin', 'Windows_NT', 'Linux'])('%s 项目管理界面隐藏 Park，进入项目后恢复', async (system) => {
    headerState.system = system
    headerState.projectManage = true
    vi.mocked(getRemoteValue).mockImplementation(async (key) => (key === CodeGV.MenuVisible ? 'false' : ''))
    const { container } = render(
      <UILayout>
        <div data-testid="workbench" />
      </UILayout>,
    )

    await screen.findByTestId('project-manager')
    const header = container.querySelector<HTMLElement>('.' + styles['header-body'])!
    expect(useMenuHeight.getState().isMenuVisible).toBe(false)
    expect(header.style.borderBottomWidth).toBe('')
    expect(header.querySelector('[class*="header-border-yakit-mask"]')).toBeNull()
    const navigation = header.querySelector('.' + styles['header-navigation-wrapper'])
    expect(navigation?.parentElement).toHaveClass(styles['header-left'])
    expect(screen.getByLabelText('home')).toBeInTheDocument()
    expect(screen.queryByLabelText('park-above')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('UILayout.toggleMenu')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '进入项目' }))

    await screen.findByTestId('workbench')
    expect(header).toHaveStyle({ borderBottomWidth: '0px' })
    expect(screen.getByLabelText('park-above')).toBeInTheDocument()
    expect(screen.getByLabelText('UILayout.toggleMenu')).toBeInTheDocument()
  })

  it.each(['Darwin', 'Windows_NT', 'Linux'])('%s 便携企业版隐藏 Home 和 Park', async (system) => {
    headerState.system = system
    headerState.portable = true
    render(<UILayout />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByLabelText('home')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('park-above')).not.toBeInTheDocument()
  })

  it('引擎未连接时隐藏 Home 和 Park', async () => {
    headerState.ready = false
    render(<UILayout />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.queryByLabelText('home')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('park-above')).not.toBeInTheDocument()
    expect(getRemoteValue).not.toHaveBeenCalledWith(CodeGV.MenuVisible)
  })
})

describe('UILayout 临时项目另存', () => {
  const savedProject = {
    Id: '9',
    ProjectName: 'saved',
    CreatedAt: '1700000000',
    UpdateAt: '1700000001',
    FolderId: '3',
    ChildFolderId: '4',
  }

  beforeEach(() => {
    headerState.portable = false
    headerState.ready = true
    headerState.projectManage = true
    vi.mocked(yakitProject.getCurrentProjectEx).mockResolvedValueOnce({
      Id: 7,
      ProjectName: '[temporary]',
    } as ProjectDescription)
    temporaryProjectState.temporaryProjectId = '7'
    temporaryProjectState.delTemporaryProject.mockReset().mockResolvedValue(true)
    saveTemporaryProjectAsProject.mockReset()
    setCurrentProjectRpc.mockReset().mockResolvedValue(undefined)
    layoutMocks.flushWebFuzzerBeforeProjectSwitch.mockReset().mockResolvedValue(undefined)
    vi.mocked(success).mockClear()
    vi.mocked(warn).mockClear()
    vi.mocked(failed).mockClear()
    projectModalProps.current = null
  })

  afterEach(() => {
    headerState.portable = true
    temporaryProjectState.temporaryProjectId = ''
  })

  const renderWorkspace = async (child = <div data-testid="workbench" />) => {
    render(<UILayout>{child}</UILayout>)
    fireEvent.click(await screen.findByText('进入项目'))
    await screen.findByTestId('workbench')
    await screen.findByText('FuncDomain.saveTemporaryProject')
    expect(projectModalProps.current).not.toBeNull()
  }

  const openAndSubmit = async (
    type: string,
    value: { ProjectName?: string; Description?: string; FolderId?: number; ChildFolderId?: number },
  ) => {
    fireEvent.click(screen.getByText('FuncDomain.saveTemporaryProject'))
    await act(async () => {
      projectModalProps.current?.onModalSubmit(type, value)
    })
  }

  it('另存弹窗接收另存标记，不接收内部来源项目 ID', async () => {
    await renderWorkspace()
    fireEvent.click(screen.getByText('FuncDomain.saveTemporaryProject'))
    expect(projectModalProps.current).toMatchObject({ visible: true, isSaveAs: true })
    expect(projectModalProps.current).not.toHaveProperty('saveAsSourceId')
  })

  it.each(['saveTemporaryOnly', 'saveTemporaryAndEnter'])(
    '另存临时项目（%s）先 flush 草稿再复制数据库',
    async (type) => {
      const order: string[] = []
      layoutMocks.flushWebFuzzerBeforeProjectSwitch.mockImplementationOnce(async () => {
        order.push('flush')
      })
      saveTemporaryProjectAsProject.mockImplementation(async () => {
        order.push('save')
        return savedProject
      })
      await renderWorkspace()
      await openAndSubmit(type, { ProjectName: 'saved' })

      await waitFor(() => expect(order).toContain('save'))
      expect(order.indexOf('flush')).toBeGreaterThanOrEqual(0)
      expect(order.indexOf('flush')).toBeLessThan(order.indexOf('save'))
      expect(layoutMocks.flushWebFuzzerBeforeProjectSwitch).toHaveBeenCalledTimes(1)
    },
  )

  it('另存为项目前 flush 失败时中止复制、切换与删除并保留弹窗', async () => {
    layoutMocks.flushWebFuzzerBeforeProjectSwitch.mockRejectedValueOnce(new Error('offline'))
    saveTemporaryProjectAsProject.mockResolvedValue(savedProject)
    await renderWorkspace()
    await openAndSubmit('saveTemporaryAndEnter', { ProjectName: 'saved' })

    await waitFor(() => expect(failed).toHaveBeenCalledWith('ProjectManage.saveTemporaryProjectFailed: Error: offline'))
    expect(saveTemporaryProjectAsProject).not.toHaveBeenCalled()
    expect(setCurrentProjectRpc).not.toHaveBeenCalled()
    expect(temporaryProjectState.delTemporaryProject).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
    expect(projectModalProps.current?.visible).toBe(true)
  })

  it('仅保存不切换项目、不删除临时项目，并关闭弹窗', async () => {
    saveTemporaryProjectAsProject.mockResolvedValue(savedProject)
    await renderWorkspace()
    await openAndSubmit('saveTemporaryOnly', {
      ProjectName: 'saved',
      Description: 'note',
      FolderId: 3,
      ChildFolderId: 4,
    })

    await waitFor(() => expect(projectModalProps.current?.visible).toBe(false))
    expect(saveTemporaryProjectAsProject).toHaveBeenCalledWith({
      Type: 'project',
      Id: 7,
      ProjectName: 'saved',
      Description: 'note',
      FolderId: 3,
      ChildFolderId: 4,
    })
    expect(setCurrentProjectRpc).not.toHaveBeenCalled()
    expect(temporaryProjectState.delTemporaryProject).not.toHaveBeenCalled()
    expect(success).toHaveBeenCalledWith('ProjectManage.saveTemporaryProjectSuccess')
  })

  it.each([undefined, '0', '7', '-1', '9007199254740993'])('仅保存拒绝无效或重复 Id %s', async (Id) => {
    saveTemporaryProjectAsProject.mockResolvedValue({ Id, ProjectName: 'saved' })
    await renderWorkspace()
    await openAndSubmit('saveTemporaryOnly', { ProjectName: 'saved' })

    await waitFor(() => expect(failed).toHaveBeenCalledWith('ProjectManage.saveTemporaryProjectFailed'))
    expect(setCurrentProjectRpc).not.toHaveBeenCalled()
    expect(temporaryProjectState.delTemporaryProject).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
    expect(projectModalProps.current?.visible).toBe(true)
  })

  it('保存并进入按保存、切换新项目、删除临时项目的顺序执行', async () => {
    const order: string[] = []
    saveTemporaryProjectAsProject.mockImplementation(async () => {
      order.push('save')
      return savedProject
    })
    setCurrentProjectRpc.mockImplementation(async () => {
      order.push('switch')
    })
    temporaryProjectState.delTemporaryProject.mockImplementation(async () => {
      order.push('delete')
      return true
    })
    let mounts = 0
    const Child = () => {
      mounts += 1
      return <div data-testid="workbench" />
    }
    await renderWorkspace(<Child />)
    const mounted = mounts

    await openAndSubmit('saveTemporaryAndEnter', { ProjectName: 'saved' })

    await waitFor(() => expect(success).toHaveBeenCalledWith('ProjectManage.saveTemporaryProjectAndSwitchSuccess'))
    expect(order).toEqual(['save', 'switch', 'delete'])
    expect(temporaryProjectState.delTemporaryProject).toHaveBeenCalledWith({ expectedId: '7', silent: true })
    expect(setCurrentProjectRpc).toHaveBeenCalledWith({ Id: 9, Type: 'project' })
    expect(NowProjectDescription).toMatchObject({
      Id: 9,
      CreatedAt: 1700000000,
      UpdateAt: 1700000001,
      FolderId: 3,
      ChildFolderId: 4,
    })
    expect(mounts).toBeGreaterThan(mounted)
    expect(projectModalProps.current?.visible).toBe(false)
  })

  it('删除临时项目失败时不提示保存并切换成功', async () => {
    saveTemporaryProjectAsProject.mockResolvedValue(savedProject)
    temporaryProjectState.delTemporaryProject.mockResolvedValue(false)
    await renderWorkspace()
    await openAndSubmit('saveTemporaryAndEnter', { ProjectName: 'saved' })

    await waitFor(() => expect(projectModalProps.current?.visible).toBe(false))
    expect(setCurrentProjectRpc).toHaveBeenCalledWith({ Id: 9, Type: 'project' })
    expect(temporaryProjectState.delTemporaryProject).toHaveBeenCalled()
    expect(failed).toHaveBeenCalledWith('ProjectManage.saveTemporaryProjectDeleteFailed')
    expect(success).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('home'))
    expect(await screen.findByText('UILayout.enterProjectManageConfirmTitle')).toBeInTheDocument()
  })

  it.each(['save', 'switch'])('%s 请求期间临时项目发生变化时不再删除', async (stage) => {
    saveTemporaryProjectAsProject.mockResolvedValue(savedProject)
    const pending = stage === 'save' ? saveTemporaryProjectAsProject : setCurrentProjectRpc
    pending.mockImplementationOnce(async () => {
      temporaryProjectState.temporaryProjectId = '8'
      return savedProject
    })
    await renderWorkspace()
    await openAndSubmit('saveTemporaryAndEnter', { ProjectName: 'saved' })

    expect(pending).toHaveBeenCalled()
    if (stage === 'save') expect(setCurrentProjectRpc).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith('ProjectManage.saveTemporaryProjectSourceChanged')
    expect(temporaryProjectState.delTemporaryProject).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
    expect(projectModalProps.current?.visible).toBe(false)
  })

  it('切换失败时不删除临时项目，并关闭弹窗', async () => {
    saveTemporaryProjectAsProject.mockResolvedValue(savedProject)
    setCurrentProjectRpc.mockRejectedValue('rpc down')
    await renderWorkspace()
    await openAndSubmit('saveTemporaryAndEnter', { ProjectName: 'saved' })

    await waitFor(() => expect(projectModalProps.current?.visible).toBe(false))
    expect(failed).toHaveBeenCalledWith('ProjectManage.saveTemporaryProjectSwitchFailed: rpc down')
    expect(temporaryProjectState.delTemporaryProject).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
  })

  it('仅保存请求失败时不切换项目、不删除临时项目，弹窗保持打开', async () => {
    saveTemporaryProjectAsProject.mockRejectedValue('dup')
    await renderWorkspace()
    await openAndSubmit('saveTemporaryOnly', { ProjectName: 'saved' })

    await waitFor(() => expect(failed).toHaveBeenCalledWith('ProjectManage.saveTemporaryProjectFailed: dup'))
    expect(setCurrentProjectRpc).not.toHaveBeenCalled()
    expect(temporaryProjectState.delTemporaryProject).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
    expect(projectModalProps.current?.visible).toBe(true)
  })

  it('保存并进入请求失败时不切换项目、不删除临时项目，弹窗保持打开', async () => {
    saveTemporaryProjectAsProject.mockRejectedValue('dup')
    await renderWorkspace()
    await openAndSubmit('saveTemporaryAndEnter', { ProjectName: 'saved' })

    await waitFor(() => expect(failed).toHaveBeenCalledWith('ProjectManage.saveTemporaryProjectFailed: dup'))
    expect(setCurrentProjectRpc).not.toHaveBeenCalled()
    expect(temporaryProjectState.delTemporaryProject).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
    expect(projectModalProps.current?.visible).toBe(true)
  })

  it.each([undefined, '0', '7'])('保存并进入拒绝无效或重复 Id %s，保留临时项目', async (Id) => {
    saveTemporaryProjectAsProject.mockResolvedValue({ Id, ProjectName: 'saved' })
    await renderWorkspace()
    await openAndSubmit('saveTemporaryAndEnter', { ProjectName: 'saved' })

    await waitFor(() => expect(failed).toHaveBeenCalledWith('ProjectManage.saveTemporaryProjectFailed'))
    expect(setCurrentProjectRpc).not.toHaveBeenCalled()
    expect(temporaryProjectState.delTemporaryProject).not.toHaveBeenCalled()
    expect(success).not.toHaveBeenCalled()
    expect(projectModalProps.current?.visible).toBe(true)
  })
})

describe('UILayout 保存为新项目入口', () => {
  const saveEntry = 'FuncDomain.saveTemporaryProject'

  beforeEach(() => {
    headerState.portable = false
    headerState.ready = true
    headerState.community = true
    headerState.memfit = false
    headerState.irify = false
    headerState.system = 'Darwin'
    headerState.projectManage = false
    temporaryProjectState.temporaryProjectId = ''
    vi.mocked(yakitProject.getDefaultProjectEx)
      .mockReset()
      .mockResolvedValue({ Id: 1, ProjectName: '[default]' } as Awaited<
        ReturnType<typeof yakitProject.getDefaultProjectEx>
      >)
    setCurrentProjectRpc.mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    headerState.portable = true
    headerState.memfit = false
    headerState.irify = false
    temporaryProjectState.temporaryProjectId = ''
  })

  it('临时项目与当前项目一致且非 irify、memfit 时展示入口', async () => {
    temporaryProjectState.temporaryProjectId = '1'
    render(<UILayout />)
    expect(await screen.findByText(saveEntry)).toBeInTheDocument()
  })

  it('临时项目与当前项目不一致时不展示入口', async () => {
    temporaryProjectState.temporaryProjectId = '7'
    render(<UILayout />)
    expect(await screen.findByText(/\[default\]/)).toBeInTheDocument()
    expect(screen.queryByText(saveEntry)).not.toBeInTheDocument()
  })

  it.each(['memfit', 'irify'] as const)('%s 不展示入口', async (edition) => {
    temporaryProjectState.temporaryProjectId = '1'
    headerState[edition] = true
    render(<UILayout />)
    expect(await screen.findByText(/临时项目/)).toBeInTheDocument()
    expect(screen.queryByText(saveEntry)).not.toBeInTheDocument()
  })

  it('进入临时项目后查询当前项目失败，稍后返回仍提示清除数据，取消后留在工作区', async () => {
    headerState.projectManage = true
    temporaryProjectState.temporaryProjectId = '7'
    temporaryProjectState.delTemporaryProject.mockClear()
    vi.mocked(yakitProject.getCurrentProjectEx).mockRejectedValueOnce(new Error('rpc down'))
    render(
      <UILayout>
        <div data-testid="workbench" />
      </UILayout>,
    )
    fireEvent.click(await screen.findByText('进入项目'))
    await screen.findByTestId('workbench')
    vi.useFakeTimers()
    try {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000)
      })
    } finally {
      vi.useRealTimers()
    }
    expect(screen.queryByText(saveEntry)).not.toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('home'))
    expect(screen.getByText('UIOp.exitTempProject')).toBeInTheDocument()
    expect(screen.queryByText('UILayout.enterProjectManageConfirmTitle')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('取消退出'))
    expect(screen.queryByText('UIOp.exitTempProject')).not.toBeInTheDocument()
    expect(screen.getByTestId('workbench')).toBeInTheDocument()
    expect(setCurrentProjectRpc).not.toHaveBeenCalled()
    expect(temporaryProjectState.delTemporaryProject).not.toHaveBeenCalled()
  })

  it('当前为临时项目时点击首页图标弹出关闭临时项目提示，不弹普通进入项目管理提示', async () => {
    temporaryProjectState.temporaryProjectId = '1'
    render(<UILayout />)
    expect(await screen.findByText(/临时项目/)).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('home'))
    expect(await screen.findByText('UIOp.exitTempProject')).toBeInTheDocument()
    expect(screen.queryByText('UILayout.enterProjectManageConfirmTitle')).not.toBeInTheDocument()
  })
})

describe('UILayout project switch flush', () => {
  const renderWorkbench = () => {
    const lifecycle = { mounts: 0, unmounts: 0 }
    const Workbench = () => {
      useEffect(() => {
        lifecycle.mounts += 1
        return () => {
          lifecycle.unmounts += 1
        }
      }, [])
      return <div data-testid="workbench">workbench</div>
    }
    render(
      <UILayout>
        <Workbench />
      </UILayout>,
    )
    return lifecycle
  }
  const waitForInitial = async (lifecycle: { mounts: number; unmounts: number }) => {
    await screen.findByTestId('workbench')
    await waitFor(() => expect(lifecycle.mounts).toBe(1))
    layoutMocks.setCurrentProject.mockClear()
  }

  beforeEach(() => {
    headerState.portable = false
    headerState.ready = true
    headerState.community = true
    headerState.projectManage = false
    headerState.engineMode = 'remote'
    eventBusMock.clear()
    layoutMocks.setCurrentProject.mockReset().mockResolvedValue(undefined)
    layoutMocks.flushWebFuzzerBeforeProjectSwitch.mockReset().mockResolvedValue(undefined)
    layoutMocks.saveAIAgentCache.flush.mockReset().mockResolvedValue(undefined)
    notificationMock.failed.mockClear()
    notificationMock.info.mockClear()
    hintMock.props = undefined
    vi.mocked(getRemoteValue)
      .mockReset()
      .mockImplementation(async (key) => (key === CodeGV.MenuVisible ? 'false' : ''))
    vi.mocked(setRemoteValue).mockReset().mockResolvedValue(undefined)
  })

  afterEach(() => {
    cleanup()
    eventBusMock.clear()
    headerState.portable = true
    headerState.ready = true
    headerState.community = true
    headerState.projectManage = false
    vi.clearAllMocks()
  })

  it('waits for the default project switch before mounting the workbench', async () => {
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    setCurrentProjectRpc.mockReturnValueOnce(pending)
    const lifecycle = renderWorkbench()
    await waitFor(() => expect(setCurrentProjectRpc).toHaveBeenCalledOnce())
    expect(lifecycle.mounts).toBe(0)
    release()
    await waitForInitial(lifecycle)
  })

  it('keeps the workbench unmounted if the default project switch fails', async () => {
    setCurrentProjectRpc.mockRejectedValueOnce(new Error('switch failed'))
    const lifecycle = renderWorkbench()
    await screen.findByText('进入项目')
    expect(lifecycle.mounts).toBe(0)
    expect(notificationMock.yakitFailed).toHaveBeenCalledWith('Error: switch failed')
  })

  it('flushes before setCurrentProject and remounts children after an auto_enter push', async () => {
    const lifecycle = renderWorkbench()
    await waitForInitial(lifecycle)
    const events: string[] = []
    layoutMocks.flushWebFuzzerBeforeProjectSwitch.mockImplementationOnce(async () => {
      events.push('flush')
    })
    layoutMocks.setCurrentProject.mockImplementationOnce(async () => {
      events.push('switch')
    })
    await act(async () => {
      eventBusMock.emit('onServerPushProjectChanged', JSON.stringify({ action: 'auto_enter', id: 9, type: 'project' }))
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    await waitFor(() => expect(events).toEqual(['flush', 'switch']))
    expect(layoutMocks.setCurrentProject).toHaveBeenLastCalledWith({ Id: 9, Type: 'project' })
    await waitFor(() => expect(lifecycle).toEqual({ mounts: 2, unmounts: 1 }))
    expect(notificationMock.info).toHaveBeenCalledWith('ProjectManage.switchDatabaseSuccess')
  })

  it('keeps the current project and editor mounted when the auto_enter flush fails', async () => {
    const lifecycle = renderWorkbench()
    await waitForInitial(lifecycle)
    layoutMocks.flushWebFuzzerBeforeProjectSwitch.mockRejectedValueOnce(new Error('busy'))
    await act(async () => {
      eventBusMock.emit('onServerPushProjectChanged', JSON.stringify({ action: 'auto_enter', id: 10, type: 'project' }))
      await Promise.resolve()
      await Promise.resolve()
    })
    await waitFor(() =>
      expect(notificationMock.failed).toHaveBeenCalledWith('ProjectManage.switchDatabaseFailed: Error: busy'),
    )
    expect(layoutMocks.setCurrentProject).not.toHaveBeenCalled()
    expect(lifecycle).toEqual({ mounts: 1, unmounts: 0 })
    expect(screen.getByTestId('workbench')).toBeInTheDocument()
  })

  it('aborts entering project management when the Web Fuzzer flush fails', async () => {
    const lifecycle = renderWorkbench()
    await waitForInitial(lifecycle)
    layoutMocks.flushWebFuzzerBeforeProjectSwitch.mockRejectedValueOnce(new Error('flush failed'))
    await act(async () => {
      eventBusMock.emit('onSwitchEngine')
      await Promise.resolve()
      await Promise.resolve()
    })
    await waitFor(() =>
      expect(notificationMock.failed).toHaveBeenCalledWith('ProjectManage.switchDatabaseFailed Error: flush failed'),
    )
    expect(layoutMocks.setCurrentProject).not.toHaveBeenCalled()
    expect(lifecycle).toEqual({ mounts: 1, unmounts: 0 })
    expect(screen.getByTestId('workbench')).toBeInTheDocument()
  })

  it('keeps the pushed project confirm open when its flush fails', async () => {
    const lifecycle = renderWorkbench()
    await waitForInitial(lifecycle)
    await act(async () => {
      eventBusMock.emit(
        'onServerPushProjectChanged',
        JSON.stringify({ action: 'prompt_enter', id: 12, project_name: 'p12', type: 'project' }),
      )
      await Promise.resolve()
    })
    await waitFor(() => expect(hintMock.props?.visible).toBe(true))
    layoutMocks.setCurrentProject.mockClear()
    layoutMocks.flushWebFuzzerBeforeProjectSwitch.mockRejectedValueOnce(new Error('busy'))
    await act(async () => {
      hintMock.props!.onOk()
      await Promise.resolve()
      await Promise.resolve()
    })
    await waitFor(() =>
      expect(notificationMock.failed).toHaveBeenCalledWith('ProjectManage.switchDatabaseFailed: Error: busy'),
    )
    expect(layoutMocks.setCurrentProject).not.toHaveBeenCalled()
    expect(hintMock.props?.visible).toBe(true)
    expect(lifecycle).toEqual({ mounts: 1, unmounts: 0 })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 550))
    })
  })
})
