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
import HeardMenu from '../layout/HeardMenu/HeardMenu'
import PublicMenu from '../layout/publicMenu/PublicMenu'
import { MainOperatorContent } from '../layout/mainOperatorContent/MainOperatorContent'
import type { WorkspaceProps } from '@/editions/base'
import { PublicWorkspace } from '@/editions/PublicWorkspace'
import { EnterpriseWorkspace } from '@/editions/EnterpriseWorkspace'
import { MemfitEditionWorkspace } from '@/editions/memfit/MemfitEditionWorkspace'
import { YakitRoute } from '@/enums/yakitRoute'
import emiter from '@/utils/eventBus/eventBus'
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

const edition = vi.hoisted(() => ({
  current: 'yakit',
  Workspace: vi.fn<(props: WorkspaceProps) => React.ReactNode>(),
  WhatsNewModal: null as React.FC | null,
}))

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

vi.mock('@/pages/layout/publicMenu/PublicMenu', () => ({
  default: vi.fn(() => <div data-testid="public-menu" />),
}))
vi.mock('@/pages/layout/HeardMenu/HeardMenu', () => ({
  default: vi.fn(() => <div data-testid="heard-menu" />),
}))
vi.mock('@/pages/layout/mainOperatorContent/MainOperatorContent', () => ({
  MainOperatorContent: vi.fn(() => <main data-testid="main-content">page content</main>),
}))
vi.mock('../ai-agent/AIAgentSideList', () => ({
  AIAgentSideList: ({ show, setShow }: AIAgentSideListProps) => (
    <button onClick={() => setShow(!show)}>{show ? '收起侧栏' : '展开侧栏'}</button>
  ),
}))
vi.mock('@/pages/Login', () => ({ default: () => null }))
vi.mock('@/pages/SetPassword', () => ({ default: () => null }))
vi.mock('@/pages/customizeMenu/CustomizeMenu', () => ({
  default: ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>关闭菜单编辑器</button>,
}))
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

const workspaces = { yakit: PublicWorkspace, enterprise: EnterpriseWorkspace, memfit: MemfitEditionWorkspace }

const selectEdition = (current: keyof typeof workspaces) => {
  edition.current = current
  edition.Workspace.mockImplementation(workspaces[current])
}

describe('MainOperator', () => {
  let mockHidden = false

  beforeEach(() => {
    useMenuHeight.getState().toggleMenuVisibility.cancel()
    useMenuHeight.setState({ isMenuVisible: true, isMenuVisibilityLoading: false })
    selectEdition('yakit')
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

  it.each(['yakit', 'memfit'] as const)('%s 公共菜单不接收或读取折叠设置', async (current) => {
    selectEdition(current)
    await act(async () => {
      render(<Main />)
    })
    expect(vi.mocked(PublicMenu).mock.calls[0][0]).not.toHaveProperty('defaultExpand')
    expect(getRemoteValue).not.toHaveBeenCalledWith('menu-expand')
  })

  it.each(['yakit', 'memfit', 'enterprise'] as const)('%s 工作区转发菜单点击和标签名', async (current) => {
    selectEdition(current)
    const info = { route: YakitRoute.Plugin_OP, pluginId: 7, pluginName: '示例插件' }
    await act(async () => {
      render(<Main />)
    })
    const { routeKeyToLabel } = vi.mocked(MainOperatorContent).mock.calls[0][0]
    const publicMenu = vi.mocked(PublicMenu).mock.calls[0]?.[0]
    const enterpriseMenu = vi.mocked(HeardMenu).mock.calls[0]?.[0]
    const { setRouteToLabel } = current === 'enterprise' ? enterpriseMenu : publicMenu
    const select = current === 'enterprise' ? enterpriseMenu.onRouteMenuSelect : publicMenu.onMenuSelect
    setRouteToLabel(new Map([['home', '首页']]))
    setRouteToLabel(new Map([['plugin', '示例插件']]))
    select(info)
    expect(emiter.emit).toHaveBeenCalledWith('menuOpenPage', JSON.stringify(info))
    expect(routeKeyToLabel.get('home')).toBe('首页')
    expect(routeKeyToLabel.get('plugin')).toBe('示例插件')
  })

  it('默认布局按菜单、内容的顺序显示，编辑菜单时只隐藏工作区，关闭后保留原实例', async () => {
    await act(async () => {
      render(<Main />)
    })
    const menu = screen.getByTestId('public-menu')
    const content = screen.getByTestId('main-content')
    expect(menu).toAppearBefore(content)
    expect(screen.queryByRole('button', { name: '收起侧栏' })).not.toBeInTheDocument()
    const [, openEditor] = ipcRendererMock.on.mock.calls.find(([channel]) => channel === 'fetch-open-customize-menu')!
    act(() => openEditor())
    expect(menu).not.toBeVisible()
    expect(content).not.toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '关闭菜单编辑器' }))
    expect(screen.getByTestId('public-menu')).toBe(menu)
    expect(screen.getByTestId('main-content')).toBe(content)
    expect(content).toBeVisible()
  })

  it('工作区可自定菜单参数和位置，整栏显隐仍然有效', async () => {
    const CustomMenu = ({ onOpenAI }: { onOpenAI: () => void }) => <button onClick={onOpenAI}>打开 AI</button>
    edition.Workspace.mockImplementation(({ openPage, menuVisible, content }) => (
      <section>
        {content}
        <aside hidden={!menuVisible}>
          <CustomMenu onOpenAI={() => openPage({ route: YakitRoute.AI_Agent })} />
        </aside>
      </section>
    ))
    await act(async () => {
      render(<Main />)
    })
    const content = screen.getByTestId('main-content')
    const menu = screen.getByRole('button', { name: '打开 AI' })
    expect(screen.getByRole('complementary')).toContainElement(menu)
    expect(content).toAppearBefore(menu)
    fireEvent.click(menu)
    expect(emiter.emit).toHaveBeenCalledWith('menuOpenPage', JSON.stringify({ route: YakitRoute.AI_Agent }))
    act(() => useMenuHeight.setState({ isMenuVisible: false }))
    expect(menu).not.toBeVisible()
    expect(screen.getByTestId('main-content')).toBe(content)
    expect(content).toBeVisible()
  })

  it('Memfit 普通分栏点击右侧内容按图钉设置收起会话侧栏', async () => {
    selectEdition('memfit')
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
    selectEdition('memfit')
    await act(async () => {
      render(<Main />)
    })
    const content = screen.getByTestId('main-content')
    expect(screen.queryByText('工作空间')).not.toBeInTheDocument()
    const collapse = screen.getByRole('button', { name: '收起侧栏' })
    expect(screen.getByTestId('public-menu')).toAppearBefore(collapse)
    expect(collapse).toAppearBefore(content)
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

  it.each(['yakit', 'memfit', 'enterprise'] as const)('%s 切换显隐保留菜单和内容实例', async (current) => {
    selectEdition(current)
    await act(async () => {
      render(<Main />)
    })
    const menu = screen.getByTestId(current === 'enterprise' ? 'heard-menu' : 'public-menu')
    expect(screen.queryByTestId(current === 'enterprise' ? 'public-menu' : 'heard-menu')).not.toBeInTheDocument()
    const content = screen.getByTestId('main-content')
    const sidebar = screen.queryByRole('button', { name: '收起侧栏' })
    if (current === 'memfit') expect(sidebar).toBeVisible()
    else expect(sidebar).not.toBeInTheDocument()
    expect(menu).toBeVisible()
    expect(content).toBeVisible()
    act(() => useMenuHeight.setState({ isMenuVisible: false }))
    expect(menu).not.toBeVisible()
    expect(menu.isConnected).toBe(true)
    expect(content).toBeVisible()
    act(() => useMenuHeight.getState().toggleMenuVisibility())
    expect(menu).toBeVisible()
    expect(screen.getByTestId(current === 'enterprise' ? 'heard-menu' : 'public-menu')).toBe(menu)
    expect(screen.queryByRole('button', { name: '收起侧栏' })).toBe(sidebar)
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
