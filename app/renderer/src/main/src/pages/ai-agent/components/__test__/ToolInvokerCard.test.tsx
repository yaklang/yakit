import '@/pages/ai-re-act/hooks/__test__/setupElectron'
import type { ReactNode } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import { AIChatQSDataTypeEnum, type AIYakExecFileRecord, type ChatToolResult } from '@/pages/ai-re-act/hooks/aiRender'
import { DefaultAIToolResult } from '@/pages/ai-re-act/hooks/defaultConstant'
import zh from '@/locales/zh/aiAgent.json'
import en from '@/locales/en/aiAgent.json'
import zhTW from '@/locales/zh-TW/aiAgent.json'
import ToolInvokerCard from '../ToolInvokerCard'
import { grpcReadAIImage } from '../../grpc'

const store = createStore(() => ({ uiExpandMap: {} as Record<string, boolean> }))
const language = vi.hoisted(() => ({ current: 'zh' }))
const onSend = vi.fn()
const streaming = {
  stream: {
    data: {
      content: '第一段工具输出',
      selectors: { InteractiveId: 'review-1', selectors: [{ value: 'enough-cancel', prompt: '跳过' }] },
    },
    reference: ['reference-1'],
  },
}

// 保留真实折叠 hook、ChatCard、按钮和确认框，隔离流订阅、引擎及内容组件。
vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => store,
  useCurrentRawData: () => ({}),
}))
vi.mock('@/pages/ai-re-act/hooks/ChatMultiSessionController', () => ({
  globalSessionEngine: {
    toggleUiExpand: (_sessionId: string, token: string, defaultExpand: boolean) => {
      store.setState(({ uiExpandMap }) => ({
        uiExpandMap: { ...uiExpandMap, [token]: !(uiExpandMap[token] ?? defaultExpand) },
      }))
    },
  },
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({ default: () => 'session-1' }))
vi.mock('@/utils/isAuxOrChildWindow', () => ({ isAuxOrChildWindow: () => false }))
vi.mock('../../useContext/useStore', () => ({ default: () => ({ activeChat: { SessionID: 'session-1' } }) }))
vi.mock('../../useContext/useDispatcher', () => ({ default: () => ({ onSend }) }))
vi.mock('../../grpc', () => ({ grpcQueryAIToolDetails: vi.fn(), grpcReadAIImage: vi.fn() }))
vi.mock('../aiChatListItem/StreamingChatContent/hooks/useStreamingChatContent', () => ({
  useStreamingChatContent: () => streaming,
}))
vi.mock('../FileList', () => ({ default: () => <div data-testid="tool-files">生成的文件</div> }))
vi.mock('../OperationCardFooter/OperationCardFooter', () => ({
  OperationCardFooter: () => <div data-testid="tool-footer">工具操作</div>,
}))
// DataCompare → httpFlow 顶层 window.require('electron')，本用例不测对比抽屉
vi.mock('@/pages/compare/DataCompare', () => ({ CodeComparison: () => null }))
vi.mock('@/pages/ai-re-act/aiReActChatContents/AIReActChatContents', () => ({
  AIReferenceNode: () => <div data-testid="tool-references">参考资料</div>,
}))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({
  CopyComponents: () => null,
  YakitTag: ({
    children,
    className,
    color,
    fullRadius,
  }: {
    children?: ReactNode
    className?: string
    color?: string
    fullRadius?: boolean
  }) => (
    <span data-testid="bash-guard-tag" data-color={color} data-rounded={fullRadius} className={className}>
      {children}
    </span>
  ),
}))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({
  YakitModal: ({ open, onCancel, children }: { open: boolean; onCancel: () => void; children: ReactNode }) =>
    open ? (
      <div role="dialog">
        {children}
        <button type="button" onClick={onCancel}>
          关闭
        </button>
      </div>
    ) : null,
}))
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
        <img src={items[current]?.src} alt="preview" />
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
vi.mock('../ToolInvokerCard.module.scss', () => ({
  default: {
    'tool-loading-status-icon': 'tool-loading-status-icon',
    'tool-invoker-card-extra': 'tool-invoker-card-extra',
    'bash-guard-tag': 'bash-guard-tag',
    'bash-guard-card': 'bash-guard-card',
    'bash-guard-card-ask': 'bash-guard-card-ask',
    'bash-guard-card-warn': 'bash-guard-card-warn',
    'bash-guard-card-deny': 'bash-guard-card-deny',
    'output-content': 'output-content',
  },
}))
vi.mock('@/i18n/useI18nNamespaces', () => {
  const t = (key: string) => {
    if (language.current === 'en' && key.startsWith('ToolInvokerCard.bashGuard.')) {
      const label = key.split('.').at(-1) as keyof typeof en.ToolInvokerCard.bashGuard
      return en.ToolInvokerCard.bashGuard[label] || key
    }
    return (
      {
        'ToolInvokerCard.executing': zh.ToolInvokerCard.executing,
        'ToolInvokerCard.paramsGenerating': zh.ToolInvokerCard.paramsGenerating,
        'ToolInvokerCard.skipConfirm': '确认跳过？',
        'YakitButton.expand': '展开',
        'YakitButton.collapse': '收起',
        'YakitButton.ok': '确定',
        'YakitButton.cancel': '取消',
      }[key] || key
    )
  }
  return { useI18nNamespaces: () => ({ i18n: { language: language.current }, i18nRefresh: language.current, t }) }
})

const createItem = (type: ChatToolResult['data']['type'] = 'stream'): ChatToolResult => ({
  id: 'tool-1',
  type: AIChatQSDataTypeEnum.TOOL_RESULT,
  chatType: 'reAct',
  AIService: '',
  AIModelName: '',
  Timestamp: 0,
  data: {
    ...DefaultAIToolResult,
    type,
    toolName: '测试工具',
    callToolId: 'call-1',
    stream: { EventUUID: 'stream-1' },
    tool: { ...DefaultAIToolResult.tool, reviewParams: { target: 'example.com' }, resultDetails: '最终工具输出' },
  },
})
const fileList: AIYakExecFileRecord[] = [{ id: 'file-1', level: 'file', data: '', timestamp: 1, order: 1 }]
const toolImage = {
  sessionId: 'owning-session',
  scope: 'child-scope',
  resourceId: 'obs-image',
  originalName: 'error dialog.png',
}
const secondToolImage = {
  sessionId: 'owning-session',
  scope: 'child-scope',
  resourceId: 'obs-image-2',
  originalName: 'second dialog.png',
}

beforeEach(() => {
  language.current = 'zh'
  store.setState({ uiExpandMap: {} })
  onSend.mockClear()
  streaming.stream.data.content = '第一段工具输出'
  streaming.stream.data.selectors.InteractiveId = 'review-1'
})

it.each(['create', 'stream', 'result'] as const)('工具卡片在 %s 阶段区分 MCP 和普通工具', (type) => {
  const item = createItem(type)
  const original = 'read_document_page (MCP:local_library)'
  item.data.toolName = 'call_mcp_tool'
  item.data.mcpToolName = original
  item.data.verboseName = { Zh: '读取文档', En: 'Read document' }
  item.data.tool.reason = '查看目录'

  const view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
  expect(screen.getByText('读取文档').getAttribute('title')).toBe(`读取文档 · ${original}`)
  expect(screen.getByLabelText('MCP')).toBeTruthy()
  expect(screen.queryByText(original)).toBeNull()
  expect(screen.queryByText('call_mcp_tool')).toBeNull()
  expect(screen.getByText('查看目录')).toBeTruthy()

  language.current = 'en'
  view.rerender(<ToolInvokerCard itemData={item} renderNum={2} fileList={[]} />)
  expect(screen.getByText('Read document').getAttribute('title')).toContain(original)
  view.rerender(<ToolInvokerCard itemData={createItem(type)} renderNum={3} fileList={[]} />)
  expect(screen.queryByLabelText('MCP')).toBeNull()
  expect(screen.getByText('测试工具')).toBeTruthy()
})

it.each(['call_mcp_tool', 'mcp_local_library_read_document_page'])('旧事件 %s 仍使用 MCP 图标', (name) => {
  const item = createItem('result')
  item.data.toolName = name
  render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
  expect(screen.getByLabelText('MCP')).toBeTruthy()
})

it('shows a tool image in the collapsed result and reads its original when opened', async () => {
  const createObjectURL = URL.createObjectURL
  const revokeObjectURL = URL.revokeObjectURL
  URL.createObjectURL = vi.fn().mockReturnValueOnce('blob:thumbnail').mockReturnValueOnce('blob:original')
  URL.revokeObjectURL = vi.fn()
  const read = vi.mocked(grpcReadAIImage)
  read.mockReset().mockResolvedValue({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'image/png' })
  const item = createItem('result')
  item.data.tool.images = [toolImage]

  const view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
  try {
    const thumbnail = screen.getByRole('button', { name: 'error dialog.png' })
    const reference = { SessionID: 'owning-session', Scope: 'child-scope', ImageID: 'obs-image' }
    expect(read).toHaveBeenCalledExactlyOnceWith({ ...reference, Variant: 'thumbnail' })
    await waitFor(() => expect(thumbnail.querySelector('img')).toHaveAttribute('src', 'blob:thumbnail'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    fireEvent.click(thumbnail)
    expect(read).toHaveBeenLastCalledWith({ ...reference, Variant: 'original' })
    const dialog = await screen.findByRole('dialog', { hidden: true })
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:original'))
    fireEvent.click(screen.getByRole('button', { name: '关闭', hidden: true }))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:original')
    view.unmount()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:thumbnail')
  } finally {
    view.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
})

it('reads child-scope and legacy session images again after returning to the history session', async () => {
  const { createObjectURL, revokeObjectURL } = URL
  let blobCount = 0
  URL.createObjectURL = vi.fn(() => `blob:history-${++blobCount}`)
  URL.revokeObjectURL = vi.fn()
  const read = vi.mocked(grpcReadAIImage)
  read.mockReset().mockResolvedValue({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'image/png' })
  const childImage = {
    sessionId: 'parent-session',
    scope: 'child-scope',
    resourceId: 'sample-image',
    originalName: 'child dialog.png',
  }
  const legacyImage = {
    sessionId: 'parent-session',
    scope: 'parent-session',
    resourceId: 'legacy-image',
    originalName: 'legacy dialog.png',
  }
  const item = createItem('result')
  item.data.tool.images = [childImage, legacyImage]
  const childRead = { SessionID: 'parent-session', Scope: 'child-scope', ImageID: 'sample-image' }
  const legacyRead = { SessionID: 'parent-session', Scope: 'parent-session', ImageID: 'legacy-image' }

  let view: ReturnType<typeof render> | undefined
  try {
    view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
    const child = screen.getByRole('button', { name: childImage.originalName })
    const legacy = screen.getByRole('button', { name: legacyImage.originalName })
    await waitFor(() => expect(child.querySelector('img')).toHaveAttribute('src', 'blob:history-1'))
    await waitFor(() => expect(legacy.querySelector('img')).toHaveAttribute('src', 'blob:history-2'))
    expect(read).toHaveBeenCalledWith({ ...childRead, Variant: 'thumbnail' })
    expect(read).toHaveBeenCalledWith({ ...legacyRead, Variant: 'thumbnail' })

    view.unmount()
    read.mockClear()
    view = render(<ToolInvokerCard itemData={item} renderNum={2} fileList={[]} />)
    const historyChild = screen.getByRole('button', { name: childImage.originalName })
    const historyLegacy = screen.getByRole('button', { name: legacyImage.originalName })
    await waitFor(() => expect(historyChild.querySelector('img')).toHaveAttribute('src', 'blob:history-3'))
    await waitFor(() => expect(historyLegacy.querySelector('img')).toHaveAttribute('src', 'blob:history-4'))
    expect(read).toHaveBeenCalledWith({ ...childRead, Variant: 'thumbnail' })
    expect(read).toHaveBeenCalledWith({ ...legacyRead, Variant: 'thumbnail' })

    fireEvent.click(historyChild)
    expect(read).toHaveBeenLastCalledWith({ ...childRead, Variant: 'original' })
    const dialog = await screen.findByRole('dialog', { hidden: true })
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:history-5'))
    fireEvent.click(within(dialog).getByRole('button', { name: '下一张', hidden: true }))
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:history-6'))
    expect(read).toHaveBeenLastCalledWith({ ...legacyRead, Variant: 'original' })
  } finally {
    view?.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
})

it('shows the thumbnail preview until the original image resolves', async () => {
  const { createObjectURL, revokeObjectURL } = URL
  const createBlobURL = vi.fn().mockReturnValueOnce('blob:thumbnail').mockReturnValueOnce('blob:original')
  const revokeBlobURL = vi.fn()
  URL.createObjectURL = createBlobURL
  URL.revokeObjectURL = revokeBlobURL
  let resolveOriginal: (value: { Data: Uint8Array; MIMEType: string }) => void = () => undefined
  const read = vi.mocked(grpcReadAIImage)
  read.mockReset().mockImplementation((request) =>
    request.Variant === 'original'
      ? new Promise<{ Data: Uint8Array; MIMEType: string }>((resolve) => {
          resolveOriginal = resolve
        })
      : Promise.resolve({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'image/png' }),
  )
  const item = createItem('result')
  item.data.tool.images = [toolImage]

  const view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
  try {
    const thumbnail = screen.getByRole('button', { name: 'error dialog.png' })
    await waitFor(() => expect(thumbnail.querySelector('img')).toHaveAttribute('src', 'blob:thumbnail'))

    fireEvent.click(thumbnail)
    const dialog = await screen.findByRole('dialog', { hidden: true })
    // 原图未返回时先用缩略图占位
    expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:thumbnail')

    await act(async () => resolveOriginal({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'image/png' }))
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:original'))
  } finally {
    view.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
})

it('keeps the thumbnail preview when the original read fails', async () => {
  const { createObjectURL, revokeObjectURL } = URL
  const createBlobURL = vi.fn().mockReturnValue('blob:thumbnail')
  const revokeBlobURL = vi.fn()
  URL.createObjectURL = createBlobURL
  URL.revokeObjectURL = revokeBlobURL
  const read = vi.mocked(grpcReadAIImage)
  read
    .mockReset()
    .mockImplementation((request) =>
      request.Variant === 'original'
        ? Promise.reject(new Error('image unavailable'))
        : Promise.resolve({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'image/png' }),
    )
  const item = createItem('result')
  item.data.tool.images = [toolImage]

  const view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
  try {
    const thumbnail = screen.getByRole('button', { name: 'error dialog.png' })
    await waitFor(() => expect(thumbnail.querySelector('img')).toHaveAttribute('src', 'blob:thumbnail'))

    fireEvent.click(thumbnail)
    const dialog = await screen.findByRole('dialog', { hidden: true })
    await waitFor(() => expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ Variant: 'original' })))
    // 原图读取失败保留缩略图预览，且不重复分配 URL
    expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:thumbnail')
    expect(createBlobURL).toHaveBeenCalledTimes(1)
  } finally {
    view.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
})

it('falls back to the thumbnail when the original image fails to decode', async () => {
  const { createObjectURL, revokeObjectURL } = URL
  const createBlobURL = vi.fn().mockReturnValueOnce('blob:thumbnail').mockReturnValueOnce('blob:original')
  const revokeBlobURL = vi.fn()
  URL.createObjectURL = createBlobURL
  URL.revokeObjectURL = revokeBlobURL
  const read = vi.mocked(grpcReadAIImage)
  read.mockReset().mockResolvedValue({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'image/png' })
  const item = createItem('result')
  item.data.tool.images = [toolImage]

  const view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
  try {
    const thumbnail = screen.getByRole('button', { name: 'error dialog.png' })
    await waitFor(() => expect(thumbnail.querySelector('img')).toHaveAttribute('src', 'blob:thumbnail'))

    fireEvent.click(thumbnail)
    const dialog = await screen.findByRole('dialog', { hidden: true })
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:original'))

    // 浏览器解码失败只发生在隐藏的原图节点上，弹层应退回仍然可用的缩略图
    const original = Array.from(view.container.querySelectorAll('img')).find(
      (img) => img.getAttribute('src') === 'blob:original' && !img.closest('[role="dialog"]'),
    )
    expect(original).toBeDefined()
    fireEvent.error(original!)
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:thumbnail'))
  } finally {
    view.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
})

it('allows retrying the preview after both the thumbnail and original reads fail', async () => {
  const { createObjectURL, revokeObjectURL } = URL
  const createBlobURL = vi.fn()
  const revokeBlobURL = vi.fn()
  URL.createObjectURL = createBlobURL
  URL.revokeObjectURL = revokeBlobURL
  const read = vi.mocked(grpcReadAIImage).mockReset().mockRejectedValue(new Error('image unavailable'))
  const item = createItem('result')
  item.data.tool.images = [toolImage]

  let view: ReturnType<typeof render> | undefined
  try {
    view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
    const thumbnail = screen.getByRole('button', { name: toolImage.originalName })
    expect(await within(thumbnail).findByText('ToolInvokerCard.imagePreview.unavailable')).toBeVisible()
    expect(read).toHaveBeenCalledExactlyOnceWith({
      SessionID: 'owning-session',
      Scope: 'child-scope',
      ImageID: 'obs-image',
      Variant: 'thumbnail',
    })

    fireEvent.click(thumbnail)
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2))
    expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ Variant: 'original' }))
    await act(async () => {})
    // 没有任何可用图片时不弹层，选中状态复位后再次点击会重新读取原图
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument()
    fireEvent.click(thumbnail)
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3))
    expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ Variant: 'original' }))
  } finally {
    view?.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
  expect(createBlobURL).not.toHaveBeenCalled()
})

it('switches between multiple tool images in the preview group', async () => {
  const { createObjectURL, revokeObjectURL } = URL
  let blobCount = 0
  URL.createObjectURL = vi.fn(() => `blob:image-${++blobCount}`)
  URL.revokeObjectURL = vi.fn()
  const read = vi.mocked(grpcReadAIImage)
  read.mockReset().mockResolvedValue({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'image/png' })
  const item = createItem('result')
  item.data.tool.images = [toolImage, secondToolImage]

  const view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
  try {
    const first = screen.getByRole('button', { name: toolImage.originalName })
    const second = screen.getByRole('button', { name: secondToolImage.originalName })
    await waitFor(() => expect(first.querySelector('img')).toHaveAttribute('src', 'blob:image-1'))
    await waitFor(() => expect(second.querySelector('img')).toHaveAttribute('src', 'blob:image-2'))

    fireEvent.click(first)
    const dialog = await screen.findByRole('dialog', { hidden: true })
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:image-3'))
    expect(read).toHaveBeenLastCalledWith({
      SessionID: 'owning-session',
      Scope: 'child-scope',
      ImageID: 'obs-image',
      Variant: 'original',
    })

    fireEvent.click(within(dialog).getByRole('button', { name: '下一张', hidden: true }))
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:image-4'))
    expect(read).toHaveBeenLastCalledWith({
      SessionID: 'owning-session',
      Scope: 'child-scope',
      ImageID: 'obs-image-2',
      Variant: 'original',
    })
  } finally {
    view.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
})

it('keeps the multi-image preview open while switching to an image whose thumbnail is unavailable', async () => {
  const { createObjectURL, revokeObjectURL } = URL
  let blobCount = 0
  URL.createObjectURL = vi.fn(() => `blob:image-${++blobCount}`)
  URL.revokeObjectURL = vi.fn()
  let resolveSecondOriginal: (value: { Data: Uint8Array; MIMEType: string }) => void = () => undefined
  const read = vi.mocked(grpcReadAIImage)
  read.mockReset().mockImplementation((request) => {
    if (request.ImageID === toolImage.resourceId) {
      return Promise.resolve({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'image/png' })
    }
    if (request.Variant === 'thumbnail') {
      return Promise.reject(new Error('thumbnail unavailable'))
    }
    return new Promise((resolve) => {
      resolveSecondOriginal = resolve
    })
  })
  const item = createItem('result')
  item.data.tool.images = [toolImage, secondToolImage]
  const unavailable = 'ToolInvokerCard.imagePreview.unavailable'

  const view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
  try {
    const first = screen.getByRole('button', { name: toolImage.originalName })
    const second = screen.getByRole('button', { name: secondToolImage.originalName })
    await waitFor(() => expect(first.querySelector('img')).toHaveAttribute('src', 'blob:image-1'))
    expect(await within(second).findByText(unavailable)).toBeVisible()

    fireEvent.click(first)
    let dialog = await screen.findByRole('dialog', { hidden: true })
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:image-2'))

    fireEvent.click(within(dialog).getByRole('button', { name: '下一张', hidden: true }))
    // 第二张缩略图失败、原图仍在加载：预览应保持挂载，而不是卸载后重开
    dialog = screen.getByRole('dialog', { hidden: true })
    expect(dialog.querySelector('img')).toHaveAttribute('src', expect.stringContaining('data:image/gif'))

    await act(async () => resolveSecondOriginal({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'image/png' }))
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', 'blob:image-3'))
  } finally {
    view.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
})

it('closes a multi-image preview when both the thumbnail and original read fail', async () => {
  const { createObjectURL, revokeObjectURL } = URL
  const createBlobURL = vi.fn()
  URL.createObjectURL = createBlobURL
  URL.revokeObjectURL = vi.fn()
  const read = vi.mocked(grpcReadAIImage).mockReset().mockRejectedValue(new Error('image unavailable'))
  const item = createItem('result')
  item.data.tool.images = [toolImage, secondToolImage]
  const unavailable = 'ToolInvokerCard.imagePreview.unavailable'

  let view: ReturnType<typeof render> | undefined
  try {
    view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
    const first = screen.getByRole('button', { name: toolImage.originalName })
    const second = screen.getByRole('button', { name: secondToolImage.originalName })
    expect(await within(first).findByText(unavailable)).toBeVisible()
    expect(await within(second).findByText(unavailable)).toBeVisible()
    expect(read).toHaveBeenCalledTimes(2)

    fireEvent.click(first)
    await waitFor(() => expect(read).toHaveBeenCalledTimes(3))
    expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ ImageID: 'obs-image', Variant: 'original' }))
    await act(async () => {})
    // 当前图完全不可用时关闭多图预览，与单图路径一致
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument()

    fireEvent.click(first)
    await waitFor(() => expect(read).toHaveBeenCalledTimes(4))
    expect(read).toHaveBeenLastCalledWith(expect.objectContaining({ ImageID: 'obs-image', Variant: 'original' }))
  } finally {
    view?.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
  expect(createBlobURL).not.toHaveBeenCalled()
})

it.each([
  {
    failure: 'empty bytes',
    respond: async () => ({ Data: new Uint8Array(), MIMEType: 'image/png' }),
  },
  {
    failure: 'a non-image MIME type',
    respond: async () => ({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'text/plain' }),
  },
  {
    failure: 'a rejected RPC',
    respond: async () => {
      throw new Error('image unavailable')
    },
  },
])('shows unavailable previews without allocating a blob URL for $failure', async ({ respond }) => {
  const { createObjectURL, revokeObjectURL } = URL
  const createBlobURL = vi.fn().mockReturnValue('blob:unexpected')
  const revokeBlobURL = vi.fn()
  URL.createObjectURL = createBlobURL
  URL.revokeObjectURL = revokeBlobURL
  const read = vi.mocked(grpcReadAIImage).mockReset().mockImplementation(respond)
  const item = createItem('result')
  item.data.tool.images = [toolImage]
  const unavailable = 'ToolInvokerCard.imagePreview.unavailable'

  let view: ReturnType<typeof render> | undefined
  try {
    view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
    const thumbnail = screen.getByRole('button', { name: toolImage.originalName })
    expect(await within(thumbnail).findByText(unavailable)).toBeVisible()
    expect(thumbnail.querySelector('img')).toBeNull()

    fireEvent.click(thumbnail)
    await waitFor(() => expect(read.mock.calls.map(([request]) => request.Variant)).toEqual(['thumbnail', 'original']))
    // 缩略图失败时不打开预览，缩略图本身已展示无法加载状态
    await waitFor(() => expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument())
  } finally {
    view?.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
  expect(createBlobURL).not.toHaveBeenCalled()
  expect(revokeBlobURL).not.toHaveBeenCalled()
})

it('does not allocate a blob URL when the read resolves after unmount', async () => {
  const { createObjectURL, revokeObjectURL } = URL
  const createBlobURL = vi.fn().mockReturnValue('blob:late')
  const revokeBlobURL = vi.fn()
  URL.createObjectURL = createBlobURL
  URL.revokeObjectURL = revokeBlobURL
  let resolveRead: (response: { Data: Uint8Array; MIMEType: string }) => void = () => undefined
  const read = vi.mocked(grpcReadAIImage)
  read.mockReset().mockImplementation(
    () =>
      new Promise<{ Data: Uint8Array; MIMEType: string }>((resolve) => {
        resolveRead = resolve
      }),
  )
  const item = createItem('result')
  item.data.tool.images = [toolImage]

  let view: ReturnType<typeof render> | undefined
  try {
    view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
    expect(read).toHaveBeenCalledExactlyOnceWith({
      SessionID: 'owning-session',
      Scope: 'child-scope',
      ImageID: 'obs-image',
      Variant: 'thumbnail',
    })
    view.unmount()
    view = undefined
    resolveRead({ Data: new Uint8Array([1, 2, 3]), MIMEType: 'image/png' })
    await act(async () => {})
  } finally {
    view?.unmount()
    URL.createObjectURL = createObjectURL
    URL.revokeObjectURL = revokeObjectURL
  }
  expect(createBlobURL).not.toHaveBeenCalled()
  expect(revokeBlobURL).not.toHaveBeenCalled()
})

describe('ToolInvokerCard 执行中折叠', () => {
  it('默认隐藏正文、文件和操作，执行中状态位于跳过左侧并复用参数生成图标', () => {
    const { container, rerender } = render(
      <ToolInvokerCard itemData={createItem()} renderNum={1} fileList={fileList} />,
    )
    const status = screen.getByText('执行中...')
    expect(status.compareDocumentPosition(screen.getByText('跳过')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('button', { name: '展开' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('第一段工具输出')).not.toBeInTheDocument()
    expect(screen.queryByText('Params:')).not.toBeInTheDocument()
    expect(screen.queryByTestId('tool-files')).not.toBeInTheDocument()
    expect(screen.queryByTestId('tool-footer')).not.toBeInTheDocument()
    expect(screen.queryByTestId('tool-references')).not.toBeInTheDocument()
    const icon = container.querySelector('.tool-loading-status-icon svg')
    expect(icon).not.toBeNull()
    const iconMarkup = icon!.innerHTML

    rerender(<ToolInvokerCard itemData={createItem('create')} renderNum={2} fileList={fileList} />)
    expect(screen.getByText('参数生成中...')).toBeInTheDocument()
    expect(container.querySelector('.tool-loading-status-icon svg')!.innerHTML).toBe(iconMarkup)
    expect(screen.queryByText('执行中...')).not.toBeInTheDocument()
  })

  it('点击按钮展开一次，更新输出后保持展开，点击标题可折叠', () => {
    const item = createItem()
    const { rerender } = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={fileList} />)
    fireEvent.click(screen.getByRole('button', { name: '展开' }))
    expect(screen.getByRole('button', { name: '收起' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('第一段工具输出')).toBeInTheDocument()
    expect(screen.getByText('Params:')).toBeInTheDocument()
    expect(screen.getByTestId('tool-files')).toBeInTheDocument()
    expect(screen.getByTestId('tool-footer')).toBeInTheDocument()
    expect(screen.getByTestId('tool-references')).toBeInTheDocument()
    expect(screen.queryByText('执行中...')).not.toBeInTheDocument()

    streaming.stream.data.content = '第二段工具输出'
    rerender(<ToolInvokerCard itemData={item} renderNum={2} fileList={fileList} />)
    expect(screen.getByText('第二段工具输出')).toBeInTheDocument()
    fireEvent.click(screen.getByText('测试工具'))
    expect(screen.getByText('执行中...')).toBeInTheDocument()
    expect(screen.queryByText('第二段工具输出')).not.toBeInTheDocument()
  })

  it.each([false, true])('虚拟列表重新挂载及执行结束时保留展开选择：%s', (expand) => {
    const first = render(<ToolInvokerCard itemData={createItem()} renderNum={1} fileList={[]} />)
    if (expand) fireEvent.click(screen.getByRole('button', { name: '展开' }))
    first.unmount()
    const { rerender } = render(<ToolInvokerCard itemData={createItem()} renderNum={2} fileList={[]} />)
    expect(screen.getByRole('button', { name: expand ? '收起' : '展开' })).toHaveAttribute('aria-expanded', `${expand}`)
    rerender(<ToolInvokerCard itemData={createItem('result')} renderNum={3} fileList={[]} />)
    expect(screen.queryByText('执行中...')).not.toBeInTheDocument()
    expect(screen.queryByText('跳过')).not.toBeInTheDocument()
    expect(!!screen.queryByText('最终工具输出')).toBe(expand)
  })

  it('折叠时流更新不会展开，展开后显示最新输出', () => {
    const item = createItem()
    const { rerender } = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
    streaming.stream.data.content = '最新工具输出'
    rerender(<ToolInvokerCard itemData={item} renderNum={2} fileList={[]} />)
    expect(screen.queryByText('最新工具输出')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('测试工具'))
    expect(screen.getByText('最新工具输出')).toBeInTheDocument()
  })

  it('点击跳过及确认不会展开卡片，确认后发送正确的交互请求', async () => {
    render(<ToolInvokerCard itemData={createItem()} renderNum={1} fileList={[]} />)
    fireEvent.click(screen.getByText('跳过'))
    expect(screen.getByRole('button', { name: '展开' })).toHaveAttribute('aria-expanded', 'false')
    expect(onSend).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: '确定' }))
    expect(onSend).toHaveBeenCalledExactlyOnceWith({
      token: 'session-1',
      type: '',
      params: {
        IsInteractiveMessage: true,
        InteractiveId: 'review-1',
        InteractiveJSONInput: JSON.stringify({ suggestion: 'enough-cancel' }),
      },
    })
    expect(screen.getByRole('button', { name: '展开' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('取消跳过不发送请求，也不改变折叠状态', async () => {
    render(<ToolInvokerCard itemData={createItem()} renderNum={1} fileList={[]} />)
    fireEvent.click(screen.getByText('跳过'))
    fireEvent.click(await screen.findByRole('button', { name: '取消' }))
    expect(onSend).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '展开' })).toHaveAttribute('aria-expanded', 'false')
  })

  it.each([
    [zh, '执行中...'],
    [en, 'Executing...'],
    [zhTW, '執行中...'],
  ] as const)('执行状态文案已提供对应翻译 %#', (messages, text) => {
    expect(messages.ToolInvokerCard.executing).toBe(text)
  })
})

describe('ToolInvokerCard Bash 安全规则命中', () => {
  const createBashItem = (security: Record<string, unknown>) => {
    const item = createItem('result')
    item.data.toolName = 'bash'
    item.data.tool = {
      ...DefaultAIToolResult.tool,
      reviewParams: { command: 'rm -rf /' },
      resultDetails: '',
      executionResult: {
        stdout: 'stdout 输出',
        combined_output: '合并输出',
        result: { security },
      },
    }
    return item
  }

  it.each([
    ['deny', 'serious', 'ToolInvokerCard.bashGuard.reason'],
    ['warn', 'warning', 'ToolInvokerCard.bashGuard.description'],
    ['ask', 'blue', 'ToolInvokerCard.bashGuard.description'],
  ])('%s 命中时在右侧展示胶囊标签与规则详情', (action, color, descriptionKey) => {
    const { container } = render(
      <ToolInvokerCard
        itemData={createBashItem({ action, name: '规则标题', description: '规则说明' })}
        renderNum={1}
        fileList={[]}
      />,
    )

    const tag = screen.getByTestId('bash-guard-tag')
    expect(tag).toHaveTextContent(`ToolInvokerCard.bashGuard.${action}`)
    expect(tag).toHaveClass('bash-guard-tag')
    expect(tag).toHaveAttribute('data-color', color)
    expect(tag).toHaveAttribute('data-rounded', 'true')
    expect(tag.closest('.tool-invoker-card-extra')).not.toBeNull()
    expect(tag.querySelector('.yakit-icon[aria-hidden="true"] > svg')).not.toBeNull()
    expect(tag.closest(`.bash-guard-card.bash-guard-card-${action}`)).not.toBeNull()

    fireEvent.click(screen.getByText('bash'))
    const text = container.textContent || ''
    expect(text).toContain('ToolInvokerCard.bashGuard.rule: 规则标题')
    expect(text).toContain(`${descriptionKey}: 规则说明`)
    expect(text).toContain('ToolInvokerCard.bashGuard.executionLog')
    expect(text).toContain('合并输出')
  })

  it('完成的 Bash 卡片在切换语言后刷新已展开的规则详情', () => {
    const item = createBashItem({ action: 'deny', name: '规则标题', description: '规则说明' })
    const view = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)
    fireEvent.click(screen.getByText('bash'))
    expect(view.container).toHaveTextContent('ToolInvokerCard.bashGuard.rule: 规则标题')

    language.current = 'en'
    view.rerender(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)

    const labels = en.ToolInvokerCard.bashGuard
    expect(view.container).toHaveTextContent(`${labels.rule}: 规则标题`)
    expect(view.container).toHaveTextContent(`${labels.reason}: 规则说明`)
    expect(view.container).toHaveTextContent(labels.executionLog)
  })

  it('未命中安全规则时不展示标签', () => {
    const item = createItem('result')
    item.data.toolName = 'bash'
    item.data.tool = { ...DefaultAIToolResult.tool, resultDetails: '最终工具输出' }
    const { container } = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)

    expect(screen.queryByTestId('bash-guard-tag')).not.toBeInTheDocument()
    expect(container.querySelector('.bash-guard-card')).toBeNull()
  })

  it.each(['ask', 'warn', 'deny'])('%s 结果从顶部展示，普通工具结果仍自动滚动到底部', (action) => {
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(300)
    const clientHeight = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(140)
    try {
      const guarded = render(<ToolInvokerCard itemData={createBashItem({ action })} renderNum={1} fileList={[]} />)
      fireEvent.click(screen.getByText('bash'))
      expect(guarded.container.querySelector('.output-content')?.scrollTop).toBe(0)
      guarded.unmount()

      store.setState({ uiExpandMap: {} })
      const ordinary = render(<ToolInvokerCard itemData={createItem('result')} renderNum={1} fileList={[]} />)
      fireEvent.click(screen.getByText('测试工具'))
      expect(ordinary.container.querySelector('.output-content')?.scrollTop).toBe(300)
    } finally {
      scrollHeight.mockRestore()
      clientHeight.mockRestore()
    }
  })

  it('结构化结果归一化后仍展示顶层安全规则命中', () => {
    const item = createBashItem({ action: 'deny' })
    item.data.tool.executionResult = {
      result: '执行结果',
      security: { action: 'warn', name: '顶层规则', description: '规则说明' },
      combined_output: '合并输出',
    }
    const { container } = render(<ToolInvokerCard itemData={item} renderNum={1} fileList={[]} />)

    expect(screen.getByTestId('bash-guard-tag')).toHaveTextContent('ToolInvokerCard.bashGuard.warn')
    fireEvent.click(screen.getByText('bash'))
    expect(container.textContent).toContain('ToolInvokerCard.bashGuard.rule: 顶层规则')
    expect(container.textContent).toContain('ToolInvokerCard.bashGuard.description: 规则说明')
    expect(container.textContent).toContain('合并输出')
  })
})
