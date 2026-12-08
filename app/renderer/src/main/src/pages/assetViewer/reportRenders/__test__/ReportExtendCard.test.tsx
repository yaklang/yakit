import type React from 'react'
import { useState } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FoldHoleCard, FoldRuleCard } from '../ReportExtendCard'
import { ReportPreviewScope, ReportPreviewStateProvider } from '../previewState'

const editorMock = vi.hoisted(() => ({
  props: [] as any[],
  contentHeight: 180,
  updateOptions: vi.fn(),
  disposeContentSizeListener: vi.fn(),
  modelDisposed: false,
  disposeModel: vi.fn(),
  contentSizeListener: undefined as undefined | (() => void),
}))

const virtuosoMock = vi.hoisted(() => ({ props: undefined as any }))

vi.mock('react-virtuoso', async () => {
  const ReactModule = (await vi.importActual('react')) as typeof React
  return {
    Virtuoso: (props: any) => {
      virtuosoMock.props = props
      ReactModule.useEffect(() => () => props.scrollerRef?.(null), [props.scrollerRef])
      return ReactModule.createElement(
        'div',
        { 'data-testid': 'detail-virtuoso', className: props.className },
        props.data
          .slice(0, 2)
          .map((item: any, index: number) =>
            ReactModule.createElement(
              ReactModule.Fragment,
              { key: props.computeItemKey(index, item) },
              props.itemContent(index, item),
            ),
          ),
      )
    },
  }
})

vi.mock('@/utils/editors', async () => {
  const ReactModule = (await vi.importActual('react')) as typeof React
  return {
    YakEditor: (props: any) => {
      editorMock.props.push(props)
      ReactModule.useEffect(() => {
        props.editorDidMount?.({
          getContentHeight: () => editorMock.contentHeight,
          getModel: () => ({
            isDisposed: () => editorMock.modelDisposed,
            dispose: () => {
              editorMock.modelDisposed = true
              editorMock.disposeModel()
            },
          }),
          updateOptions: editorMock.updateOptions,
          onDidContentSizeChange: (listener: () => void) => {
            editorMock.contentSizeListener = listener
            return { dispose: editorMock.disposeContentSizeListener }
          },
        })
      }, [props.editorDidMount])
      return ReactModule.createElement('div', { 'data-testid': 'report-code-editor' })
    },
  }
})

vi.mock('../markdownRender', async () => {
  const ReactModule = (await vi.importActual('react')) as typeof React
  return {
    SafeMarkdown: ({ source }: { source: string }) => ReactModule.createElement('span', null, source),
  }
})

describe('FoldHoleCard report code', () => {
  // 用 Monaco 边界替身验证只读配置、高度上下限和监听释放。
  beforeEach(() => {
    editorMock.props.length = 0
    editorMock.contentHeight = 180
    editorMock.updateOptions.mockClear()
    editorMock.disposeContentSizeListener.mockClear()
    editorMock.modelDisposed = false
    editorMock.disposeModel.mockClear()
    editorMock.contentSizeListener = undefined
    virtuosoMock.props = undefined
  })

  afterEach(() => vi.clearAllMocks())

  it('renders code read-only and follows the bounded Monaco content height', async () => {
    const { unmount } = render(
      <FoldHoleCard
        data={{
          标题: { sort: 1, value: '第一条漏洞', fold: true },
          请求样例: { sort: 2, value: 'GET /fixture HTTP/1.1\nHost: fixture.example', type: 'code' },
        }}
      />,
    )

    fireEvent.click(screen.getByText(/第一条漏洞/))
    const editorElement = await screen.findByTestId('report-code-editor')
    await waitFor(() => expect(editorElement.parentElement).toHaveStyle({ height: '180px' }))

    const props = editorMock.props.at(-1)
    expect(props).toMatchObject({ readOnly: true, noMiniMap: true, renderLineHighlight: 'none' })
    expect(editorMock.updateOptions).toHaveBeenCalledWith({
      contextmenu: false,
      domReadOnly: true,
      dropIntoEditor: { enabled: false },
    })

    act(() => {
      editorMock.contentHeight = 480
      editorMock.contentSizeListener?.()
    })
    expect(editorElement.parentElement).toHaveStyle({ height: '300px' })

    act(() => {
      editorMock.contentHeight = 20
      editorMock.contentSizeListener?.()
    })
    expect(editorElement.parentElement).toHaveStyle({ height: '72px' })

    unmount()
    expect(editorMock.disposeContentSizeListener).toHaveBeenCalledTimes(1)
    expect(editorMock.disposeModel).toHaveBeenCalledTimes(1)
  })

  it('does not dispose an editor model that the wrapper has already released', async () => {
    const { unmount } = render(
      <FoldHoleCard
        data={{
          标题: { sort: 1, value: '已释放模型', fold: true },
          请求样例: { sort: 2, value: 'GET /fixture HTTP/1.1', type: 'code' },
        }}
      />,
    )

    fireEvent.click(screen.getByText(/已释放模型/))
    await screen.findByTestId('report-code-editor')
    editorMock.modelDisposed = true
    unmount()

    expect(editorMock.disposeModel).not.toHaveBeenCalled()
  })

  it('virtualizes a long repair list and keeps nested expansion after remounting', () => {
    const details = Array.from({ length: 36 }, (_, index) => ({
      标题: { sort: 1, value: `漏洞-${index}`, fold: true },
      描述: { sort: 2, value: `详情-${index}` },
    }))

    const Host = () => {
      const [visible, setVisible] = useState(true)
      return (
        <ReportPreviewStateProvider revision="report-1">
          <button onClick={() => setVisible((value) => !value)}>切换挂载</button>
          <ReportPreviewScope id="item-1">
            {visible && <FoldRuleCard content={{ title: '修复列表', data: details }} />}
          </ReportPreviewScope>
        </ReportPreviewStateProvider>
      )
    }

    render(<Host />)
    fireEvent.click(screen.getByText(/修复列表/))
    expect(screen.getByTestId('detail-virtuoso')).toBeInTheDocument()
    expect(virtuosoMock.props).toMatchObject({
      data: details,
      increaseViewportBy: 240,
      initialScrollTop: 0,
    })
    expect(screen.getByText(/漏洞-0/)).toBeInTheDocument()
    expect(screen.getByText(/漏洞-1/)).toBeInTheDocument()
    expect(screen.queryByText(/漏洞-2/)).not.toBeInTheDocument()

    const scroller = document.createElement('div')
    scroller.scrollTop = 144
    act(() => {
      virtuosoMock.props.scrollerRef(scroller)
      virtuosoMock.props.isScrolling(true)
    })

    fireEvent.click(screen.getByText(/漏洞-0/))
    expect(screen.getByText('详情-0')).toBeInTheDocument()
    // 未收到滚动结束回调就卸载，也应通过 scrollerRef(null) 保存当前位置。
    fireEvent.click(screen.getByText('切换挂载'))
    fireEvent.click(screen.getByText('切换挂载'))

    expect(screen.getByTestId('detail-virtuoso')).toBeInTheDocument()
    expect(virtuosoMock.props.initialScrollTop).toBe(144)
    expect(screen.getByText('详情-0')).toBeInTheDocument()
  })

  it('keeps small repair lists on the direct render path', () => {
    render(
      <FoldRuleCard
        content={{
          title: '短列表',
          data: [
            { 标题: { sort: 1, value: '漏洞-A', fold: true } },
            { 标题: { sort: 1, value: '漏洞-B', fold: true } },
          ],
        }}
      />,
    )
    fireEvent.click(screen.getByText(/短列表/))
    expect(screen.queryByTestId('detail-virtuoso')).not.toBeInTheDocument()
    expect(screen.getByText(/漏洞-A/)).toBeInTheDocument()
    expect(screen.getByText(/漏洞-B/)).toBeInTheDocument()
  })
})
