import { defaultValueCtx, Editor, editorViewCtx, rootCtx } from '@milkdown/kit/core'
import { clipboard } from '@milkdown/kit/plugin/clipboard'
import { history } from '@milkdown/kit/plugin/history'
import { commonmark } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import { redoNoScroll, undoNoScroll } from '@milkdown/kit/prose/history'
import { Slice } from '@milkdown/kit/prose/model'
import { AllSelection, TextSelection } from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import { getMarkdown } from '@milkdown/kit/utils'
import { afterEach, expect, it } from 'vitest'
import { inlineEditing } from '../inlineEditing'

let editor: Editor
let view: EditorView
const url = 'https://old.example.invalid:8080/api/v1?id=123#section'

async function openEditor(markdown: string) {
  editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, document.createElement('div'))
      ctx.set(defaultValueCtx, markdown)
    })
    .use(commonmark)
    .use(gfm)
    .use(history)
    .use(clipboard)
    .use(inlineEditing)
    .create()
  view = editor.ctx.get(editorViewCtx)
}

afterEach(async () => {
  await editor?.destroy()
})

function replace(original: string, replacement: string) {
  const from = view.state.doc.textContent.indexOf(original) + 1
  expect(from).toBeGreaterThan(0)
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, from + original.length)))
  view.dispatch(view.state.tr.insertText(replacement))
}

function copy() {
  const slice = new AllSelection(view.state.doc).content()
  return view.someProp('clipboardTextSerializer', (serialize) => serialize(slice, view))?.trim()
}

const links = () => Array.from(view.dom.querySelectorAll('a'), (a) => a.getAttribute('href'))

it.each([
  ['https', 'http'],
  ['old', 'new'],
  ['8080', '9090'],
  [':8080', ''],
  ['v1', 'v2'],
  ['123', '456'],
  ['section', 'other'],
])('修改自动链接 %s 后复制和提交使用新目标，另一条链接不变', async (part, next) => {
  await openEditor('go ' + url + ' and ' + url)
  replace(part, next)
  const updated = url.replace(part, next)
  expect(links()).toEqual([updated, url])
  expect(copy()).toBe('go <' + updated + '> and <' + url + '>')
  expect(editor.action(getMarkdown()).trim()).toBe(copy())
})

it('编辑 www 自动链接时同步补全 http 目标，删除 www 前缀后清除链接', async () => {
  await openEditor('go www.old.example.invalid')
  expect(links()).toEqual(['http://www.old.example.invalid'])
  replace('old', 'new')
  expect(links()).toEqual(['http://www.new.example.invalid'])
  expect(view.dom.querySelector('a')?.textContent).toBe('www.new.example.invalid')
  replace('www.', '')
  expect(links()).toEqual([])
  expect(copy()).toBe('go new.example.invalid')
})

it('局部删除后只剩普通文字时清除链接，撤销重做同步恢复', async () => {
  await openEditor('go ' + url)
  replace(url.slice(0, -7), '')
  expect(copy()).toBe('go section')
  expect(links()).toEqual([])
  undoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual([url])
  redoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual([])
})

it('同一链接中插入空格或换行不保留原目标', async () => {
  await openEditor(url)
  const pos = 1 + url.indexOf('.')
  view.dispatch(view.state.tr.insertText(' ', pos))
  expect(links()).toEqual([])
  undoNoScroll(view.state, view.dispatch)
  view.dispatch(view.state.tr.split(pos))
  expect(links()).toEqual([])
  expect(copy()).not.toContain(url)
})

it('链接前后输入的普通文字不继承链接', async () => {
  await openEditor(url)
  view.dispatch(view.state.tr.insertText('尾', 1 + url.length))
  view.dispatch(view.state.tr.insertText('首', 1))
  expect(view.dom.querySelector('a')?.textContent).toBe(url)
  expect(links()).toEqual([url])
})

it('保留自定义链接，跨链接替换的文字不继承第一个地址', async () => {
  await openEditor('[one alpha](https://one.invalid) and [two beta](https://two.invalid)')
  replace('alpha', 'omega')
  expect(links()).toEqual(['https://one.invalid', 'https://two.invalid'])
  replace('one omega and two be', 'X')
  expect(copy()).toBe('X[ta](https://two.invalid)')
  undoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual(['https://one.invalid', 'https://two.invalid'])
})

it('逐字替换行内代码末尾时保留格式，移动光标后可正常退出', async () => {
  await openEditor('text `inline old`')
  replace('old', 'n')
  view.dispatch(view.state.tr.insertText('e'))
  view.dispatch(view.state.tr.insertText('w'))
  expect(copy()).toBe('text `inline new`')
  view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
  view.dispatch(view.state.tr.insertText('!'))
  expect(copy()).toBe('text `inline new`!')
})

it.each([
  ['strong', '**`old`**'],
  ['link', '[`old`](https://example.invalid)'],
])('替换嵌套在 %s 中的行内代码后，继续输入仍保留两种格式', async (outer, markdown) => {
  await openEditor('text ' + markdown)
  replace('old', 'n')
  expect(view.state.storedMarks?.map((mark) => mark.type.name)).toEqual(expect.arrayContaining(['inlineCode', outer]))
  view.dispatch(view.state.tr.insertText('e'))
  view.dispatch(view.state.tr.insertText('w'))
  expect(view.dom.querySelector('code')?.textContent).toBe('new')
  expect(copy()).toBe('text ' + markdown.replace('old', 'new'))
})

it('逐字替换锚点时后续字符仍属于更新后的链接', async () => {
  await openEditor('go ' + url)
  replace('section', 'n')
  view.dispatch(view.state.tr.insertText('e'))
  view.dispatch(view.state.tr.insertText('w'))
  const expected = url.replace('section', 'new')
  expect(links()).toEqual([expected])
  expect(copy()).toBe('go <' + expected + '>')
  undoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual([url])
  redoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual([expected])
})

it('删除整个链接后输入的文字不带旧目标', async () => {
  await openEditor('go ' + url)
  replace(url, '')
  view.dispatch(view.state.tr.insertText('plain text'))
  expect(links()).toEqual([])
})

it('粘贴 HTML 链接后修改地址保留加粗，复制结果可用作草稿', async () => {
  await openEditor('')
  const html = '<p>go <strong><a href="' + url + '">' + url + '</a></strong></p>'
  const event = { clipboardData: { getData: (type: string) => (type === 'text/html' ? html : '') } } as ClipboardEvent
  expect(view.someProp('handlePaste', (paste) => paste(view, event, Slice.empty))).toBe(true)
  replace('old', 'new')
  const updated = url.replace('old', 'new')
  expect(links()).toEqual([updated])
  const draft = editor.action(getMarkdown())
  expect(draft.trim()).toBe(copy())
  await editor.destroy()
  await openEditor(draft)
  expect(links()).toEqual([updated])
  expect(view.dom.querySelector('strong')?.textContent).toBe(updated)
})

it('从链接尾部继续输入路径，空格后的文本不属于链接', async () => {
  await openEditor('go https://example.invalid')
  view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
  for (const char of '/api text') view.dispatch(view.state.tr.insertText(char))
  expect(copy()).toBe('go <https://example.invalid/api> text')
})

it('在自动链接中间粘贴自定义链接，保留粘贴内容的独立地址', async () => {
  await openEditor('go ' + url)
  const pos = 1 + view.state.doc.textContent.indexOf('old')
  const { schema, tr } = view.state
  const custom = schema.marks.link.create({ href: 'https://custom.invalid' })
  view.dispatch(tr.replaceWith(pos, pos + 3, schema.text('custom', [custom])))
  expect(links()).toEqual(['https://custom.invalid'])
})

it('同一次编辑改变两个链接，位置变化不影响后一个链接', async () => {
  await openEditor(url + ' and ' + url)
  const first = 1 + url.indexOf('old')
  const second = first + url.length + ' and '.length + 1
  view.dispatch(view.state.tr.insertText('abcd', first, first + 3).insertText('x', second, second + 3))
  expect(links()).toEqual([url.replace('old', 'abcd'), url.replace('old', 'x')])
})
