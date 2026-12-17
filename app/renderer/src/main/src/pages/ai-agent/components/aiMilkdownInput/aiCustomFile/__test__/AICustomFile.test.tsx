import { ipcRendererMock, resetIpcMocks } from '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { yakitNotify } from '@/utils/notification'
import { AICustomFile } from '../AICustomFile'

const mocks = vi.hoisted(() => ({
  editable: false,
  composing: false,
  dom: document.createElement('div'),
  setAttrs: vi.fn(),
  src: '/test-images/ai/session/image.png',
  alt: 'test.png',
}))

vi.mock('@prosemirror-adapter/react', () => {
  const imageType = { name: 'image' }
  const createNode = (src: string, alt: string) => ({ type: imageType, attrs: { src, alt } })
  // 同一 NodeView 重渲染时 view 和 getPos 保持稳定，只有图片来源变化才重新保存。
  const getPos = () => 1
  const currentImage = () => createNode(mocks.src, mocks.alt)
  const view = {
    dom: mocks.dom,
    get composing() {
      return mocks.composing
    },
    get editable() {
      return mocks.editable
    },
    state: {
      doc: {
        nodeAt: currentImage,
        descendants: (callback: (node: ReturnType<typeof createNode>) => void) => {
          callback(currentImage())
          callback(createNode('/test-images/ai/session/other.png', 'other.png'))
        },
      },
    },
  }
  return {
    useNodeViewContext: () => ({
      node: currentImage(),
      contentRef: { current: null },
      getPos,
      view,
      setAttrs: mocks.setAttrs,
    }),
  }
})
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
    'ai-custom-file-update': 'ai-custom-file-update',
    'image-preview-trigger': 'image-preview-trigger',
    progress: 'progress',
  },
}))

const renderFile = () => render(<AICustomFile sessionId="session" chatDataStoreKey="ai" />)

beforeEach(() => {
  mocks.editable = false
  mocks.composing = false
  mocks.src = '/test-images/ai/session/image.png'
  resetIpcMocks()
  vi.mocked(yakitNotify).mockClear()
  mocks.setAttrs.mockClear()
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
    mocks.editable = true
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
    mocks.editable = true
    mocks.src = 'blob:first'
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
    await waitFor(() => expect(mocks.setAttrs).toHaveBeenCalledTimes(1))
    const [, { filename }] = ipcRendererMock.invoke.mock.calls[0]
    expect(filename).toMatch(/^image_.+\.png$/)
    expect(mocks.setAttrs).toHaveBeenCalledWith({ src: '/session/saved.png', alt: filename })
  })

  it('同一组件替换图片时中止旧请求并移除监听，旧保存结果晚到也不会覆盖新图片', async () => {
    const first = Promise.withResolvers<string>()
    ipcRendererMock.invoke.mockReturnValueOnce(first.promise).mockResolvedValueOnce('/session/second.png')
    const { rerender } = renderFile()
    await waitFor(() => expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(1))
    const signal = vi.mocked(fetch).mock.calls[0][1]!.signal!
    const token = ipcRendererMock.invoke.mock.calls[0][2]
    expect(signal.aborted).toBe(false)

    mocks.src = 'blob:second'
    rerender(<AICustomFile sessionId="session" chatDataStoreKey="ai" />)
    expect(signal.aborted).toBe(true)
    expect(ipcRendererMock.removeAllListeners).toHaveBeenCalledWith(`save-ai-image-progress-${token}`)
    await waitFor(() => expect(mocks.setAttrs).toHaveBeenCalledTimes(1))
    expect(vi.mocked(fetch).mock.calls.map(([src]) => src)).toEqual(['blob:first', 'blob:second'])
    expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:second')

    await act(async () => first.resolve('/session/first.png'))
    expect(mocks.setAttrs).toHaveBeenCalledExactlyOnceWith({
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
    expect(mocks.setAttrs).not.toHaveBeenCalled()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('保存失败时提示错误并清除已显示的上传进度', async () => {
    const saving = Promise.withResolvers<string>()
    ipcRendererMock.invoke.mockReturnValueOnce(saving.promise)
    renderFile()
    await waitFor(() => expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(1))
    const token = ipcRendererMock.invoke.mock.calls[0][2]
    const [, onProgress] = ipcRendererMock.on.mock.calls.find(([name]) => name === `save-ai-image-progress-${token}`)!
    act(() => onProgress({}, 42))
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
    await act(async () => saving.reject(new Error('写入失败')))
    expect(yakitNotify).toHaveBeenCalledWith('error', '图片上传失败: Error: 写入失败')
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(mocks.setAttrs).not.toHaveBeenCalled()
    expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(1)
  })

  const renderPastedImage = async () => {
    mocks.composing = true
    const result = renderFile()
    await waitFor(() => expect(ipcRendererMock.invoke).toHaveBeenCalledTimes(1))
    return result
  }

  it('图片保存完成后等待拼音上屏，再一次性写回路径和文件名', async () => {
    await renderPastedImage()
    expect(screen.getByRole('img')).toHaveAttribute('src', 'blob:first')
    expect(mocks.setAttrs).not.toHaveBeenCalled()
    mocks.composing = false
    fireEvent.compositionEnd(mocks.dom)
    await waitFor(() => expect(mocks.setAttrs).toHaveBeenCalledTimes(1))
    expect(mocks.setAttrs).toHaveBeenCalledWith({
      src: '/session/saved.png',
      alt: ipcRendererMock.invoke.mock.calls[0][1].filename,
    })
  })

  it('拼音结束时旧图片已被替换，不覆盖新图片', async () => {
    await renderPastedImage()
    mocks.src = 'blob:second'
    mocks.composing = false
    fireEvent.compositionEnd(mocks.dom)
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
    expect(mocks.setAttrs).not.toHaveBeenCalled()
  })
})
