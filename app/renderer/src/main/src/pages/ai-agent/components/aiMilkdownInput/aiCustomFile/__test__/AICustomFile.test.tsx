import { ipcRendererMock, resetIpcMocks } from '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Schema } from '@milkdown/kit/prose/model'
import { EditorState, type Transaction } from '@milkdown/kit/prose/state'
import { history, redo, undo } from '@milkdown/kit/prose/history'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { yakitNotify } from '@/utils/notification'
import { AICustomFile } from '../AICustomFile'

const schema = new Schema({
  nodes: {
    doc: { content: 'paragraph+' },
    paragraph: { content: 'inline*' },
    text: { group: 'inline' },
    image: { inline: true, group: 'inline', attrs: { src: {}, alt: {}, title: {} } },
  },
})
const image = (src: string, alt = 'test.png') => schema.nodes.image.create({ src, alt, title: 'attachment' })
let state: EditorState
const dispatch = vi.fn((tr: Transaction) => {
  state = state.apply(tr)
})
const view = {
  editable: false,
  composing: false,
  dom: document.createElement('div'),
  get state() {
    return state
  },
  dispatch,
}
const getPos = vi.fn(() => 1)
const onSaved = vi.fn()

vi.mock('@prosemirror-adapter/react', () => ({
  useNodeViewContext: () => ({
    node: state.doc.nodeAt(getPos()),
    contentRef: { current: null },
    getPos,
    view,
  }),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('@/utils/atomFileUrl', () => ({ toAtomFileUrl: (src: string) => `atom://${src}` }))
vi.mock('antd', async (importOriginal) => {
  // 模块类型无法用 import type 描述，显式豁免。
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  const actual = await importOriginal<typeof import('antd')>()
  const PreviewGroup = ({
    items = [],
    preview,
  }: {
    items?: Array<{ src: string; alt?: string }>
    preview?: {
      visible?: boolean
      current?: number
      onChange?: (current: number) => void
      onVisibleChange?: (visible: boolean) => void
    }
  }) => {
    if (!preview?.visible || !items.length) return null
    const current = Math.min(Math.max(preview.current ?? 0, 0), items.length - 1)
    return (
      <div role="dialog">
        <img src={items[current].src} alt="preview" />
        <button type="button" onClick={() => preview.onChange?.(Math.max(0, current - 1))}>
          上一张
        </button>
        <button type="button" onClick={() => preview.onChange?.(Math.min(items.length - 1, current + 1))}>
          下一张
        </button>
        <button type="button" onClick={() => preview.onVisibleChange?.(false)}>
          关闭
        </button>
      </div>
    )
  }
  return {
    ...actual,
    Image: Object.assign(() => null, { PreviewGroup }),
  }
})
vi.mock('../AICustomFile.module.scss', () => ({
  default: {
    'ai-custom-file': 'ai-custom-file',
    'ai-custom-file-readonly': 'ai-custom-file-readonly',
    'image-preview-trigger': 'image-preview-trigger',
  },
}))

const renderFile = () => render(<AICustomFile sessionId="session" chatDataStoreKey="ai" onSaved={onSaved} />)

beforeEach(() => {
  getPos.mockReturnValue(1)
  view.editable = false
  view.composing = false
  onSaved.mockClear()
  state = EditorState.create({
    schema,
    doc: schema.node('doc', null, [
      schema.node('paragraph', null, [
        image('/test-images/ai/session/image.png'),
        image('/test-images/ai/session/other.png', 'other.png'),
      ]),
    ]),
  })
  resetIpcMocks()
  vi.mocked(yakitNotify).mockClear()
  dispatch.mockClear()
})

describe('AICustomFile 图片展示与预览', () => {
  it('只读消息图片展示缩略图，点击后展示完整图片', () => {
    renderFile()
    const trigger = screen.getByRole('button', { name: 'test.png' })
    const thumbnail = screen.getByRole('img', { name: 'test.png' })
    expect(trigger).toContainElement(thumbnail)
    expect(thumbnail).toHaveAttribute('src', 'atom:///test-images/ai/session/image.png')
    expect(trigger.closest('.ai-custom-file')).toHaveClass('ai-custom-file-readonly')

    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', { hidden: true })
    expect(dialog.querySelector('img')).toHaveAttribute('src', 'atom:///test-images/ai/session/image.png')

    fireEvent.click(screen.getByRole('button', { name: '关闭', hidden: true }))
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument()
  })

  it.each(['{Enter}', ' '])('只读消息图片可通过键盘（%s）打开预览', async (key) => {
    renderFile()
    const trigger = screen.getByRole('button', { name: 'test.png' })
    expect(trigger).toHaveAttribute('type', 'button')
    trigger.focus()
    await userEvent.keyboard(key)
    expect(screen.getByRole('dialog', { hidden: true })).toBeInTheDocument()
  })

  it('多张图片预览时支持切换到上一张/下一张', () => {
    renderFile()
    fireEvent.click(screen.getByRole('button', { name: 'test.png' }))
    expect(screen.getByRole('dialog', { hidden: true }).querySelector('img')).toHaveAttribute(
      'src',
      'atom:///test-images/ai/session/image.png',
    )

    fireEvent.click(screen.getByRole('button', { name: '下一张', hidden: true }))
    expect(screen.getByRole('dialog', { hidden: true }).querySelector('img')).toHaveAttribute(
      'src',
      'atom:///test-images/ai/session/other.png',
    )

    fireEvent.click(screen.getByRole('button', { name: '上一张', hidden: true }))
    expect(screen.getByRole('dialog', { hidden: true }).querySelector('img')).toHaveAttribute(
      'src',
      'atom:///test-images/ai/session/image.png',
    )
  })

  it('编辑态图片点击同样展示完整图片', () => {
    view.editable = true
    renderFile()
    const trigger = screen.getByRole('button', { name: 'test.png' })
    const thumbnail = screen.getByRole('img', { name: 'test.png' })
    expect(trigger.closest('.ai-custom-file')).toHaveClass('ai-custom-file')
    expect(trigger.closest('.ai-custom-file')).not.toHaveClass('ai-custom-file-readonly')

    fireEvent.click(trigger)
    expect(screen.getByRole('dialog', { hidden: true }).querySelector('img')).toBeInTheDocument()
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('粘贴图片保存', () => {
  beforeEach(() => {
    view.editable = true
    state = EditorState.create({ schema, plugins: [history()] })
    // 粘贴时间早于保存回写，确保超过历史记录的默认分组间隔。
    state = state.apply(state.tr.replaceSelectionWith(image('blob:first')).setTime(1))
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        blob: async () => ({ type: 'image/png', arrayBuffer: async () => new ArrayBuffer(1) }),
      }),
    )
    ipcRendererMock.invoke.mockResolvedValue('/session/saved.png')
  })

  it('没有输入法组合时直接写回保存路径和本次上传的文件名', async () => {
    renderFile()
    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1))
    const [, { filename }] = ipcRendererMock.invoke.mock.calls[0]
    expect(filename).toMatch(/^image_.+\.png$/)
    expect(state.doc.nodeAt(1)?.attrs).toMatchObject({ src: '/session/saved.png', alt: filename, title: 'attachment' })
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('保存较慢时一次撤销即可移除图片，重做恢复已保存路径', async () => {
    const { rerender } = renderFile()
    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1))
    expect(undo(state, dispatch)).toBe(true)
    expect(state.doc.nodeAt(1)).toBeNull()
    expect(redo(state, dispatch)).toBe(true)
    expect(state.doc.nodeAt(1)?.attrs.src).toBe('/session/saved.png')
    rerender(<AICustomFile sessionId="session" chatDataStoreKey="ai" onSaved={onSaved} />)
    expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(1)
  })

  it('第二张图片保存后缩略图沿用 Blob 地址，点击预览直接定位到第二张', async () => {
    state = state.apply(state.tr.insert(1, image('/session/previous.png')))
    getPos.mockReturnValue(2)
    const { rerender } = renderFile()
    await waitFor(() => expect(state.doc.nodeAt(2)?.attrs.src).toBe('/session/saved.png'))
    rerender(<AICustomFile sessionId="session" chatDataStoreKey="ai" onSaved={onSaved} />)
    expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:first')
    fireEvent.click(screen.getByRole('button'))
    const dialog = screen.getByRole('dialog', { hidden: true })
    expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:first')
    fireEvent.click(screen.getByRole('button', { name: '上一张', hidden: true }))
    expect(dialog.querySelector('img')).toHaveAttribute('src', 'atom:///session/previous.png')
    fireEvent.click(screen.getByRole('button', { name: '下一张', hidden: true }))
    expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:first')
  })

  it('同一组件替换图片时中止旧请求，旧保存结果晚到也不会覆盖新图片', async () => {
    const first = Promise.withResolvers<string>()
    ipcRendererMock.invoke.mockReturnValueOnce(first.promise).mockResolvedValueOnce('/session/second.png')
    const { rerender } = renderFile()
    await waitFor(() => expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(1))
    const signal = vi.mocked(fetch).mock.calls[0][1]!.signal!
    expect(signal.aborted).toBe(false)

    state = state.apply(state.tr.setNodeAttribute(1, 'src', 'blob:second'))
    rerender(<AICustomFile sessionId="session" chatDataStoreKey="ai" onSaved={onSaved} />)
    expect(signal.aborted).toBe(true)
    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1))
    expect(vi.mocked(fetch).mock.calls.map(([src]) => src)).toEqual(['blob:first', 'blob:second'])
    expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:second')

    await act(async () => first.resolve('/session/first.png'))
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(state.doc.nodeAt(1)?.attrs).toMatchObject({
      src: '/session/second.png',
      alt: ipcRendererMock.invoke.mock.calls[1][1].filename,
    })
    expect(yakitNotify).not.toHaveBeenCalled()
  })

  it('读取 Blob 失败时提示错误，不调用保存或写回节点', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error('读取失败'))
    renderFile()
    await waitFor(() => expect(yakitNotify).toHaveBeenCalledWith('error', '图片上传失败: Error: 读取失败'))
    expect(ipcRendererMock.invoke).not.toHaveBeenCalled()
    expect(dispatch).not.toHaveBeenCalled()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('保存期间只展示缩略图，不显示上传进度，失败时保留图片并提示错误', async () => {
    const saving = Promise.withResolvers<string>()
    ipcRendererMock.invoke.mockReturnValueOnce(saving.promise)
    renderFile()
    await waitFor(() => expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(1))
    const thumbnail = screen.getByRole('img')
    expect(thumbnail).toHaveAttribute('src', 'blob:first')
    expect(ipcRendererMock.on).not.toHaveBeenCalledWith(
      expect.stringMatching(/^save-ai-image-progress-/),
      expect.any(Function),
    )
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    await act(async () => saving.reject(new Error('写入失败')))
    expect(yakitNotify).toHaveBeenCalledWith('error', '图片上传失败: Error: 写入失败')
    expect(screen.getByRole('img')).toBe(thumbnail)
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(dispatch).not.toHaveBeenCalled()
    expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(1)
  })

  const renderPastedImage = async () => {
    view.composing = true
    const result = renderFile()
    await waitFor(() => expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(1))
    return result
  }

  it('图片保存完成后等待拼音上屏，再一次性写回路径和文件名', async () => {
    await renderPastedImage()
    expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:first')
    expect(dispatch).not.toHaveBeenCalled()
    state = state.apply(state.tr.insertText('正文'))
    view.composing = false
    fireEvent.compositionEnd(view.dom)
    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1))
    expect(state.doc.nodeAt(1)?.attrs).toMatchObject({
      src: '/session/saved.png',
      alt: ipcRendererMock.invoke.mock.calls[0][1].filename,
    })
    expect(undo(state, dispatch)).toBe(true)
    expect(state.doc.textContent).toBe('')
    expect(state.doc.nodeAt(1)?.attrs.src).toBe('/session/saved.png')
    expect(redo(state, dispatch)).toBe(true)
    expect(state.doc.textContent).toBe('正文')
    expect(state.doc.nodeAt(1)?.attrs.src).toBe('/session/saved.png')
  })

  it('拼音结束时旧图片已被替换，不覆盖新图片', async () => {
    await renderPastedImage()
    state = state.apply(state.tr.setNodeAttribute(1, 'src', 'blob:second'))
    view.composing = false
    fireEvent.compositionEnd(view.dom)
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
    expect(dispatch).not.toHaveBeenCalled()
  })
})
