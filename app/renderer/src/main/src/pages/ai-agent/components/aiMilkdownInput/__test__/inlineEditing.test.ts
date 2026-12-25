import { defaultValueCtx, Editor, editorViewCtx, rootCtx } from '@milkdown/kit/core'
import { clipboard } from '@milkdown/kit/plugin/clipboard'
import { history } from '@milkdown/kit/plugin/history'
import { commonmark } from '@milkdown/kit/preset/commonmark'
import { gfm } from '@milkdown/kit/preset/gfm'
import { closeHistory, redoNoScroll, undoNoScroll } from '@milkdown/kit/prose/history'
import { Slice } from '@milkdown/kit/prose/model'
import { AllSelection, Plugin, TextSelection } from '@milkdown/kit/prose/state'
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

function expectMarkdown(markdown: string) {
  expect(copy()).toBe(markdown)
  expect(editor.action(getMarkdown()).trim()).toBe(markdown)
}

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

it('修改自动邮箱链接后同步更新收件人，地址失效时移除链接', async () => {
  await openEditor('mail old@x.com')
  expect(links()).toEqual(['mailto:old@x.com'])
  replace('old', 'new+tag')
  expect(links()).toEqual(['mailto:new+tag@x.com'])
  expectMarkdown('mail <new+tag@x.com>')
  replace('x.com', 'example.org')
  expect(links()).toEqual(['mailto:new+tag@example.org'])
  expectMarkdown('mail <new+tag@example.org>')
  view.dispatch(closeHistory(view.state.tr))
  replace('@', ' ')
  expect(links()).toEqual([])
  expectMarkdown('mail new+tag example.org')
  undoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual(['mailto:new+tag@example.org'])
  expectMarkdown('mail <new+tag@example.org>')
  redoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual([])
  expectMarkdown('mail new+tag example.org')
})

it('邮箱末尾的问号不作为网页查询参数，域名失效后移除链接', async () => {
  await openEditor('mail old@x.com')
  view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
  view.dispatch(view.state.tr.insertText('?'))
  expectMarkdown('mail <old@x.com>?')
  replace('.com', '')
  expect(links()).toEqual([])
  expect(copy()).toBe('mail old@x?')
  expect(editor.action(getMarkdown()).trim()).toBe('mail old\\@x?')
})

it.each(['?', '.', ','])('编辑邮箱末尾后紧接输入 %s，标点留在链接外', async (punctuation) => {
  await openEditor('mail old@x.com')
  replace('x.com', 'example.org')
  expect(view.state.storedMarks?.some((mark) => mark.type.name === 'link')).toBe(true)
  view.dispatch(view.state.tr.insertText(punctuation))
  expect(links()).toEqual(['mailto:old@example.org'])
  expect(view.dom.querySelector('a')?.textContent).toBe('old@example.org')
  expectMarkdown('mail <old@example.org>' + punctuation)
  view.dispatch(view.state.tr.insertText('next'))
  expect(links()).toEqual(['mailto:old@example.org'])
  expectMarkdown('mail <old@example.org>' + punctuation + 'next')
})

it('编辑邮箱域名末尾后仍可逐字续写有效地址', async () => {
  await openEditor('mail old@x.com')
  replace('com', 'o')
  view.dispatch(view.state.tr.insertText('r'))
  view.dispatch(view.state.tr.insertText('g'))
  expect(links()).toEqual(['mailto:old@x.org'])
  expectMarkdown('mail <old@x.org>')
})

it.each(['mailto:', 'MAILTO:', 'MailTo:'])('显式 %s 自动链接更新地址并保留协议大小写', async (scheme) => {
  await openEditor('mail <' + scheme + 'old@x.com>')
  replace('old', 'new')
  expect(links()).toEqual([scheme + 'new@x.com'])
  expectMarkdown('mail <' + scheme + 'new@x.com>')
})

it('编辑自定义邮箱链接的文字时保留指定的收件人', async () => {
  await openEditor('mail [alias@x.com](mailto:owner@x.com)')
  replace('alias', 'other')
  expect(links()).toEqual(['mailto:owner@x.com'])
  expectMarkdown('mail [other@x.com](mailto:owner@x.com)')
})

it('局部删除后只剩普通文字时清除链接，撤销重做同步恢复', async () => {
  await openEditor('go ' + url)
  replace(url.slice(0, -7), '')
  expect(copy()).toBe('go section')
  expect(links()).toEqual([])
  undoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual([url])
  expectMarkdown('go <' + url + '>')
  redoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual([])
  expectMarkdown('go section')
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
  view.dispatch(closeHistory(view.state.tr))
  replace('one omega and two be', 'X')
  expect(copy()).toBe('X[ta](https://two.invalid)')
  undoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual(['https://one.invalid', 'https://two.invalid'])
  expectMarkdown('[one omega](https://one.invalid) and [two beta](https://two.invalid)')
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

it.each(['strong', 'link'])('跨越 %s 拆分的文本替换代码末尾，后续输入仍保留行内代码', async (outer) => {
  await openEditor('text `inline old`')
  const { schema, tr, doc } = view.state
  const end = 1 + doc.textContent.length
  const mark = schema.marks[outer].create(outer === 'link' ? { href: 'https://example.invalid' } : undefined)
  view.dispatch(tr.addMark(end - 2, end, mark))
  expect(view.state.doc.firstChild?.childCount).toBe(3)
  replace('old', 'n')
  view.dispatch(view.state.tr.insertText('ew'))
  expectMarkdown('text `inline new`')
})

it('跨越行内代码和普通文字替换时不扩展代码格式', async () => {
  await openEditor('text `old` plain `end`')
  replace('old plain end', 'new')
  expectMarkdown('text new')
})

it('同一事务中前一步修改了文本长度，最后替换代码末尾仍保留格式', async () => {
  await openEditor('text `inline old`')
  const tr = view.state.tr.insertText('prefix ', 1)
  const from = tr.doc.textContent.indexOf('old') + 1
  tr.setSelection(TextSelection.create(tr.doc, from, from + 3))
  view.dispatch(tr.insertText('n'))
  view.dispatch(view.state.tr.insertText('ew'))
  expectMarkdown('prefix text `inline new`')
})

it('替换后同一事务再加粗，仍保留行内代码及后续输入格式', async () => {
  await openEditor('text `old`')
  const { doc, schema, tr } = view.state
  const from = doc.textContent.indexOf('old') + 1
  tr.setSelection(TextSelection.create(doc, from, from + 3))
  view.dispatch(tr.insertText('n').addMark(from, from + 1, schema.marks.strong.create()))
  view.dispatch(view.state.tr.insertText('ew'))
  expectMarkdown('text **`new`**')
})

it('替换文本被后续标记拆分后，每一段都保留行内代码', async () => {
  await openEditor('text `old`')
  const { doc, schema, tr } = view.state
  const from = doc.textContent.indexOf('old') + 1
  tr.setSelection(TextSelection.create(doc, from, from + 3))
  view.dispatch(tr.insertText('new').addMark(from, from + 1, schema.marks.strong.create()))
  expect(Array.from(view.dom.querySelectorAll('code'), (node) => node.textContent).join('')).toBe('new')
  expectMarkdown('text **`n`**`ew`')
})

it('其他插件追加仅修改标记的事务时，仍恢复替换文本的行内代码', async () => {
  await openEditor('text `inline old`')
  const markPrefix = new Plugin({
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((tx) => tx.docChanged)) return
      const strong = state.schema.marks.strong
      if (!state.doc.rangeHasMark(1, 5, strong)) return state.tr.addMark(1, 5, strong.create())
    },
  })
  view.updateState(view.state.reconfigure({ plugins: [markPrefix, ...view.state.plugins] }))
  replace('old', 'n')
  view.dispatch(view.state.tr.insertText('ew'))
  expectMarkdown('**text** `inline new`')
})

it('逐字替换锚点时后续字符仍属于更新后的链接', async () => {
  await openEditor('go ' + url)
  replace('section', 'n')
  view.dispatch(view.state.tr.insertText('e'))
  view.dispatch(view.state.tr.insertText('w'))
  const expected = url.replace('section', 'new')
  expect(links()).toEqual([expected])
  expectMarkdown('go <' + expected + '>')
  undoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual([url])
  expect(view.state.doc.textContent).toBe('go ' + url)
  expectMarkdown('go <' + url + '>')
  redoNoScroll(view.state, view.dispatch)
  expect(links()).toEqual([expected])
  expect(view.state.doc.textContent).toBe('go ' + expected)
  expectMarkdown('go <' + expected + '>')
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
