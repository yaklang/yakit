import '../../../../ai-re-act/hooks/__test__/setupElectron'
import { createContext, createRef, useContext, useMemo } from 'react'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AIMilkdownInputBase } from '../AIMilkdownInput'
import type { AIMilkdownInputRef } from '../type'
import type * as MilkdownCore from '@milkdown/kit/core'
import { EditorStatus, editorViewOptionsCtx } from '@milkdown/kit/core'
import { Fragment, Schema, Slice } from '@milkdown/kit/prose/model'
import { EditorState } from '@milkdown/kit/prose/state'
import { EditorView, type EditorProps } from '@milkdown/kit/prose/view'
import { placeholderConfig } from '@/components/MilkdownEditor/Placeholder'
import type { PlaceHolderFeatureConfig } from '@/components/MilkdownEditor/Placeholder'
import zh from '@/locales/zh/aiAgent.json'
import { yakitNotify } from '@/utils/notification'
import { MAX_ATTACHMENTS_PER_BATCH } from '../../../template/type'
import { fallbackTextDirective } from '../fallbackTextDirective'

const SessionContext = createContext<string | undefined>(undefined)
const mocks = vi.hoisted(() => ({
  draftSequence: 0,
  upload: Symbol('upload'),
  uploader: undefined as undefined | ((files: FileList, schema: unknown) => Promise<unknown>),
  placeholder: undefined as PlaceHolderFeatureConfig | undefined,
  events: undefined as EditorProps['handleDOMEvents'],
  handlePaste: undefined as EditorProps['handlePaste'],
  ariaPlaceholder: undefined as string | undefined,
  use: vi.fn(),
  updated: vi.fn(),
  action: vi.fn(),
}))
vi.mock('@/pages/ai-agent/useContext/useStore', () => ({
  default: function useAgentStoreMock() {
    return {
      activeChat: { SessionID: useContext(SessionContext) },
    }
  },
}))
vi.mock('@/pages/ai-agent/utils', () => ({ createActiveChatSessionId: () => `draft-${++mocks.draftSequence}` }))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string) => {
      if (key === 'AIMilkdownInput.placeholder') return zh.AIMilkdownInput.placeholder
      return key
    },
  }),
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
vi.mock('lottie-web', () => ({ default: vi.fn() }))
vi.mock('@milkdown/react', () => ({
  Milkdown: () => null,
  useEditor: (create: (root: HTMLElement) => unknown) => {
    useMemo(() => create(document.createElement('div')), [])
    return { get: () => undefined, loading: false }
  },
}))
vi.mock('@prosemirror-adapter/react', () => ({
  useNodeViewFactory: () => vi.fn(),
  usePluginViewFactory: () => vi.fn(),
}))
vi.mock('@milkdown/kit/plugin/upload', () => ({ upload: mocks.upload, uploadConfig: { key: 'upload' } }))
vi.mock('@milkdown/kit/core', async (importOriginal) => ({
  ...(await importOriginal<typeof MilkdownCore>()),
  Editor: {
    make: () => {
      const editor = {
        status: EditorStatus.Created,
        action: mocks.action,
        config: (configure: (ctx: unknown) => void) => {
          configure({
            set: (
              key: unknown,
              value: {
                attributes?: Record<string, string>
                handlePaste?: EditorProps['handlePaste']
                handleDOMEvents?: EditorProps['handleDOMEvents']
              },
            ) => {
              if (key === editorViewOptionsCtx) {
                mocks.ariaPlaceholder = value.attributes?.['aria-placeholder']
                mocks.handlePaste = value.handlePaste
                mocks.events = value.handleDOMEvents
              }
            },
            get: () => ({ updated: mocks.updated }),
          })
          return editor
        },
        use: (plugins: unknown) => {
          mocks.use(plugins)
          if (Array.isArray(plugins) && (plugins.includes(mocks.upload) || plugins.includes(placeholderConfig))) {
            // 捕获组件交给 Milkdown 的插件配置。
            const configure = plugins.at(-1)
            configure({
              update: (
                key: unknown,
                update: (previous: object) => PlaceHolderFeatureConfig & { uploader: typeof mocks.uploader },
              ) => {
                const options = update({})
                if (key === placeholderConfig.key) mocks.placeholder = options
                else mocks.uploader = options.uploader
              },
            })()
          }
          return editor
        },
      }
      return editor
    },
  },
}))
vi.mock('../aiMilkdownMention/AIMilkdownMention', () => ({
  aiMentionFactory: {},
  AICustomMention: () => null,
  AIMilkdownMention: () => null,
}))
vi.mock('../aiCustomFile/AICustomFile', () => ({ AICustomFile: () => null }))
vi.mock('../aiCustomCode/AICustomCode', () => ({ AICustomCode: () => null }))
vi.mock('../aiMilkdownResourceReference/AICustomResourceReference', () => ({ AICustomResourceReference: () => null }))
vi.mock('../aiCodeBlock/AICodeBlock', () => ({ AICustomCodeRef: () => null }))

afterEach(() => {
  mocks.placeholder = undefined
  mocks.events = undefined
  mocks.handlePaste = undefined
  mocks.ariaPlaceholder = undefined
  mocks.use.mockClear()
  mocks.updated.mockClear()
  mocks.action.mockReset()
  vi.unstubAllGlobals()
})

it('为生产编辑器注册未知指令兜底', () => {
  render(<AIMilkdownInputBase chatDataStoreKey="aiChatDataStore" />)

  expect(mocks.use).toHaveBeenCalledWith(fallbackTextDirective)
})

it('图片保存后延迟到达的编辑通知读取最新路径，不重复通知或回退到 Blob', () => {
  const onUpdateContent = vi.fn()
  render(<AIMilkdownInputBase chatDataStoreKey="ai" onUpdateContent={onUpdateContent} />)
  const notify = mocks.updated.mock.calls[0][0]
  mocks.action.mockReturnValue('![image](/session/saved.png)')
  notify()
  notify({}, '![image](blob:first)')
  expect(onUpdateContent).toHaveBeenCalledExactlyOnceWith('![image](/session/saved.png)')
  mocks.action.mockReturnValue('')
  notify()
  expect(onUpdateContent).toHaveBeenLastCalledWith('')
})

it('占位提示在可编辑区外显示，删空拼音时不向段落插入不可编辑节点', () => {
  const { container } = render(<AIMilkdownInputBase chatDataStoreKey="aiChatDataStore" />)
  expect(mocks.placeholder).toEqual({ mode: 'doc', text: '' })
  const placeholder = container.querySelector('[aria-hidden="true"]')!
  const expectedParts = ['向我提问', '@', '使用技能、工具、文件和知识库，', '/', '选择模式']
  expect(Array.from(placeholder.children, (segment) => segment.textContent)).toEqual(expectedParts)
  expect(placeholder).toHaveAttribute('aria-hidden', 'true')
  expect(mocks.ariaPlaceholder).toBe(expectedParts.join(' '))
})

it('只读时仍注册占位插件并设置相同的 aria-placeholder', () => {
  const { container } = render(<AIMilkdownInputBase chatDataStoreKey="aiChatDataStore" readonly />)
  expect(mocks.placeholder?.mode).toBe('doc')
  expect(container.querySelector('[aria-hidden="true"]')).toBeNull()
  expect(mocks.ariaPlaceholder).toBe(zh.AIMilkdownInput.placeholder)
})

it('欢迎页输入框挂载后就返回预分配的会话 ID', () => {
  const ref = createRef<AIMilkdownInputRef>()
  const element = (id: string) => (
    <SessionContext.Provider value={id}>
      <AIMilkdownInputBase chatDataStoreKey="aiChatDataStore" ref={ref} />
    </SessionContext.Provider>
  )
  const view = render(element('welcome-one'))
  expect(ref.current?.getSessionId()).toBe('welcome-one')
  view.rerender(element('welcome-two'))
  expect(ref.current?.getSessionId()).toBe('welcome-two')
})

it('reuses the image fallback ID and immediately follows active session changes', async () => {
  mocks.draftSequence = 0
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:test-image'
    },
  )
  const ref = createRef<AIMilkdownInputRef>()
  const element = (id?: string) => (
    <SessionContext.Provider value={id}>
      <AIMilkdownInputBase chatDataStoreKey="aiChatDataStore" ref={ref} />
    </SessionContext.Provider>
  )
  const result = render(element())
  const file = new File(['image'], 'image.png', { type: 'image/png' })
  const schema = { nodes: { image: { create: vi.fn((attrs) => ({ attrs })) } } }
  const upload = async () => {
    await act(async () => mocks.uploader!([file] as unknown as FileList, schema))
    return ref.current!.getSessionId()
  }
  expect(await upload()).toBe('draft-1')
  expect(schema.nodes.image.create).toHaveBeenCalledWith({
    src: 'blob:test-image',
    alt: 'image.png',
    title: 'ai-attachment',
  })
  expect(await upload()).toBe('draft-1')
  result.rerender(element('history'))
  expect(ref.current!.getSessionId()).toBe('history')
  expect(await upload()).toBe('history')
  result.rerender(element('welcome-next'))
  expect(ref.current!.getSessionId()).toBe('welcome-next')
  expect(await upload()).toBe('welcome-next')
  result.rerender(element())
  expect(ref.current!.getSessionId()).toBe('')
  expect(await upload()).toBe('draft-2')
})

describe('图片粘贴', () => {
  const schema = new Schema({
    nodes: {
      doc: { content: 'paragraph+' },
      paragraph: { content: 'inline*', toDOM: () => ['p', 0] },
      text: { group: 'inline' },
      image: {
        group: 'inline',
        inline: true,
        attrs: { src: {}, alt: {}, title: {} },
        toDOM: (node) => ['img', node.attrs],
      },
    },
  })
  const image = new File(['image'], 'image.png', { type: 'image/png' })
  const createObjectURL = vi.fn()
  let view: EditorView
  const paste = (files: File[], slice = Slice.empty) => {
    const event = {
      clipboardData: { files, getData: () => '<img src="file:///tmp.png">' },
    } as unknown as ClipboardEvent
    return mocks.handlePaste!(view, event, slice)
  }

  beforeEach(() => {
    createObjectURL.mockReset()
    vi.mocked(yakitNotify).mockClear()
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = createObjectURL
      },
    )
    render(<AIMilkdownInputBase chatDataStoreKey="aiChatDataStore" />)
    view = new EditorView(null, { state: EditorState.create({ schema }) })
  })

  afterEach(() => view.destroy())

  it('删除后再次粘贴带临时 HTML 地址的图片时同步插入新的文件节点', () => {
    createObjectURL.mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second')
    for (const src of ['blob:first', 'blob:second']) {
      expect(paste([image])).toBe(true)
      expect(view.state.doc.nodeAt(1)?.attrs).toMatchObject({ src, title: 'ai-attachment' })
      expect(view.state.selection.from).toBe(2)
      view.dispatch(view.state.tr.delete(1, 2))
    }
  })

  it.each([
    { name: '只读编辑器', files: [image], readonly: true },
    { name: '没有文件', files: [] },
    { name: '只有非图片文件', files: [new File(['abc'], 'a.txt', { type: 'text/plain' })] },
    { name: '图片和正文混合', files: [image], slice: new Slice(Fragment.from(schema.text('正文')), 0, 0) },
  ])('$name 时不接管粘贴', ({ files, readonly, slice }) => {
    if (readonly) view.setProps({ editable: () => false })
    const dispatch = vi.spyOn(view, 'dispatch')
    expect(paste(files, slice)).toBe(false)
    expect(dispatch).not.toHaveBeenCalled()
    expect(createObjectURL).not.toHaveBeenCalled()
    expect(yakitNotify).not.toHaveBeenCalled()
  })

  it.each([
    {
      name: '单张超过 1M',
      files: [new File([new Uint8Array(1024 * 1024 + 1)], 'large.png', { type: 'image/png' })],
      level: 'error',
      message: '图片大小不能超过1M',
    },
    {
      name: '超过单批附件上限',
      files: Array.from({ length: MAX_ATTACHMENTS_PER_BATCH + 1 }, () => image),
      level: 'warning',
      message: 'AIAddMaterialsPopover.attachmentLimitExceeded',
    },
  ])('$name 时提示并拦截粘贴，避免回退到临时 HTML 图片', ({ files, level, message }) => {
    const dispatch = vi.spyOn(view, 'dispatch')
    expect(paste(files)).toBe(true)
    expect(yakitNotify).toHaveBeenCalledExactlyOnceWith(level, message)
    expect(dispatch).not.toHaveBeenCalled()
    expect(createObjectURL).not.toHaveBeenCalled()
  })
})

it('退格删空拼音后焦点落到页面时恢复输入，切到其他控件时不抢焦点', async () => {
  render(<AIMilkdownInputBase chatDataStoreKey="aiChatDataStore" />)
  const { getByRole } = render(
    <>
      <div tabIndex={0} role="textbox" />
      <button>其他控件</button>
    </>,
  )
  const dom = getByRole('textbox')
  const button = getByRole('button')
  const view = {
    dom,
    hasFocus: () => dom === document.activeElement,
    focus: vi.fn(() => dom.focus()),
  } as unknown as EditorView
  const finish = async (backspace: boolean, next?: HTMLElement) => {
    dom.focus()
    if (backspace) {
      mocks.events!.keydown!(
        view,
        new KeyboardEvent('keydown', { key: 'Process', code: 'Backspace', isComposing: true }),
      )
    }
    mocks.events!.compositionend!(view, new CompositionEvent('compositionend', { data: '' }))
    dom.blur()
    next?.focus()
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  const windowFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  try {
    await finish(true)
    expect(dom).toHaveFocus()
    await finish(true, button)
    expect(button).toHaveFocus()
    await finish(false)
    expect(dom).not.toHaveFocus()
    windowFocus.mockReturnValue(false)
    await finish(true)
    expect(dom).not.toHaveFocus()
    expect(view.focus).toHaveBeenCalledTimes(1)
  } finally {
    windowFocus.mockRestore()
  }
})

it('编辑器仍有焦点但浏览器选区已丢失时恢复光标', async () => {
  render(<AIMilkdownInputBase chatDataStoreKey="aiChatDataStore" />)
  const dom = document.body.appendChild(document.createElement('div'))
  const view = { dom, hasFocus: () => true, focus: vi.fn() } as unknown as EditorView
  const selection = document.getSelection()!
  try {
    selection.removeAllRanges()
    mocks.events!.compositionend!(view, new CompositionEvent('compositionend'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(view.focus).toHaveBeenCalledTimes(1)
    selection.collapse(dom, 0)
    mocks.events!.compositionend!(view, new CompositionEvent('compositionend'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(view.focus).toHaveBeenCalledTimes(1)
  } finally {
    selection.removeAllRanges()
    dom.remove()
  }
})
