import { describe, expect, it } from 'vitest'
import type { Element, Root } from 'hast'
import { rehypeFilePaths } from '../rehypeFilePaths'

const transform = (children: Root['children']) => {
  const tree: Root = { type: 'root', children }
  rehypeFilePaths()(tree)
  return tree.children
}

describe('rehypeFilePaths', () => {
  it.each(['E:\\workProject\\yakit', '/Users/luoluo/workProject/yakit', '/home/luoluo/workProject/yakit'])(
    'recognizes the complete absolute path %s in text, code and links',
    (path) => {
      expect(transform([{ type: 'text', value: path }])[0]).toMatchObject({ properties: { dataLocalFilePath: path } })
      for (const tagName of ['code', 'a']) {
        const node: Element = {
          type: 'element',
          tagName,
          properties: tagName === 'a' ? { href: path } : {},
          children: [{ type: 'text', value: path }],
        }
        expect(transform([node])[0]).toMatchObject({ properties: { dataLocalFilePath: path } })
      }
    },
  )

  it('splits paths separated by an enumeration comma and keeps the comma', () => {
    const result = transform([{ type: 'text', value: '/tmp/a.md、/tmp/b.md' }])
    expect(result).toEqual([
      expect.objectContaining({ properties: { dataLocalFilePath: '/tmp/a.md' } }),
      { type: 'text', value: '、' },
      expect.objectContaining({ properties: { dataLocalFilePath: '/tmp/b.md' } }),
    ])
  })

  it('splits comma-separated paths and preserves literal commas in quoted paths', () => {
    const paths = ['E:\\workProject\\yakit', '/Users/luoluo/workProject/yakit', '/home/luoluo/workProject/yakit']
    const result = transform([{ type: 'text', value: paths.join(',') }])
    expect(
      result.filter((node) => node.type === 'element').map((node) => (node as Element).properties.dataLocalFilePath),
    ).toEqual(paths)
    expect(transform([{ type: 'text', value: '“/tmp/one,two.txt”' }])[1]).toMatchObject({
      properties: { dataLocalFilePath: '/tmp/one,two.txt' },
    })
    expect(transform([{ type: 'text', value: '/tmp/one,two.txt' }])[0]).toMatchObject({
      properties: { dataLocalFilePath: '/tmp/one,two.txt' },
    })
  })

  it('keeps adjacent independent paths and URLs separate', () => {
    const result = transform([{ type: 'text', value: '/tmp/a /tmp/b https://example.com/c' }])
    expect(
      result.filter((node) => node.type === 'element').map((node) => (node as Element).properties.dataLocalFilePath),
    ).toEqual(['/tmp/a', '/tmp/b'])
  })

  it.each(['./file.md', '../file.md', 'src/file.md', 'C:file.md', 'https://example.com/file.md'])(
    'does not treat the complete code or link target %s as a path',
    (path) => {
      for (const tagName of ['code', 'a']) {
        const node: Element = {
          type: 'element',
          tagName,
          properties: tagName === 'a' ? { href: path } : {},
          children: [{ type: 'text', value: path }],
        }
        const result = transform([node])[0] as Element
        expect(result.properties.dataLocalFilePath).toBeUndefined()
      }
    },
  )

  it('uses surrounding parentheses as prose delimiters', () => {
    expect(transform([{ type: 'text', value: '(/myrepo/project)' }])[1]).toMatchObject({
      properties: { dataLocalFilePath: '/myrepo/project' },
    })
  })

  it('decodes paths encoded by the Markdown parser', () => {
    const link: Element = {
      type: 'element',
      tagName: 'a',
      properties: { href: 'C:/My%20Files/%E6%8A%A5%E5%91%8A.md' },
      children: [{ type: 'text', value: '报告' }],
    }
    expect(transform([link])[0]).toMatchObject({ properties: { dataLocalFilePath: 'C:/My Files/报告.md' } })
  })

  it('preserves spaces in quoted prose paths', () => {
    expect(transform([{ type: 'text', value: '“C:\\My Files\\报告.md”' }])).toEqual([
      { type: 'text', value: '“' },
      expect.objectContaining({ properties: { dataLocalFilePath: 'C:\\My Files\\报告.md' } }),
      { type: 'text', value: '”' },
    ])
  })

  it('excludes closing quotes and protocol suffixes', () => {
    const result = transform([{ type: 'text', value: '“/tmp/file.md” custom:/tmp/file.md' }])
    expect(result).toEqual([
      { type: 'text', value: '“' },
      expect.objectContaining({ properties: { dataLocalFilePath: '/tmp/file.md' } }),
      { type: 'text', value: '” custom:/tmp/file.md' },
    ])
  })
  it('removes file markers from untrusted input links', () => {
    const link: Element = {
      type: 'element',
      tagName: 'a',
      properties: {
        href: 'https://example.com',
        dataLocalFilePath: '/tmp/injected',
        'data-local-file-path': '/tmp/other',
      },
      children: [{ type: 'text', value: 'link' }],
    }
    expect(transform([link])[0]).toMatchObject({ properties: { href: 'https://example.com' } })
    expect(link.properties.dataLocalFilePath).toBeUndefined()
    expect(link.properties['data-local-file-path']).toBeUndefined()
  })
  it('recognizes Windows and POSIX paths and preserves surrounding punctuation', () => {
    const result = transform([{ type: 'text', value: '文件：C:\\reports\\报告.md，以及 /tmp/result.json。' }])
    expect(result).toEqual([
      { type: 'text', value: '文件：' },
      expect.objectContaining({ properties: { dataLocalFilePath: 'C:\\reports\\报告.md' } }),
      { type: 'text', value: '，以及 ' },
      expect.objectContaining({ properties: { dataLocalFilePath: '/tmp/result.json' } }),
      { type: 'text', value: '。' },
    ])
  })

  it('ignores URLs and relative paths', () => {
    const value = 'https://example.com/a.md ./src/a.ts ../a.md src/a.ts //example.com/a'
    expect(transform([{ type: 'text', value }])).toEqual([{ type: 'text', value }])
  })

  it('supports spaces inside an inline code path and preserves code blocks', () => {
    const code: Element = {
      type: 'element',
      tagName: 'code',
      properties: {},
      children: [{ type: 'text', value: 'C:\\My Files\\a.md' }],
    }
    expect(transform([code])[0]).toMatchObject({
      properties: { dataLocalFilePath: 'C:\\My Files\\a.md' },
      children: [code],
    })
    const pre: Element = { type: 'element', tagName: 'pre', properties: {}, children: [code] }
    expect(transform([pre])).toEqual([pre])
  })

  it('converts absolute Markdown links while preserving labels', () => {
    const link: Element = {
      type: 'element',
      tagName: 'a',
      properties: { href: 'C:/reports/a.md' },
      children: [{ type: 'text', value: '报告' }],
    }
    expect(transform([link])[0]).toEqual({ ...link, properties: { dataLocalFilePath: 'C:/reports/a.md' } })
  })
})
