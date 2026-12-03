import '../../ai-re-act/hooks/__test__/setupElectron'
import type { ReactNode } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { AIAgent } from '../AIAgent'
import MemfitWorkspace from '../../MemfitWorkspace/MemfitWorkspace'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { setSideHiddenMode } from '../store/sideHiddenModeStore'
import { yakitNotify } from '@/utils/notification'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))

vi.mock('@/utils/kv', () => ({
  getRemoteValue: vi.fn(),
  setRemoteValue: vi.fn(),
}))

vi.mock('@/routes/newRoute', () => ({ YakitRouteToPageInfo: { 'ai-agent': { label: 'AIAgent' } } }))

vi.mock('@/utils/notification', () => ({
  failed: vi.fn(),
  yakitNotify: vi.fn(),
}))

vi.mock('../browserInstances/browserInstanceStore', () => ({
  useBrowserInstances: () => ({
    instances: [],
    pending: [],
    selectedId: '',
    loading: false,
    error: '',
  }),
}))

vi.mock('../AIAgentSideList', () => ({
  AIAgentSideList: ({
    show,
    setShow,
    floating,
  }: {
    show: boolean
    setShow: (v: boolean) => void
    floating?: boolean
  }) => (
    <div>
      <output aria-label="side-show">{String(show)}</output>
      <output aria-label="side-floating">{String(!!floating)}</output>
      <button type="button" onClick={() => setShow(true)}>
        展开侧栏
      </button>
      <button type="button" onClick={() => setShow(false)}>
        收起侧栏
      </button>
    </div>
  ),
}))

vi.mock('@/components/yakitUI/YakitResizeBox/YakitResizeBox', () => ({
  YakitResizeBox: ({
    firstRatio,
    firstMinSize,
    secondMinSize,
    lineSize,
    freeze,
    firstNode,
    secondNode,
    onMouseUp,
  }: {
    firstRatio?: string
    firstMinSize?: string | number
    secondMinSize?: string | number
    lineSize?: number
    freeze?: boolean
    firstNode: ReactNode
    secondNode: ReactNode
    onMouseUp?: (e: {
      firstSizeNum: number
      secondSizeNum: number
      firstSizePercent: string
      secondSizePercent: string
    }) => void
  }) => (
    <div data-testid="workspace-resize-box">
      <output aria-label="first-ratio">{firstRatio}</output>
      <output aria-label="first-min-size">{firstMinSize}</output>
      <output aria-label="second-min-size">{secondMinSize}</output>
      <output aria-label="separator-size">{freeze ? lineSize : 0}</output>
      <button
        type="button"
        onClick={() =>
          onMouseUp?.({
            firstSizeNum: 480,
            secondSizeNum: 720,
            firstSizePercent: '40%',
            secondSizePercent: '60%',
          })
        }
      >
        模拟拖拽结束
      </button>
      {firstNode}
      <div data-testid="workspace-second-node">{secondNode}</div>
    </div>
  ),
}))

vi.mock('../aiBottomSideBar/AIBottomSideBar', () => ({
  AIBottomSideBar: () => null,
}))

vi.mock('../aiBottomDetails/AIBottomDetails', () => ({
  AIBottomDetails: () => null,
}))

vi.mock('../../yakRunner/SplitView/SplitView', () => ({
  SplitView: ({ elements }: { elements: { element: ReactNode }[] }) => (
    <>
      {elements.map((item, index) => (
        <div key={index}>{item.element}</div>
      ))}
    </>
  ),
}))

vi.mock('../aiAgentChat/AIAgentChat', () => ({
  AIAgentChat: () => <div>chat</div>,
}))

vi.mock('../../ai-re-act/hooks/useChatIPC', () => ({
  useChatIPC: () => ({
    onStart: vi.fn(),
    onSend: vi.fn(),
    onClose: vi.fn(),
    onUpdatePageId: vi.fn(),
  }),
}))

vi.mock('../../ai-re-act/hooks/ChatMultiSessionController', async () => {
  const { createStore } = await import('zustand/vanilla')
  return {
    globalSessionEngine: {
      registerDraftSession: vi.fn(),
      discardUnsentDraft: vi.fn(),
      updateSessionConfig: vi.fn(),
      sessionStores: createStore(() => new Map()),
    },
  }
})

vi.mock('../../KnowledgeBase/hooks/useKnowledgeBase', () => ({
  useKnowledgeBase: () => ({ initialize: vi.fn(), knowledgeBases: [] }),
}))

vi.mock('../components/aiFileSystemList/store/useHistoryFolder', () => ({
  loadRemoteHistory: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../components/aiFileSystemList/store/useCustomFolder', () => ({
  initCustomFolderStore: vi.fn().mockResolvedValue(undefined),
}))

const getRemoteValueMock = vi.mocked(getRemoteValue)
const setRemoteValueMock = vi.mocked(setRemoteValue)

/** 可注入宽度的 ResizeObserver mock：notifyWidth 模拟容器宽度变化回调 */
const roCallbacks = new Map<Element, (width: number) => void>()
const notifyTargetWidth = (target: Element, width: number) => {
  expect(roCallbacks.has(target)).toBe(true)
  act(() => {
    Object.defineProperty(target, 'clientWidth', { configurable: true, value: width })
    roCallbacks.get(target)?.(width)
    vi.advanceTimersByTime(100)
  })
}
const notifyWidth = (width: number) =>
  notifyTargetWidth(screen.getByTestId('workspace-resize-box').parentElement!, width)
const notifyContentWidth = (width: number) =>
  notifyTargetWidth(screen.getByTestId('workspace-second-node').firstElementChild!, width)

describe('MemfitWorkspace 侧栏拖拽宽度', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    getRemoteValueMock.mockReset()
    setRemoteValueMock.mockReset()
    vi.mocked(yakitNotify).mockClear()
    getRemoteValueMock.mockResolvedValue('')
    setRemoteValueMock.mockResolvedValue(undefined)
    act(() => setSideHiddenMode(false))
    setRemoteValueMock.mockClear()
    roCallbacks.clear()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private targets = new Set<Element>()
        constructor(private callback: ResizeObserverCallback) {}
        observe(target: Element) {
          this.targets.add(target)
          roCallbacks.set(target, (width) =>
            this.callback(
              [{ target, contentRect: { width } } as ResizeObserverEntry],
              this as unknown as ResizeObserver,
            ),
          )
        }
        unobserve(target: Element) {
          this.targets.delete(target)
          roCallbacks.delete(target)
        }
        disconnect() {
          this.targets.forEach((target) => roCallbacks.delete(target))
          this.targets.clear()
        }
      },
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('AIAgent 直接展示聊天内容，无独立侧栏分栏', async () => {
    await act(async () => {
      render(<AIAgent pageId="test" />)
    })
    expect(screen.getByText('chat')).toBeInTheDocument()
    expect(screen.queryByLabelText('first-ratio')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('side-show')).not.toBeInTheDocument()
  })
  it.each([
    ['', true],
    ['true', true],
    ['false', false],
  ])('展开状态缓存为 %s 时恢复为 %s', async (cached, expected) => {
    getRemoteValueMock.mockImplementation(async (key) =>
      key === RemoteAIAgentGV.AIAgentSideShowStatus ? cached : 'false',
    )
    await act(async () => {
      render(
        <MemfitWorkspace>
          <div>chat</div>
        </MemfitWorkspace>,
      )
    })
    expect(getRemoteValueMock).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentSideShowStatus)
    expect(screen.getByLabelText('side-show')).toHaveTextContent(String(expected))
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('读取状态期间保持默认展开，恢复缓存前不覆盖已有值', async () => {
    let resolveCache!: (value: string) => void
    getRemoteValueMock.mockReturnValue(
      new Promise((resolve) => {
        resolveCache = resolve
      }),
    )
    render(
      <MemfitWorkspace>
        <div>chat</div>
      </MemfitWorkspace>,
    )
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    expect(setRemoteValueMock).not.toHaveBeenCalled()
    await act(async () => resolveCache('false'))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('缓存读取期间手动收起后保留用户选择并保存', async () => {
    let resolveCache!: (value: string) => void
    getRemoteValueMock.mockReturnValue(
      new Promise((resolve) => {
        resolveCache = resolve
      }),
    )
    render(
      <MemfitWorkspace>
        <div>chat</div>
      </MemfitWorkspace>,
    )
    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    await act(async () => resolveCache('true'))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(setRemoteValueMock).toHaveBeenLastCalledWith(RemoteAIAgentGV.AIAgentSideShowStatus, 'false')
  })

  it('展开状态缓存读取失败时保持默认展开', async () => {
    getRemoteValueMock.mockRejectedValue(new Error('读取失败'))
    await act(async () => {
      render(
        <MemfitWorkspace>
          <div>chat</div>
        </MemfitWorkspace>,
      )
    })
    expect(getRemoteValueMock).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentSideShowStatus)
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
  })

  it.each([true, false])('展开偏好保存失败后恢复已保存的 %s，并允许重试相同操作', async (saved) => {
    getRemoteValueMock.mockResolvedValue(String(saved))
    await act(async () => {
      render(<MemfitWorkspace>工具页面</MemfitWorkspace>)
    })
    let rejectSave!: (error: Error) => void
    setRemoteValueMock.mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectSave = reject
      }),
    )
    const action = screen.getByRole('button', { name: saved ? '收起侧栏' : '展开侧栏' })
    fireEvent.click(action)
    expect(screen.getByLabelText('side-show')).toHaveTextContent(String(!saved))

    await act(async () => rejectSave(new Error('保存失败')))

    expect(screen.getByLabelText('side-show')).toHaveTextContent(String(saved))
    expect(yakitNotify).toHaveBeenCalledWith('error', expect.any(String))
    await act(async () => {
      vi.advanceTimersByTime(200)
      fireEvent.click(action)
    })
    expect(screen.getByLabelText('side-show')).toHaveTextContent(String(!saved))
    expect(setRemoteValueMock).toHaveBeenCalledTimes(2)
    expect(setRemoteValueMock).toHaveBeenLastCalledWith(RemoteAIAgentGV.AIAgentSideShowStatus, String(!saved))
  })

  it('初始缓存尚未返回时保存失败，后续按缓存恢复展开状态', async () => {
    let resolveCache!: (value: string) => void
    let rejectSave!: (error: Error) => void
    getRemoteValueMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCache = resolve
      }),
    )
    setRemoteValueMock.mockReturnValueOnce(
      new Promise((_, reject) => {
        rejectSave = reject
      }),
    )
    render(<MemfitWorkspace>工具页面</MemfitWorkspace>)
    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')

    await act(async () => rejectSave(new Error('保存失败')))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')

    await act(async () => resolveCache('false'))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(setRemoteValueMock).toHaveBeenCalledTimes(1)
  })

  it('防抖到期后独立保存最新选择，旧请求失败后保持新选择', async () => {
    let rejectFirstSave!: (error: Error) => void
    await act(async () => {
      render(<MemfitWorkspace>工具页面</MemfitWorkspace>)
    })
    setRemoteValueMock.mockReturnValueOnce(
      new Promise<void>((_, reject) => {
        rejectFirstSave = reject
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    await act(async () => vi.advanceTimersByTime(200))
    expect(setRemoteValueMock).toHaveBeenCalledTimes(2)
    expect(setRemoteValueMock).toHaveBeenLastCalledWith(RemoteAIAgentGV.AIAgentSideShowStatus, 'true')
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')

    await act(async () => rejectFirstSave(new Error('较早的保存失败')))

    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
  })

  it('连续切换的最后一次保存失败时恢复前一次已保存状态', async () => {
    await act(async () => {
      render(<MemfitWorkspace>工具页面</MemfitWorkspace>)
    })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: '收起侧栏' })))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    setRemoteValueMock.mockRejectedValueOnce(new Error('第二次保存失败'))
    await act(async () => {
      vi.advanceTimersByTime(200)
      fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    })

    expect(setRemoteValueMock).toHaveBeenCalledTimes(2)
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(yakitNotify).toHaveBeenCalledWith('error', expect.any(String))
  })

  it('内容初始宽度为 800px 时保留普通侧栏', async () => {
    await act(async () => {
      render(
        <MemfitWorkspace>
          <div>chat</div>
        </MemfitWorkspace>,
      )
    })
    notifyContentWidth(800)
    expect(screen.getByLabelText('side-floating')).toHaveTextContent('false')
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('360px')
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('内容小于 800px 时浮层默认关闭，打开后保持 24px 栏宽且保留展开偏好', async () => {
    getRemoteValueMock.mockResolvedValue('true')
    await act(async () => {
      render(
        <MemfitWorkspace>
          <div>chat</div>
        </MemfitWorkspace>,
      )
    })
    const content = screen.getByText('chat')
    notifyWidth(1400)
    notifyContentWidth(799)
    expect(screen.getByLabelText('side-floating')).toHaveTextContent('true')
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('24px')
    expect(screen.getByLabelText('first-min-size')).toHaveTextContent('24')
    expect(screen.getByLabelText('separator-size')).toHaveTextContent('0')

    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('24px')
    expect(screen.getByLabelText('first-min-size')).toHaveTextContent('24')
    expect(screen.getByLabelText('separator-size')).toHaveTextContent('0')
    expect(screen.getByText('chat')).toBe(content)
    expect(setRemoteValueMock).not.toHaveBeenCalled()

    // 收回侧栏后的空间回升不足以恢复展开布局时，继续使用浮层。
    notifyContentWidth(900)
    expect(screen.getByLabelText('side-floating')).toHaveTextContent('true')
    notifyContentWidth(1200)
    expect(screen.getByLabelText('side-floating')).toHaveTextContent('false')
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('360px')
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('浮层切换后恢复缓存中的收起状态', async () => {
    getRemoteValueMock.mockResolvedValue('false')
    await act(async () => {
      render(
        <MemfitWorkspace>
          <div>chat</div>
        </MemfitWorkspace>,
      )
    })
    notifyContentWidth(799)
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    notifyContentWidth(1200)
    expect(screen.getByLabelText('side-floating')).toHaveTextContent('false')
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('24px')
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it.each([
    { width: 1256, floating: true, ratio: '24px' },
    { width: 1257, floating: false, ratio: '480px' },
  ])('侧栏拖到 480px 后再次展开，按右侧可用宽度 $width 决定是否悬浮', async ({ width, floating, ratio }) => {
    await act(async () => {
      render(<MemfitWorkspace>工具页面</MemfitWorkspace>)
    })
    fireEvent.click(screen.getByRole('button', { name: '模拟拖拽结束' }))
    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    await act(async () => vi.advanceTimersByTime(200))
    notifyContentWidth(width)
    setRemoteValueMock.mockClear()

    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))

    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    expect(screen.getByLabelText('side-floating')).toHaveTextContent(String(floating))
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent(ratio)
    if (floating) {
      expect(setRemoteValueMock).not.toHaveBeenCalled()
    } else {
      expect(setRemoteValueMock).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentSideShowStatus, 'true')
    }
  })

  it('切到浮层时取消尚未执行的分栏展开，恢复宽屏后仍保留收起偏好', async () => {
    await act(async () => {
      render(<MemfitWorkspace>工具页面</MemfitWorkspace>)
    })
    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')

    notifyContentWidth(799)
    expect(screen.getByLabelText('side-floating')).toHaveTextContent('true')
    act(() => vi.advanceTimersByTime(200))
    notifyContentWidth(1200)

    expect(screen.getByLabelText('side-floating')).toHaveTextContent('false')
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(setRemoteValueMock).toHaveBeenCalledTimes(1)
    expect(setRemoteValueMock).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentSideShowStatus, 'false')
  })

  it('浮层按共享图钉状态处理右侧内容点击，工作区外点击保持展开', async () => {
    await act(async () => {
      render(
        <>
          <button>工作区外</button>
          <MemfitWorkspace>
            <button>右侧内容</button>
          </MemfitWorkspace>
        </>,
      )
    })
    notifyContentWidth(799)
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')

    fireEvent.click(screen.getByRole('button', { name: '右侧内容' }))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    act(() => setSideHiddenMode(true))
    setRemoteValueMock.mockClear()
    fireEvent.click(screen.getByRole('button', { name: '工作区外' }))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    fireEvent.contextMenu(screen.getByRole('button', { name: '右侧内容' }))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    fireEvent.click(screen.getByRole('button', { name: '右侧内容' }))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('24px')
    expect(setRemoteValueMock).not.toHaveBeenCalled()
  })

  it('拖拽结束回写 sideRatio，收起再展开仍保持宽度', () => {
    render(
      <MemfitWorkspace>
        <div>chat</div>
      </MemfitWorkspace>,
    )

    // 默认展开，拖拽宽度在后续收起、展开时保留。
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('360px')

    // 模拟 dragResize 松手上报（P0 修复后才会真正到达这里）
    fireEvent.click(screen.getByRole('button', { name: '模拟拖拽结束' }))
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('480px')

    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('24px')

    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('480px')
  })

  it('首次切换立即生效，连续切换仅在最后一次调用 200ms 后应用最终状态', async () => {
    render(
      <MemfitWorkspace>
        <div>chat</div>
      </MemfitWorkspace>,
    )
    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(setRemoteValueMock).toHaveBeenCalledTimes(1)
    expect(setRemoteValueMock).toHaveBeenLastCalledWith(RemoteAIAgentGV.AIAgentSideShowStatus, 'false')
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(100))
    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(199))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(setRemoteValueMock).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTime(1))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    expect(setRemoteValueMock).toHaveBeenCalledTimes(2)
    expect(setRemoteValueMock).toHaveBeenLastCalledWith(RemoteAIAgentGV.AIAgentSideShowStatus, 'true')
  })

  it('窄屏仍走 ResizeBox，拖拽宽度可跨宽度变化保留', () => {
    render(
      <MemfitWorkspace>
        <div>chat</div>
      </MemfitWorkspace>,
    )

    expect(screen.getByLabelText('first-ratio')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    fireEvent.click(screen.getByRole('button', { name: '模拟拖拽结束' }))
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('480px')

    // 跌破原小屏阈值后仍保持 ResizeBox，宽度沿用 sideRatio
    notifyWidth(1200)
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('480px')

    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('24px')
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('480px')

    notifyWidth(1400)
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('480px')
  })

  it('宽度跌破 1230 时自动收起已展开的侧栏', () => {
    render(
      <MemfitWorkspace>
        <div>chat</div>
      </MemfitWorkspace>,
    )

    // 首次回调只跳过收起（skipFirstClose）
    notifyWidth(1200)
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('360px')

    // 跌破 1230：强制收起，仍为 ResizeBox 布局
    notifyWidth(1100)
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('24px')

    // 回升后保持收起态
    notifyWidth(1400)
    expect(screen.getByLabelText('side-show')).toHaveTextContent('false')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('24px')
  })

  it.each([900, 940, 941, 1200])('固定 %spx 宽度下展开侧栏，传入的两侧最小宽度不会撑出容器', (width) => {
    render(
      <MemfitWorkspace>
        <div>chat</div>
      </MemfitWorkspace>,
    )
    notifyWidth(width)

    // 展开后不再发送尺寸通知，确保 show 变化本身就能更新布局约束。
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    const firstMin = Number(screen.getByLabelText('first-min-size').textContent)
    const secondMin = Number(screen.getByLabelText('second-min-size').textContent)
    const separator = Number(screen.getByLabelText('separator-size').textContent)
    expect(firstMin).toBe(260)
    expect(secondMin).toBe(Math.min(680, width - firstMin - separator))
    expect(firstMin + secondMin + separator).toBeLessThanOrEqual(width)
  })

  it('收起侧栏或窗口变宽时恢复聊天区最小宽度，保留拖拽宽度偏好', () => {
    render(
      <MemfitWorkspace>
        <div>chat</div>
      </MemfitWorkspace>,
    )
    notifyWidth(900)
    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    fireEvent.click(screen.getByRole('button', { name: '模拟拖拽结束' }))
    expect(screen.getByLabelText('second-min-size')).toHaveTextContent('639')

    fireEvent.click(screen.getByRole('button', { name: '收起侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByLabelText('first-min-size')).toHaveTextContent('24')
    expect(screen.getByLabelText('second-min-size')).toHaveTextContent('680')
    expect(screen.getByLabelText('separator-size')).toHaveTextContent('0')

    fireEvent.click(screen.getByRole('button', { name: '展开侧栏' }))
    act(() => vi.advanceTimersByTime(200))
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('480px')
    expect(screen.getByLabelText('second-min-size')).toHaveTextContent('639')

    notifyWidth(1400)
    expect(screen.getByLabelText('side-show')).toHaveTextContent('true')
    expect(screen.getByLabelText('second-min-size')).toHaveTextContent('680')
    expect(screen.getByLabelText('first-ratio')).toHaveTextContent('480px')
  })
})
