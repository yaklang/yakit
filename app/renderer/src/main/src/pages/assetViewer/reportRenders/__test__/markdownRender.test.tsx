import React from 'react'
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { invoke, notify, openSpecifiedFile } = vi.hoisted(() => {
  const invoke = vi.fn().mockResolvedValue(undefined)
  window.require = (() => ({ ipcRenderer: { invoke } })) as unknown as typeof window.require
  return { invoke, notify: vi.fn(), openSpecifiedFile: vi.fn().mockResolvedValue(undefined) }
})

vi.mock('@/services/electronBridge', () => ({ yakitShell: { openSpecifiedFile } }))
vi.mock('@uiw/react-md-editor', () => ({ default: { Markdown: () => null } }))
vi.mock('@streamdown/code', () => ({ code: undefined }))
vi.mock('@streamdown/mermaid', () => ({ mermaid: undefined }))
vi.mock('@streamdown/math', () => ({ math: undefined }))
vi.mock('@/hook/useTheme', () => ({ useTheme: () => ({ theme: 'light' }) }))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({ CopyComponents: () => null }))
vi.mock('@/utils/notification', () => ({ yakitNotify: notify }))
vi.mock('@/utils/clipboard', () => ({ setClipboardText: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))

import { setClipboardText } from '@/utils/clipboard'
import { StreamMarkdown } from '../markdownRender'

beforeEach(() => {
  invoke.mockReset().mockResolvedValue(undefined)
  openSpecifiedFile.mockReset().mockResolvedValue(undefined)
  notify.mockClear()
  vi.mocked(setClipboardText).mockClear()
})
afterEach(cleanup)

describe('StreamMarkdown table copy', () => {
  const table = '| URL | 说明 |\n| :--- | ---: |\n| `/tmp/a.md` | **文本** \\| [链接](https://example.com) |'

  it.each(['static', 'streaming'] as const)('copies only the selected table source in %s mode', async (mode) => {
    const content = ['前文', '| A |\n| --- |\n| 1 |', table, '后文'].join('\n\n')
    render(<StreamMarkdown content={content} mode={mode} />)
    fireEvent.click((await screen.findAllByTitle('Copy table'))[1])
    const source = await screen.findByText('AIMarkdown.source')
    expect(source.nextElementSibling).toHaveTextContent('CSV')
    expect(source.nextElementSibling?.nextElementSibling).toHaveTextContent('TSV')
    fireEvent.click(source)
    expect(setClipboardText).toHaveBeenCalledExactlyOnceWith(table)
    expect(source).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByTitle('Download table')[1])
    expect(screen.getByTitle('Download table as Markdown')).toBeInTheDocument()
    expect(screen.queryByText('AIMarkdown.source')).not.toBeInTheDocument()
  })

  it.each([
    ['static', 'blockquote', '', ['> ', '>', '>  ']],
    ['streaming', 'nested list', '- parent\n  - child\n\n', ['    ', '    ', '    ']],
    ['static', 'quoted list', '', ['> - ', '>   ', '>   ']],
    ['streaming', 'nested blockquote', '', ['>> ', '> > ', '>> ']],
  ] as const)('copies a standalone table in %s mode from a %s', async (mode, _container, before, prefixes) => {
    const lines = table.split('\n')
    const content = before + prefixes.map((prefix, index) => prefix + lines[index]).join('\n')
    const view = render(<StreamMarkdown content={content} mode={mode} />)
    fireEvent.click(await screen.findByTitle('Copy table'))
    fireEvent.click(await screen.findByText('AIMarkdown.source'))
    expect(setClipboardText).toHaveBeenCalledExactlyOnceWith(table)
    view.rerender(<StreamMarkdown content={vi.mocked(setClipboardText).mock.calls[0][0]} mode={mode} />)
    expect(screen.getAllByRole('row')).toHaveLength(2)
  })

  it('copies the latest rows after a streaming update', async () => {
    const { rerender } = render(<StreamMarkdown content={table} />)
    const updated = table + '\n| 2 | 新内容 |'
    rerender(<StreamMarkdown content={updated} />)
    await screen.findByText('新内容')
    fireEvent.click(screen.getByTitle('Copy table'))
    fireEvent.click(await screen.findByText('AIMarkdown.source'))
    expect(setClipboardText).toHaveBeenCalledExactlyOnceWith(updated)
  })
})

describe('StreamMarkdown file paths', () => {
  it.each([
    ['“', '”', "/Users/luoluo/O'Brien/report final.md"],
    ['"', '"', "/Users/luoluo/O'Brien/report final.md"],
    ['‘', '’', '/tmp/"July" report.md'],
    ["'", "'", '/tmp/"July" report.md'],
  ])('preserves the full click target between %s and %s', (open, close, path) => {
    const content = `输出 ${open}${path}${close}。`
    const { container } = render(<StreamMarkdown content={content} mode="static" />)
    expect(container).toHaveTextContent(content)
    fireEvent.click(screen.getByRole('button', { name: path }))
    expect(openSpecifiedFile).toHaveBeenCalledExactlyOnceWith(path)
  })

  it('recognizes POSIX paths under any top-level directory', () => {
    render(<StreamMarkdown content="路径 /api/users 和 /myrepo/project" mode="static" />)
    expect(openSpecifiedFile).not.toHaveBeenCalled()
    for (const path of ['/api/users', '/myrepo/project']) {
      fireEvent.click(screen.getByRole('button', { name: path }))
    }
    expect(openSpecifiedFile.mock.calls).toEqual([['/api/users'], ['/myrepo/project']])
  })

  it('reveals each platform path in a Markdown table', () => {
    const paths = ['E:\\workProject\\yakit', '/Users/luoluo/workProject/yakit', '/home/luoluo/workProject/yakit']
    const content = [
      '| 平台 | 文件路径 |',
      '| --- | --- |',
      ...paths.map((path, index) => `| ${index} | \`${path}\` |`),
    ].join('\n')
    render(<StreamMarkdown content={content} mode="static" />)
    paths.forEach((path) => fireEvent.click(screen.getByRole('button', { name: path })))
    expect(openSpecifiedFile.mock.calls).toEqual(paths.map((path) => [path]))
  })

  it('keeps the default image wrapper and ordinary paragraphs', () => {
    const { container } = render(
      <StreamMarkdown
        content={'![preview](https://example.com/image.png)\n\n普通段落\n\n文件 /tmp/a.md'}
        mode="static"
      />,
    )
    expect(screen.getByText('普通段落').tagName).toBe('P')
    expect(screen.getByRole('img', { name: 'preview' }).closest('p')).toBeNull()
    expect(screen.getByRole('button', { name: '/tmp/a.md' }).closest('[role="paragraph"]')).not.toBeNull()
    expect(container.querySelectorAll('div[role="paragraph"]')).toHaveLength(1)
  })

  it('opens comma-separated paths independently', () => {
    render(<StreamMarkdown content="/tmp/a.txt,/tmp/b.txt" mode="static" />)
    fireEvent.click(screen.getByRole('button', { name: '/tmp/a.txt' }))
    fireEvent.click(screen.getByRole('button', { name: '/tmp/b.txt' }))
    expect(openSpecifiedFile.mock.calls).toEqual([['/tmp/a.txt'], ['/tmp/b.txt']])
  })

  it.each([
    ['/tmp/report(1).md', '/tmp/report(1).md'],
    ['C:/Users/me/(archive)/report.md', 'C:/Users/me/(archive)/report.md'],
    ['(/tmp/report(v2(1))).', '/tmp/report(v2(1))'],
    ['（/tmp/报告（终版）.md）', '/tmp/报告（终版）.md'],
  ])('keeps parentheses inside the click target in %s', (content, path) => {
    const { container } = render(<StreamMarkdown content={content} mode="static" />)
    expect(container.textContent).toBe(content)
    fireEvent.click(screen.getByRole('button', { name: path }))
    expect(openSpecifiedFile).toHaveBeenCalledExactlyOnceWith(path)
  })

  it('reveals a plain absolute path only after clicking', async () => {
    render(<StreamMarkdown content="文件 /tmp/report.md。" mode="static" />)
    const button = await screen.findByRole('button', { name: '/tmp/report.md' })
    expect(invoke).not.toHaveBeenCalled()
    expect(openSpecifiedFile).not.toHaveBeenCalled()
    fireEvent.click(button)
    await waitFor(() => expect(openSpecifiedFile).toHaveBeenCalledTimes(1))
    expect(openSpecifiedFile).toHaveBeenCalledWith('/tmp/report.md')
  })

  it('recognizes inline code with spaces and an explicit Markdown link', async () => {
    render(<StreamMarkdown content={'`C:\\My Project\\报告.md`\n\n[查看文件](/tmp/result.md)'} mode="static" />)
    fireEvent.click(await screen.findByRole('button', { name: 'C:\\My Project\\报告.md' }))
    fireEvent.click(await screen.findByRole('button', { name: '查看文件' }))
    expect(openSpecifiedFile).toHaveBeenCalledWith('C:\\My Project\\报告.md')
    expect(openSpecifiedFile).toHaveBeenCalledWith('/tmp/result.md')
  })

  it('opens the path div on click without handling key presses', async () => {
    render(<StreamMarkdown content="文件 **/tmp/report.md**。" mode="static" />)
    const path = await screen.findByRole('button', { name: '/tmp/report.md' })
    expect(path.tagName).toBe('DIV')
    expect(path.tabIndex).toBe(0)
    expect(path.closest('p')).toBeNull()
    fireEvent.keyDown(path, { key: 'Enter' })
    fireEvent.keyDown(path, { key: ' ' })
    expect(openSpecifiedFile).not.toHaveBeenCalled()
    fireEvent.click(path)
    expect(openSpecifiedFile).toHaveBeenCalledExactlyOnceWith('/tmp/report.md')
  })

  it('reveals the decoded Windows path behind a Markdown label', async () => {
    render(<StreamMarkdown content="[打开报告](<C:/My Files/测试.md>)" mode="static" />)
    fireEvent.click(await screen.findByRole('button', { name: '打开报告' }))
    expect(openSpecifiedFile).toHaveBeenCalledWith('C:/My Files/测试.md')
  })

  it('keeps website links and code blocks usable', async () => {
    render(
      <StreamMarkdown
        content={'[网站](https://example.com/docs/a.md)\n\n```text\n/tmp/example.md\n```'}
        mode="static"
      />,
    )
    expect(screen.queryByRole('button', { name: '/tmp/example.md' })).not.toBeInTheDocument()
    const website = await screen.findByRole('link', { name: '网站' })
    const click = createEvent.click(website)
    click.preventDefault()
    fireEvent(website, click)
    expect(invoke).toHaveBeenCalledWith('open-url', 'https://example.com/docs/a.md')
    expect(invoke).toHaveBeenCalledTimes(1)
  })

  it('updates a streamed path without keeping a stale click target', async () => {
    const { rerender } = render(<StreamMarkdown content="文件 /tmp/rep" />)
    rerender(<StreamMarkdown content="文件 /tmp/report.md。" />)
    const buttons = await screen.findAllByRole('button', { name: '/tmp/report.md' })
    expect(buttons).toHaveLength(1)
    expect(screen.queryByRole('button', { name: '/tmp/rep' })).not.toBeInTheDocument()
    expect(invoke).not.toHaveBeenCalled()
    expect(openSpecifiedFile).not.toHaveBeenCalled()
    fireEvent.click(buttons[0])
    expect(openSpecifiedFile).toHaveBeenCalledWith('/tmp/report.md')
  })

  it('reports a failed reveal request', async () => {
    openSpecifiedFile.mockRejectedValueOnce(new Error('File not found'))
    render(<StreamMarkdown content="/tmp/missing.md" mode="static" />)
    fireEvent.click(await screen.findByRole('button', { name: '/tmp/missing.md' }))
    await waitFor(() => expect(notify).toHaveBeenCalledWith('error', expect.stringContaining('File not found')))
  })
})
