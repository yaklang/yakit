const { ipcRendererMock } = vi.hoisted(() => {
  const ipcRendererMock = {
    invoke: vi.fn().mockResolvedValue(false),
    on: vi.fn(),
    off: vi.fn(),
    send: vi.fn(),
    removeAllListeners: vi.fn(),
  }
  ;(window as any).require = (id: string) => {
    if (id === 'electron') return { ipcRenderer: ipcRendererMock }
    return {}
  }
  return { ipcRendererMock }
})

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { AIAgentSideListProps } from '../ai-agent/aiAgentType'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRemoteValue } from '@/utils/kv'
import { useMenuHeight } from '@/store/menuHeight'
import { setSideHiddenMode } from '../ai-agent/store/sideHiddenModeStore'

const { startIdleVisibleInterval } = vi.hoisted(() => ({
  startIdleVisibleInterval: vi.fn((cb: () => void) => {
    const id = setInterval(cb, 15000)
    return () => clearInterval(id)
  }),
}))

vi.mock('@/utils/scheduleIdleTask', () => ({ startIdleVisibleInterval }))

const { autoEnableMock } = vi.hoisted(() => ({ autoEnableMock: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/store/globalHotPatch', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return { ...actual, autoEnableGlobalHotPatch: autoEnableMock }
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: 'zh' } }),
}))

vi.mock('@/store', () => ({
  useStore: () => ({ userInfo: { isLogin: false }, setStoreUserInfo: vi.fn() }),
  useYakitDynamicStatus: () => ({
    dynamicStatus: { isDynamicStatus: false, isDynamicSelfStatus: false },
    setDynamicStatus: vi.fn(),
  }),
  useEeSystemConfig: () => ({ eeSystemConfig: [] }),
}))

vi.mock('@/store/screenRecorder', () => ({
  useScreenRecorder: () => ({ screenRecorderInfo: { isRecording: false } }),
}))

vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn().mockResolvedValue(''),
  setRemoteValue: vi.fn().mockResolvedValue(undefined),
  getLocalValue: vi.fn().mockResolvedValue(''),
  setLocalValue: vi.fn(),
}))

const edition = vi.hoisted(() => ({ current: 'yakit', WhatsNewModal: null as React.FC | null }))

vi.mock('@/edition', () => ({ edition }))

vi.mock('@/utils/envfile', () => ({
  isCommunityEdition: () => edition.current !== 'enterprise',
  isCommunityIRify: () => false,
  isEnpriTrace: () => false,
  isEnpriTraceAgent: () => false,
  isEnterpriseOrSimpleEdition: () => false,
  isIRify: () => false,
  isMemfit: () => edition.current === 'memfit',
  globalUserLogin: vi.fn(),
}))

vi.mock('@/utils/eventBus/eventBus', () => ({
  default: { on: vi.fn(), off: vi.fn(), emit: vi.fn() },
}))

vi.mock('@/utils/notification', () => ({
  failed: vi.fn(),
  success: vi.fn(),
  yakitFailed: vi.fn(),
}))

vi.mock('@/hook/useGetColorsByTheme', () => ({
  default: () => ({ colorPrimary: '#000' }),
}))

vi.mock('@/pages/layout/HeardMenu/HeardMenu', () => ({
  default: ({ defaultExpand }: { defaultExpand: boolean }) => (
    <div data-testid="heard-menu" data-expanded={defaultExpand} />
  ),
}))
vi.mock('@/pages/layout/publicMenu/PublicMenu', () => ({
  default: (props: { defaultExpand?: boolean }) => (
    <div data-testid="public-menu" data-has-expand={'defaultExpand' in props} />
  ),
}))
vi.mock('@/pages/layout/mainOperatorContent/MainOperatorContent', () => ({
  MainOperatorContent: () => <main data-testid="main-content">page content</main>,
}))
vi.mock('../ai-agent/AIAgentSideList', () => ({
  AIAgentSideList: ({ show, setShow }: AIAgentSideListProps) => (
    <button onClick={() => setShow(!show)}>{show ? '收起侧栏' : '展开侧栏'}</button>
  ),
}))
vi.mock('@/pages/Login', () => ({ default: () => null }))
vi.mock('@/pages/SetPassword', () => ({ default: () => null }))
vi.mock('@/pages/customizeMenu/CustomizeMenu', () => ({ default: () => null }))
vi.mock('@/pages/dynamicControl/DynamicControl', () => ({ ControlOperation: () => null }))
vi.mock('@/components/yakChat/chatCS', () => ({ YakChatCS: () => null }))
vi.mock('@/components/MessageCenter/MessageCenter', () => ({ MessageCenterModal: () => null }))
vi.mock('@/components/yakitUI/YakitHint/YakitHint', () => ({ YakitHint: () => null }))
vi.mock('@/components/yakitUI/YakitHint/YakitHintModal', () => ({ YakitHintModal: () => null }))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({ YakitModal: () => null }))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({ children }: { children?: React.ReactNode }) => <button>{children}</button>,
}))
vi.mock('@/pages/YakRunnerProjectManager/YakRunnerProjectManager', () => ({
  IRifyUpdateProjectManagerModal: () => null,
}))
vi.mock('@/pages/ai-re-act/hooks/persist/aiChatPersistStore', () => ({
  default: {
    open: () => Promise.resolve(),
    close: () => Promise.resolve(),
    getState: () => ({}),
  },
}))

vi.mock('antd', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    Watermark: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  }
})

import Main from '../MainOperator'

describe('MainOperator 远程控制轮询', () => {
  let mockHidden = false

  beforeEach(() => {
    useMenuHeight.getState().toggleMenuVisibility.cancel()
    useMenuHeight.setState({ isMenuVisible: true, isMenuVisibilityLoading: false })
    edition.current = 'yakit'
    edition.WhatsNewModal = null
    vi.mocked(getRemoteValue).mockResolvedValue('')
    vi.useFakeTimers()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        disconnect = vi.fn()
        unobserve = vi.fn()
      },
    )
    vi.stubGlobal('requestIdleCallback', undefined)
    vi.stubGlobal('cancelIdleCallback', undefined)
    mockHidden = false
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => mockHidden })
    startIdleVisibleInterval.mockClear()
    autoEnableMock.mockClear()
    ipcRendererMock.invoke.mockImplementation(async (channel: string) => {
      if (channel === 'GetYakitCompletionRaw') return { RawJson: new Uint8Array([123, 125]) }
      if (channel === 'GetYakVMBuildInMethodCompletion') return { Suggestions: [] }
      if (channel === 'alive-dynamic-control-status') return false
      return undefined
    })
  })

  afterEach(() => {
    cleanup()
    useMenuHeight.getState().toggleMenuVisibility.cancel()
    useMenuHeight.setState({ isMenuVisible: true })
    delete (document as any).hidden
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it.each([true, false])('根据版本入口挂载更新弹窗（提供组件 %s）', async (provided) => {
    edition.WhatsNewModal = provided ? () => <div data-testid="whats-new-modal" /> : null
    await act(async () => {
      render(<Main />)
    })
    expect(screen.queryAllByTestId('whats-new-modal')).toHaveLength(provided ? 1 : 0)
  })

  it.each(['yakit', 'memfit'])('%s 公共菜单不接收展开配置，也不读取历史折叠设置', async (current) => {
    edition.current = current
    await act(async () => {
      render(<Main />)
    })
    expect(screen.getByTestId('public-menu')).toHaveAttribute('data-has-expand', 'false')
    expect(screen.queryByTestId('heard-menu')).not.toBeInTheDocument()
    expect(getRemoteValue).not.toHaveBeenCalledWith('menu-expand')
  })

  it.each([true, false])('非社区菜单读取并应用历史展开状态 %s', async (expanded) => {
    edition.current = 'enterprise'
    vi.mocked(getRemoteValue).mockImplementation(async (key) => (key === 'menu-expand' ? JSON.stringify(expanded) : ''))
    await act(async () => {
      render(<Main />)
    })
    expect(getRemoteValue).toHaveBeenCalledWith('menu-expand')
    expect(screen.getByTestId('heard-menu')).toHaveAttribute('data-expanded', String(expanded))
    expect(screen.queryByTestId('public-menu')).not.toBeInTheDocument()
  })

  it('Memfit 普通分栏点击右侧内容按图钉设置收起会话侧栏', async () => {
    edition.current = 'memfit'
    setSideHiddenMode(false)
    await act(async () => {
      render(<Main />)
    })
    const content = screen.getByTestId('main-content')
    const onContentClick = vi.fn((event: Event) => event.stopPropagation())
    content.addEventListener('click', onContentClick)
    fireEvent.click(content)
    expect(screen.getByRole('button', { name: '收起侧栏' })).toBeVisible()
    try {
      act(() => setSideHiddenMode(true))
      fireEvent.click(content)
      expect(screen.getByRole('button', { name: '展开侧栏' })).toBeVisible()
      expect(onContentClick).toHaveBeenCalledTimes(2)
    } finally {
      act(() => setSideHiddenMode(false))
    }
  })

  it('Memfit 展开和收起侧栏时由标签栏绘制边框，并保留主内容实例', async () => {
    edition.current = 'memfit'
    await act(async () => {
      render(<Main />)
    })
    const content = screen.getByTestId('main-content')
    expect(screen.queryByText('工作空间')).not.toBeInTheDocument()
    const collapse = screen.getByRole('button', { name: '收起侧栏' })
    const sidePanel = collapse.parentElement!
    expect(sidePanel.style.borderRight).toBe('')
    fireEvent.click(collapse)
    act(() => vi.advanceTimersByTime(200))
    expect(sidePanel.style.borderRight).toBe('')
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(sidePanel.style.borderRight).toBe('')
    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByRole('button', { name: '展开侧栏' })).toBeVisible()
    expect(sidePanel.style.borderRight).toBe('')
    expect(screen.getByTestId('main-content')).toBe(content)
  })

  it.each(['yakit', 'memfit', 'enterprise'])('%s 切换菜单可见性时保留菜单实例和页面内容', async (current) => {
    edition.current = current
    await act(async () => {
      render(<Main />)
    })
    const menu = screen.getByTestId(current === 'enterprise' ? 'heard-menu' : 'public-menu')
    const content = screen.getByTestId('main-content')
    expect(menu).toBeVisible()
    expect(content).toBeVisible()
    act(() => useMenuHeight.setState({ isMenuVisible: false }))
    expect(menu).not.toBeVisible()
    expect(menu.isConnected).toBe(true)
    expect(content).toBeVisible()
    act(() => useMenuHeight.getState().toggleMenuVisibility())
    expect(menu).toBeVisible()
    expect(screen.getByTestId(current === 'enterprise' ? 'heard-menu' : 'public-menu')).toBe(menu)
    expect(screen.getByTestId('main-content')).toBe(content)
    expect(content).toBeVisible()
  })

  it('挂载后启动远程控制状态轮询', () => {
    render(<Main />)
    expect(startIdleVisibleInterval).toHaveBeenCalled()
  })

  it('首页挂载时触发全局热加载自启动', () => {
    render(<Main />)
    expect(autoEnableMock).toHaveBeenCalledTimes(1)
  })

  it('卸载后停止轮询，不再请求 alive-dynamic-control-status', async () => {
    const { unmount } = render(<Main />)
    const cancel = startIdleVisibleInterval.mock.results[0]?.value as () => void
    unmount()
    expect(cancel).toEqual(expect.any(Function))

    ipcRendererMock.invoke.mockClear()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000)
    })
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('alive-dynamic-control-status')
  })

  it('首屏挂载不请求 GetYakitCompletionRaw（Monaco 延后到编辑器首次导入）', async () => {
    render(<Main />)
    await act(async () => {
      await Promise.resolve()
    })
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('GetYakitCompletionRaw')
    expect(ipcRendererMock.invoke).not.toHaveBeenCalledWith('GetYakVMBuildInMethodCompletion', expect.anything())
  })
})
