import { Editor, defaultValueCtx, editorViewCtx, parserCtx, rootCtx } from '@milkdown/kit/core'
import type { Node as ProseMirrorNode } from '@milkdown/kit/prose/model'
import { TextSelection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { commonmark } from '@milkdown/kit/preset/commonmark'
import { $remark, callCommand, getMarkdown } from '@milkdown/kit/utils'
import { gfm } from '@milkdown/kit/preset/gfm'
import directive from 'remark-directive'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  aiMentionCommand,
  aiMentionCustomId,
  aiMentionCustomPlugin,
  aiMentionsCommand,
} from '../aiMilkdownMention/aiMentionPlugin'
import { aiResourceReferenceCustomPlugin } from '../aiMilkdownResourceReference/aiResourceReferencePlugin'
import { aiCodeBlockCustomPlugin } from '../aiCodeBlock/aiCustomCodeBlockPlugin'
import { fallbackTextDirective } from '../fallbackTextDirective'
import { fallbackContainerDirectivePlugin } from '@/components/MilkdownEditor/utils/fallback-container-directive'

let editor: Editor | undefined

const zeroDomRect = () => ({
  x: 0,
  y: 0,
  top: 0,
  left: 0,
  bottom: 0,
  right: 0,
  width: 0,
  height: 0,
  toJSON: () => ({}),
})
const emptyClientRects = () => ({
  length: 0,
  item: () => null,
  [Symbol.iterator]: function* empty() {},
})

beforeEach(() => {
  for (const prototype of [Text.prototype, Range.prototype, Element.prototype]) {
    const target = prototype as {
      getClientRects?: () => ReturnType<typeof emptyClientRects>
      getBoundingClientRect?: () => ReturnType<typeof zeroDomRect>
    }
    if (typeof target.getClientRects !== 'function') target.getClientRects = emptyClientRects
    if (typeof target.getBoundingClientRect !== 'function') target.getBoundingClientRect = zeroDomRect
  }
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true })
})

afterEach(async () => {
  try {
    await editor?.destroy()
    await vi.runAllTimersAsync()
  } finally {
    editor = undefined
    vi.useRealTimers()
  }
})

const createDirectiveEditor = (value: string, registerContainer = false) =>
  Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, document.createElement('div'))
      ctx.set(defaultValueCtx, value)
    })
    .use($remark('test-directive', () => directive))
    .use(fallbackTextDirective)
    .use(commonmark)
    .use(gfm)
    .use(aiMentionCustomPlugin())
    .use(aiResourceReferenceCustomPlugin())
    .use(aiCodeBlockCustomPlugin())
    .use(registerContainer ? fallbackContainerDirectivePlugin() : [])
    .create()

it('保留未知指令原文，同时解析已支持的引用和 Markdown', async () => {
  const prompt =
    '打开 x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility，检查 <App>_Toggle，' +
    ':other[值]{key="value"}，**加粗**，' +
    ':mention[技能]{mentionId="1" mentionType="forge" mentionName="技能"}，' +
    ':risk[#7]{ids="7" displayText="#7" isSummary="false"}，' +
    ':httpFlow[#9]{ids="9" displayText="#9" isSummary="false"}'
  editor = await createDirectiveEditor(prompt)
  const checkDocument = () => {
    const view = editor!.action((ctx) => ctx.get(editorViewCtx))
    const doc = view.state.doc
    expect(doc.textContent).toBe(
      '打开 x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility，检查 _Toggle，' +
        ':other[值]{key="value"}，加粗，技能，#7，#9',
    )
    expect(view.dom.textContent).toContain('<App>_Toggle')
    const names: string[] = []
    const references: { type: string; ids: string[] }[] = []
    let bold = false
    doc.descendants((node) => {
      names.push(node.type.name)
      if (node.text === '加粗') bold = node.marks.some((mark) => mark.type.name === 'strong')
      if (node.type.name === 'ai-resource-reference-custom') {
        references.push({ type: node.attrs.type, ids: node.attrs.ids })
      }
    })
    expect(names).toContain('ai-mention-custom')
    expect(references).toEqual([
      { type: 'risk', ids: ['7'] },
      { type: 'http', ids: ['9'] },
    ])
    expect(bold).toBe(true)
  }
  checkDocument()
  const markdown = editor.action(getMarkdown())
  await editor.destroy()
  editor = await createDirectiveEditor(markdown)
  checkDocument()
})

it.each(['::foo[bar]', '::foo', ':::tip\n正文\n:::', ':::tip[标题]{#test}\n**正文**\n\n- 条目\n:::'])(
  '保留未知块级指令 %s 并支持草稿恢复和粘贴解析',
  async (value) => {
    editor = await createDirectiveEditor(`前文\n\n${value}\n\n**后文**`)
    const checkDocument = () => {
      const doc = editor!.action((ctx) => ctx.get(editorViewCtx).state.doc)
      expect(doc.textBetween(0, doc.content.size, '\n', '\n')).toContain(value)
      expect(doc.textContent).toContain('前文')
      expect(doc.textContent).toContain('后文')
      let bold = false
      doc.descendants((node) => {
        if (node.text === '后文') bold = node.marks.some((mark) => mark.type.name === 'strong')
      })
      expect(bold).toBe(true)
      const parsed = editor!.action((ctx) => ctx.get(parserCtx)(value))
      expect(parsed.textBetween(0, parsed.content.size, '\n', '\n')).toBe(value)
    }
    checkDocument()
    const markdown = editor.action(getMarkdown())
    await editor.destroy()
    editor = await createDirectiveEditor(markdown)
    checkDocument()
  },
)

it.each([
  '- 第一项\n- 第二项',
  '# 标题\n\n1. 第一项\n2. 第二项',
  '- :::tip\n  正\uFEFF文\n    保留缩进\n  :::',
  ':unknown[正\uFEFF文]',
])('带 BOM 的 Markdown 解析和草稿恢复与原文一致', async (markdown) => {
  editor = await createDirectiveEditor('')
  const expected = editor.action((ctx) => ctx.get(parserCtx)(markdown).toJSON())
  const pasted = editor.action((ctx) => ctx.get(parserCtx)(`\uFEFF${markdown}`))
  expect(pasted.toJSON()).toEqual(expected)

  await editor.destroy()
  editor = await createDirectiveEditor(`\uFEFF${markdown}`)
  expect(editor.action((ctx) => ctx.get(editorViewCtx).state.doc.toJSON())).toEqual(expected)
  const saved = editor.action(getMarkdown())
  await editor.destroy()
  editor = await createDirectiveEditor(saved)
  expect(editor.action((ctx) => ctx.get(editorViewCtx).state.doc.toJSON())).toEqual(expected)
})

it.each([
  {
    markdown: ':::tip\n> 原文引用\n:::',
    depth: 0,
    text: ':::tip\n> 原文引用\n:::',
  },
  {
    markdown: '> :::tip\n> 正文\n> > 原文引用\n> :::',
    depth: 1,
    text: ':::tip\n正文\n> 原文引用\n:::',
  },
  {
    markdown: '> > :::tip\n> > 正文\n> > > 原文引用\n> > :::',
    depth: 2,
    text: ':::tip\n正文\n> 原文引用\n:::',
  },
  {
    markdown: '>> :::tip\r\n>>\r\n>>   缩进\r\n>> :::',
    depth: 2,
    text: ':::tip\n\n  缩进\n:::',
  },
])('未知指令在粘贴解析和草稿恢复后保留引用层级与原文', async ({ markdown, depth, text }) => {
  const checkDocument = (doc: ProseMirrorNode) => {
    let node = doc.firstChild
    for (let index = 0; index < depth; index++) {
      expect(node?.type.name).toBe('blockquote')
      expect(node?.childCount).toBe(1)
      node = node?.firstChild ?? null
    }
    expect(node?.type.name).toBe('paragraph')
    expect(node?.textBetween(0, node.content.size, '\n', '\n')).toBe(text)
  }

  editor = await createDirectiveEditor(markdown)
  checkDocument(editor.action((ctx) => ctx.get(editorViewCtx).state.doc))
  checkDocument(editor.action((ctx) => ctx.get(parserCtx)(markdown)))
  const saved = editor.action(getMarkdown())
  await editor.destroy()
  editor = await createDirectiveEditor(saved)
  checkDocument(editor.action((ctx) => ctx.get(editorViewCtx).state.doc))
})

it('列表内引用块中的未知指令不保留列表缩进或引用前缀', async () => {
  const markdown = '-   > :::tip\n    > 正文\n    > :::'
  const checkDocument = (doc: ProseMirrorNode) => {
    const list = doc.firstChild
    const quote = list?.firstChild?.firstChild
    expect(list?.type.name).toBe('bullet_list')
    expect(quote?.type.name).toBe('blockquote')
    expect(quote?.textBetween(0, quote.content.size, '\n', '\n')).toBe(':::tip\n正文\n:::')
  }

  editor = await createDirectiveEditor(markdown)
  checkDocument(editor.action((ctx) => ctx.get(parserCtx)(markdown)))
  checkDocument(editor.action((ctx) => ctx.get(editorViewCtx).state.doc))
  const saved = editor.action(getMarkdown())
  await editor.destroy()
  editor = await createDirectiveEditor(saved)
  checkDocument(editor.action((ctx) => ctx.get(editorViewCtx).state.doc))
})

it.each([
  { markdown: '- :::tip\n  正文\n    缩进\n  :::', text: ':::tip\n正文\n  缩进\n:::' },
  { markdown: '1. :::tip\n   正文\n   :::', text: ':::tip\n正文\n:::' },
  { markdown: '> - :::tip\n>   正文\n>   :::', text: ':::tip\n正文\n:::' },
  { markdown: '>  - :::tip\n>    正文\n>    :::', text: ':::tip\n正文\n:::' },
  { markdown: '- - :::tip\n    正文\n    :::', text: ':::tip\n正文\n:::' },
  { markdown: '-\t:::tip\n\t正文\n\t:::', text: ':::tip\n正文\n:::' },
  { markdown: '- :::tip\n\t正文\n  :::', text: ':::tip\n  正文\n:::' },
  { markdown: '-   \n  :::tip\n  正文\n  :::', text: ':::tip\n正文\n:::' },
  { markdown: '- :unknown[正文\r\n  续行]', text: ':unknown[正文\n续行]' },
])('列表中的未知指令去除结构缩进并保留正文', async ({ markdown, text }) => {
  const checkDocument = (doc: ProseMirrorNode) => {
    const paragraphs: ProseMirrorNode[] = []
    doc.descendants((node) => {
      if (node.type.name === 'paragraph' && node.textContent) paragraphs.push(node)
    })
    expect(paragraphs).toHaveLength(1)
    expect(paragraphs[0].textBetween(0, paragraphs[0].content.size, '\n', '\n')).toBe(text)
  }

  editor = await createDirectiveEditor(markdown)
  checkDocument(editor.action((ctx) => ctx.get(parserCtx)(markdown)))
  checkDocument(editor.action((ctx) => ctx.get(editorViewCtx).state.doc))
  const saved = editor.action(getMarkdown())
  await editor.destroy()
  editor = await createDirectiveEditor(saved)
  checkDocument(editor.action((ctx) => ctx.get(editorViewCtx).state.doc))
})

it('嵌套引用的懒续行保留正文中的引用符', async () => {
  const markdown = '> > :unknown[正文\n    > 续行]'
  const checkDocument = (doc: ProseMirrorNode) => {
    expect(doc.textContent).toContain('> 续行]')
  }
  editor = await createDirectiveEditor(markdown)
  checkDocument(editor.action((ctx) => ctx.get(parserCtx)(markdown)))
  checkDocument(editor.action((ctx) => ctx.get(editorViewCtx).state.doc))
  const saved = editor.action(getMarkdown())
  await editor.destroy()
  editor = await createDirectiveEditor(saved)
  checkDocument(editor.action((ctx) => ctx.get(editorViewCtx).state.doc))
})

it('引用块中的多行内联指令不混入引用前缀', async () => {
  const markdown = '> :unknown[正文\n> 续行]'
  const checkDocument = (doc: ProseMirrorNode) => {
    expect(doc.firstChild?.type.name).toBe('blockquote')
    expect(doc.firstChild?.textContent).toBe(':unknown[正文\n续行]')
  }

  editor = await createDirectiveEditor(markdown)
  checkDocument(editor.action((ctx) => ctx.get(parserCtx)(markdown)))
  checkDocument(editor.action((ctx) => ctx.get(editorViewCtx).state.doc))
  const saved = editor.action(getMarkdown())
  await editor.destroy()
  editor = await createDirectiveEditor(saved)
  checkDocument(editor.action((ctx) => ctx.get(editorViewCtx).state.doc))
})

it('已注册的容器指令仍由其解析器处理', async () => {
  editor = await createDirectiveEditor(':::tip\n正文\n:::', true)

  expect(editor.action((ctx) => ctx.get(editorViewCtx).state.doc.textContent)).toBe('正文')
})

it('多选插入后仍留在后文前面的空格，不会和后文粘在一起', async () => {
  const root = document.createElement('div')
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, '请用 @ab后文')
    })
    .use(commonmark)
    .use(aiMentionCustomPlugin())
    .create()

  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx)
    const text = view.state.doc.textContent
    const cursor = 1 + text.indexOf('@ab') + '@ab'.length
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, cursor)))
  })
  editor.action(
    callCommand(aiMentionsCommand.key, [
      { mentionType: 'forge', mentionId: '1', mentionName: '技能', name: 'skill-a' },
    ]),
  )

  const view = editor.action((ctx) => ctx.get(editorViewCtx))
  const inline: unknown[] = []
  view.state.doc.firstChild?.forEach((node) => {
    inline.push(node.type.name === aiMentionCustomId ? ['mention', node.attrs.mentionName] : ['text', node.text])
  })
  expect(inline).toEqual([
    ['text', '请用 '],
    ['mention', '技能'],
    ['text', ' 后文'],
  ])
})

it('多选插入删掉 @query，每条 mention 后跟一个空格，光标停在末尾', async () => {
  const root = document.createElement('div')
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, '前文 @ab')
    })
    .use(commonmark)
    .use(aiMentionCustomPlugin())
    .create()

  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx)
    const end = view.state.doc.content.size - 1
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)))
  })
  editor.action(
    callCommand(aiMentionsCommand.key, [
      { mentionType: 'forge', mentionId: '1', mentionName: '甲', name: 'skill-a' },
      { mentionType: 'tool', mentionId: '2', mentionName: '乙', name: 'tool-b' },
    ]),
  )

  const view = editor.action((ctx) => ctx.get(editorViewCtx))
  const inline: unknown[] = []
  view.state.doc.firstChild?.forEach((node) => {
    if (node.type.name === aiMentionCustomId) {
      inline.push(['mention', node.attrs.mentionId, node.attrs.mentionName, node.attrs.name])
      return
    }
    inline.push(['text', node.text])
  })
  expect(inline).toEqual([
    ['text', '前文 '],
    ['mention', '1', '甲', 'skill-a'],
    ['text', ' '],
    ['mention', '2', '乙', 'tool-b'],
    ['text', ' '],
  ])
  expect(view.state.doc.textContent).not.toContain('@ab')
  expect(view.state.selection.empty).toBe(true)
  expect(view.state.selection.from).toBe(view.state.doc.content.size - 1)
})

const collectInline = (view: EditorView) => {
  const inline: unknown[] = []
  view.state.doc.firstChild?.forEach((node) => {
    inline.push(node.type.name === aiMentionCustomId ? ['mention', node.attrs.mentionName] : ['text', node.text])
  })
  return inline
}

it('单选替换 @query 时在 mention 后补空格', async () => {
  const root = document.createElement('div')
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, '@ab后文')
    })
    .use(commonmark)
    .use(aiMentionCustomPlugin())
    .create()

  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx)
    const text = view.state.doc.textContent
    const cursor = 1 + text.indexOf('@ab') + '@ab'.length
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, cursor)))
  })
  editor.action(callCommand(aiMentionCommand.key, { mentionType: 'forge', mentionId: '1', mentionName: '技能' }))

  const view = editor.action((ctx) => ctx.get(editorViewCtx))
  expect(collectInline(view)).toEqual([
    ['mention', '技能'],
    ['text', ' 后文'],
  ])
})

it('资料栏插入（无 @query）不补空格，避免删 chip 后残留', async () => {
  const root = document.createElement('div')
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root)
      ctx.set(defaultValueCtx, '正文')
    })
    .use(commonmark)
    .use(aiMentionCustomPlugin())
    .create()

  editor.action((ctx) => {
    const view = ctx.get(editorViewCtx)
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)))
  })
  editor.action(callCommand(aiMentionCommand.key, { mentionType: 'forge', mentionId: '2', mentionName: '正文技能' }))

  const view = editor.action((ctx) => ctx.get(editorViewCtx))
  expect(collectInline(view)).toEqual([
    ['mention', '正文技能'],
    ['text', '正文'],
  ])
})
