import { marked } from 'marked'
import { describe, expect, it } from 'vitest'
import { splitPreviewMarkdown } from '../previewMarkdown'

const paragraph = (label: string) => `${label} ${'内容'.repeat(6500)}\n\n`

describe('splitPreviewMarkdown', () => {
  it('keeps ordinary Markdown unchanged', () => {
    const source = '# 标题\n\n正文\n'
    expect(splitPreviewMarkdown(source)).toEqual([source])
  })

  it('splits long content only between complete top-level syntax nodes', () => {
    const fenced = `\`\`\`ts\n${'const value = 1\n'.repeat(900)}\`\`\`\n\n`
    const list = `${Array.from({ length: 500 }, (_, index) => `- 列表项 ${index}`).join('\n')}\n\n`
    const table = `| 名称 | 数值 |\n| --- | --- |\n${Array.from(
      { length: 500 },
      (_, index) => `| 第 ${index} 行 | ${index} |`,
    ).join('\n')}\n`
    const source = paragraph('第一段') + fenced + paragraph('第二段') + list + paragraph('第三段') + table
    const chunks = splitPreviewMarkdown(source)

    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.join('')).toBe(source)
    for (const chunk of chunks) {
      const tokenTypes = marked.lexer(chunk).map((token) => token.type)
      if (chunk.includes('const value')) expect(tokenTypes).toContain('code')
      if (chunk.includes('列表项 499')) expect(tokenTypes).toContain('list')
      if (chunk.includes('第 499 行')) expect(tokenTypes).toContain('table')
    }
  })

  it('keeps reference links valid when their definitions live in another chunk', () => {
    const source = `[共享定义]: https://example.com/docs\n\n${paragraph('第一段')}[查看文档][共享定义]\n\n${paragraph(
      '第二段',
    )}[再次查看][共享定义]\n`
    const chunks = splitPreviewMarkdown(source)

    expect(chunks.length).toBeGreaterThan(1)
    const chunksWithLinks = chunks.filter((chunk) => chunk.includes('[共享定义]') && /\[(?:查看|再次查看)/.test(chunk))
    expect(chunksWithLinks.length).toBeGreaterThan(1)
    for (const chunk of chunksWithLinks) {
      expect(marked.parse(chunk)).toContain('href="https://example.com/docs"')
    }
  })

  it('preserves a reference title declared on the following line', () => {
    const source = `[共享定义]: https://example.com/docs
  "跨行标题"

${paragraph('第一段')}[查看文档][共享定义]\n\n${paragraph('第二段')}[再次查看][共享定义]\n`
    const chunks = splitPreviewMarkdown(source)

    expect(chunks.length).toBeGreaterThan(1)
    const chunksWithLinks = chunks.filter((chunk) => /\[(?:查看文档|再次查看)\]\[共享定义\]/.test(chunk))
    expect(chunksWithLinks.length).toBeGreaterThan(1)
    for (const chunk of chunksWithLinks) {
      const html = marked.parse(chunk)
      expect(html).toContain('href="https://example.com/docs"')
      expect(html).toContain('title="跨行标题"')
    }
  })

  it.each([
    `${paragraph('前文')}<section>自定义 HTML</section>\n\n${paragraph('后文')}`,
    `${paragraph('前文')}重复脚注[^1]\n\n[^1]: 脚注内容\n\n${paragraph('后文')}`,
    `${paragraph('前文')}# 重复标题\n\n${paragraph('中间')}# 重复标题\n\n${paragraph('后文')}`,
  ])('falls back to one block for cross-block constructs', (source) => {
    expect(splitPreviewMarkdown(source)).toEqual([source])
  })

  it('falls back when duplicate heading slugs are nested in containers', () => {
    const source = `${paragraph('前文')}> # 嵌套重复标题\n\n${paragraph(
      '中间',
    )}- 列表项\n+\n  # 嵌套重复标题\n\n${paragraph('后文')}`

    expect(splitPreviewMarkdown(source)).toEqual([source])
  })

  it('falls back when inline markup produces a duplicate heading slug', () => {
    const source = `${paragraph('前文')}# [相同标题](https://example.com)\n\n${paragraph(
      '中间',
    )}# 相同标题\n\n${paragraph('后文')}`

    expect(splitPreviewMarkdown(source)).toEqual([source])
  })

  it('does not pretend to optimize one oversized syntax node', () => {
    const source = `${Array.from({ length: 5000 }, (_, index) => `- 同一列表 ${index}`).join('\n')}\n`
    expect(splitPreviewMarkdown(source)).toEqual([source])
  })
})
