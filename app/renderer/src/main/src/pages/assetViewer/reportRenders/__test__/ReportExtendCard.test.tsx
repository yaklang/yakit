import type React from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FoldHoleCard } from '../ReportExtendCard'

const editorMock = vi.hoisted(() => ({
  props: [] as any[],
  contentHeight: 180,
  updateOptions: vi.fn(),
  dispose: vi.fn(),
  contentSizeListener: undefined as undefined | (() => void),
}))

vi.mock('@/utils/editors', async () => {
  const ReactModule = (await vi.importActual('react')) as typeof React
  return {
    YakEditor: (props: any) => {
      editorMock.props.push(props)
      ReactModule.useEffect(() => {
        props.editorDidMount?.({
          getContentHeight: () => editorMock.contentHeight,
          updateOptions: editorMock.updateOptions,
          onDidContentSizeChange: (listener: () => void) => {
            editorMock.contentSizeListener = listener
            return { dispose: editorMock.dispose }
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
    editorMock.dispose.mockClear()
    editorMock.contentSizeListener = undefined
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
    expect(editorMock.dispose).toHaveBeenCalledTimes(1)
  })
})
