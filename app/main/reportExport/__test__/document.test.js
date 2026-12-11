// @vitest-environment node
// 直接解压 DOCX 校验 OOXML 结构和内容完整性，避免只检查“成功生成”而遗漏截断或样式回归。
import { createRequire } from 'node:module'
import { describe, expect, it, vi } from 'vitest'

const require = createRequire(import.meta.url)
const AdmZip = require('adm-zip')
const { buildReportDocument } = require('../document')

const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

const raw = (content) => ({ type: 'raw', content: JSON.stringify(content) })
const cell = (sort, value, color) => ({ sort, value, color })

const buildAllItems = () => {
  const tableRows = Array.from({ length: 65 }, (_, index) => [`ROW-${index + 1}`, `VALUE-${index + 1}`])
  const riskRows = [
    { 主机: cell(1, '127.0.0.1'), 风险: cell(2, '严重漏洞', '#ff0000') },
    { 主机: cell(1, '127.0.0.2'), 风险: cell(2, '低危漏洞', '#ffaa00') },
  ]
  const mergedRows = [
    { 主机: cell(1, '127.0.0.1'), 端口: cell(2, '80') },
    { 主机: cell(1, '127.0.0.2'), 端口: cell(2, '443') },
    { 主机: cell(1, '127.0.0.1'), 端口: cell(2, '8080') },
  ]
  const detail = {
    标题: { sort: 1, value: '折叠详情标题', fold: true },
    描述: { sort: 2, value: '**完整详情正文**' },
    请求: { sort: 3, value: 'GET /secret HTTP/1.1', type: 'code' },
  }

  return [
    {
      type: 'markdown',
      content:
        '# C01 Markdown\n\n正文 **粗体**、*斜体*、[链接](https://yaklang.com) 和 `code`。\n\n' +
        '引用包含中文、English 和特殊字符 < > & " \'。数字实体：&#60; &#x3E;。\n\n' +
        '- 列表一\n- 列表二\n- [x] 已完成任务\n\n| 名称 | 值 |\n| --- | --- |\n| **markdown-table** | [表格链接](https://example.com) 和 `inline-code` |\n\n' +
        '```mermaid\ngraph TD\nA-->B\n```\n\n$$x^2+y^2=z^2$$\n\n![像素](data:image/png;base64,fixture)\n\n附录：这是正文哨兵\n\nAPPENDIX-AFTER-SENTINEL',
    },
    { type: 'json-table', content: JSON.stringify({ header: ['编号', '内容'], data: tableRows }) },
    { type: 'pie-graph', content: JSON.stringify([{ key: '安全', value: 8 }]) },
    { type: 'bar-graph', direction: false, content: JSON.stringify([{ key: '高危', value: 2 }]) },
    raw({ type: 'report-cover', data: 'critical' }),
    raw({ type: 'bar-graph', title: 'C06 柱状图', data: [{ name: '严重', value: 1 }] }),
    raw({ type: 'pie-graph', title: 'C07 环图', data: [{ name: '总数', value: 4, direction: 'center' }] }),
    raw({ type: 'fix-list', data: detail }),
    raw({ type: 'info-risk-list', data: riskRows }),
    raw({ type: 'multi-pie', name_verbose: 'C10 多层统计', data: [{ key: '一层', value: 1 }] }),
    raw({ type: 'nightingle-rose', name_verbose: 'C11 玫瑰图', data: [{ key: '分类', value: 3, detail: '详情' }] }),
    raw({ type: 'general', type_verbose: '通用KV', name_verbose: 'C12 通用图', data: [{ key: '指标', value: 4 }] }),
    raw({ type: 'e-chart', name: 'bar-graph', option: { xAxis: {}, yAxis: {}, series: [] } }),
    raw({ type: 'year-cve', data: [{ key: '2026', data: [{ key: 'HIGH', value: 5 }] }] }),
    raw({ type: 'card', name_verbose: 'C15 统计卡片', data: [{ key_verbose: '资产数', value: 9 }] }),
    raw({ type: 'fix-array-list', title: 'C16 修复数组', data: [detail, detail] }),
    raw({ type: 'risk-list', data: riskRows }),
    raw({ type: 'potential-risks-list', data: riskRows }),
    raw({ type: 'search-json-table', data: mergedRows }),
    { type: 'unknown-component', content: 'UNKNOWN-CONTENT-SENTINEL' },
  ]
}

const unzip = (buffer) => {
  const zip = new AdmZip(buffer)
  const read = (name) => zip.getEntry(name)?.getData().toString('utf8') || ''
  return {
    zip,
    document: read('word/document.xml'),
    relationships: read('word/_rels/document.xml.rels'),
    contentTypes: read('[Content_Types].xml'),
  }
}

describe('native report DOCX builder', () => {
  it('skips hidden report-cover metadata while preserving original text and successful chart summaries', async () => {
    const renderAsset = vi.fn(async () => ({ data: pixel, width: 640, height: 360 }))
    const { buffer } = await buildReportDocument(
      {
        Title: '正文一致性',
        JsonRaw: JSON.stringify([
          { type: 'markdown', content: '## 报告风险等级\n\n正文中的风险等级说明。' },
          raw({ type: 'report-cover', data: 'critical' }),
          raw({ type: 'bar-graph', title: '风险分布', data: [{ name: '高危', value: 2 }] }),
        ]),
      },
      { renderAsset },
    )
    const xml = unzip(buffer).document

    expect(xml.match(/报告风险等级/g)).toHaveLength(1)
    expect(xml).toContain('正文中的风险等级说明。')
    expect(xml).not.toContain('严重风险')
    expect(xml).toContain('项目')
    expect(xml).toContain('数值')
    expect(xml).toContain('高危')
    expect(xml).toContain('<w:drawing>')
  })

  it.each([
    ['无标题图表', { type: 'e-chart', name: 'bar-graph', option: {} }, []],
    ['空白标题', { type: 'e-chart', name: 'bar-graph', title: '  ', option: {} }, []],
    ['显式标题', { type: 'e-chart', name: 'bar-graph', title: '风险分布', option: {} }, ['风险分布']],
    ['业务名称', { type: 'e-chart', name: 'bar-graph', name_verbose: '风险分布', option: {} }, ['风险分布']],
    ['图内标题', { type: 'e-chart', name: 'bar-graph', option: { title: { text: '风险分布' } } }, []],
    ['重复标题', { type: 'e-chart', title: '风险分布', option: { title: { text: '风险分布' } } }, []],
    ['标题数组', { type: 'e-chart', title: '风险分布', option: { title: [{ text: '风险分布' }] } }, []],
    [
      '隐藏的图内标题',
      { type: 'e-chart', title: '风险分布', option: { title: { text: '风险分布', show: false } } },
      ['风险分布'],
    ],
    ['原生柱图标题', { type: 'bar-graph', title: '风险分布', data: [] }, []],
    ['多层图业务名称', { type: 'multi-pie', name: '资产分布', data: [] }, []],
    ['环图补充标题', { type: 'pie-graph', name_verbose: '资产分布', data: [] }, ['资产分布']],
  ])('keeps only meaningful, non-duplicated chart headings: %s', async (_name, content, expected) => {
    const renderAsset = vi.fn(async () => ({ data: pixel, width: 640, height: 360 }))
    const item = raw(content)
    const { buffer } = await buildReportDocument(
      { Title: '图表标题验证', JsonRaw: JSON.stringify([item]) },
      { renderAsset },
    )
    const xml = unzip(buffer).document
    const headings = (xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g) || [])
      .filter((entry) => entry.includes('w:pStyle w:val="Heading3"'))
      .map((entry) => [...entry.matchAll(/<w:t(?:\s[^>]*)?>(.*?)<\/w:t>/g)].map((match) => match[1]).join(''))
    expect(headings).toEqual(expected)
    expect(xml).not.toContain('bar-graph')
    // 图片仍接收完整标题配置；只移除 Word 外加的伪标题或重复标题。
    expect(renderAsset.mock.calls[0][0]).toMatchObject({ kind: 'chart', item })
    expect(xml).toContain('<w:drawing>')
  })

  it('retains the business heading when the chart image fails', async () => {
    const { buffer, warnings } = await buildReportDocument(
      {
        Title: '图片失败',
        JsonRaw: JSON.stringify([raw({ type: 'bar-graph', title: '风险分布', data: [{ name: '高危', value: 2 }] })]),
      },
      {
        renderAsset: async () => {
          throw new Error('图片失败')
        },
      },
    )
    const xml = unzip(buffer).document
    const heading = xml.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g).find((entry) => entry.includes('Heading3'))
    expect(heading).toContain('风险分布')
    expect(xml).toContain('图片失败')
    expect(xml).toContain('&quot;type&quot;:&quot;bar-graph&quot;')
    expect(xml).toContain('项目')
    expect(xml).toContain('数值')
    expect(xml).toContain('高危')
    expect(warnings).toContain('图表 风险分布生成失败：图片失败')
  })

  it.each([2, 7])('aligns code block borders with table edges for %i-column reports', async (columns) => {
    const header = Array.from({ length: columns }, (_, index) => `列${index + 1}`)
    const request = 'GET /width-check HTTP/1.1\nHost: fixture.example'
    const { buffer } = await buildReportDocument({
      Title: '代码块宽度',
      JsonRaw: JSON.stringify([
        { type: 'markdown', content: '```http\n' + request + '\n```' },
        raw({ type: 'fix-list', data: { 请求: { sort: 1, type: 'code', value: request } } }),
        { type: 'json-table', content: JSON.stringify({ header, data: [header] }) },
      ]),
    })
    const xml = unzip(buffer).document
    const attribute = (tag, name) => Number(tag?.match(new RegExp(`w:${name}="([0-9]+)"`))?.[1] || 0)
    const pageWidth = attribute(xml.match(/<w:pgSz\b[^>]*\/>/)?.[0], 'w')
    const margins = xml.match(/<w:pgMar\b[^>]*\/>/)?.[0]
    const contentWidth = pageWidth - attribute(margins, 'left') - attribute(margins, 'right')
    const tableWidth = attribute(xml.match(/<w:tblW\b[^>]*\/>/)?.[0], 'w')
    expect(tableWidth).toBe(9638)
    const blocks = xml
      .match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)
      .filter((entry) => entry.includes(request.split('\n')[0]))
    expect(blocks).toHaveLength(2)
    for (const block of blocks) {
      const indent = block.match(/<w:ind\b[^>]*\/>/)?.[0]
      // 段落边框间距以磅计，缩进以 twip 计；核对左右外边界而非仅比较文本区域。
      const left = attribute(indent, 'left') - attribute(block.match(/<w:left\b[^>]*\/>/)?.[0], 'space') * 20
      const right =
        contentWidth - attribute(indent, 'right') + attribute(block.match(/<w:right\b[^>]*\/>/)?.[0], 'space') * 20
      expect(left).toBe(0)
      expect(right).toBe(tableWidth)
    }
  })

  it('uses explicit left-aligned monospace code for Markdown and folded request fields', async () => {
    const request = 'GET /fixture HTTP/1.1\nHost: fixture.example'
    const { buffer } = await buildReportDocument({
      Title: '代码排版',
      JsonRaw: JSON.stringify([
        { type: 'markdown', content: '```http\n' + request + '\n```' },
        raw({ type: 'fix-list', data: { 请求: { sort: 1, type: 'code', value: request } } }),
      ]),
    })
    const paragraphs = unzip(buffer).document.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)
    const blocks = paragraphs.filter((entry) => entry.includes('GET /fixture HTTP/1.1'))
    expect(blocks).toHaveLength(2)
    for (const block of blocks) {
      expect(block).toContain('<w:jc w:val="left"/>')
      expect(block).toContain('w:line="260"')
      expect(block).not.toContain('<w:keepNext')
      expect(block).not.toContain('<w:keepLines')
      const runs = block.match(/<w:r>[\s\S]*?<\/w:r>/g)
      for (const run of runs) {
        expect(run).toContain('w:ascii="Consolas"')
        expect(run).toContain('<w:sz w:val="20"/>')
      }
      expect(block).toContain('<w:t xml:space="preserve">GET /fixture HTTP/1.1</w:t>')
      expect(block).toContain('<w:br/>')
      expect(block).toContain('Host: fixture.example')
    }
  })

  it('preserves code spaces, tabs, empty lines and long content with normalized line endings', async () => {
    const source = '  中文  a\tb\r\n\r\n\t' + 'long-'.repeat(1000) + '\rEND\n'
    const { buffer } = await buildReportDocument({
      Title: '代码空白',
      JsonRaw: JSON.stringify([raw({ type: 'fix-list', data: { 请求: { sort: 1, type: 'code', value: source } } })]),
    })
    const block = unzip(buffer)
      .document.match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)
      .find((entry) => entry.includes('long-long-'))
    expect(block).toContain('<w:tab/>')
    expect(block).toContain('<w:tabs>')
    expect(block).not.toContain('\r')
    const reconstructed = [...block.matchAll(/<w:t xml:space="preserve">([\s\S]*?)<\/w:t>|<w:br\/>|<w:tab\/>/g)]
      .map(([tag, value]) => (tag === '<w:br/>' ? '\n' : tag === '<w:tab/>' ? '\t' : value))
      .join('')
    expect(reconstructed).toBe(source.replace(/\r\n?/g, '\n'))
  })

  it('writes all report branches as native OOXML and keeps full tables and appendix content', async () => {
    const renderAsset = vi.fn(async () => ({ data: pixel, width: 640, height: 360 }))
    const onProgress = vi.fn()
    const report = {
      Title: '企业版 Word 全组件报告',
      Owner: 'fixture',
      From: 'word-export-fixture',
      JsonRaw: JSON.stringify(buildAllItems()),
    }

    const { buffer, warnings } = await buildReportDocument(report, { renderAsset, onProgress })
    const unpacked = unzip(buffer)

    // 保留自动页码，但不能要求 Word 打开文档时更新域，否则会出现外部链接更新提示。
    expect(unpacked.zip.readAsText('word/settings.xml')).not.toContain('<w:updateFields')
    expect(unpacked.zip.readAsText('word/footer1.xml')).toContain('>PAGE</w:instrText>')

    expect(Buffer.isBuffer(buffer)).toBe(true)
    expect(buffer.subarray(0, 2).toString()).toBe('PK')
    expect(unpacked.document).toContain('ROW-21')
    expect(unpacked.document).toContain('ROW-61')
    expect(unpacked.document).toContain('ROW-65')
    expect(unpacked.document).toContain('APPENDIX-AFTER-SENTINEL')
    expect(unpacked.document).toContain('特殊字符 &lt; &gt; &amp; &quot; &apos;。数字实体：&lt; &gt;。')
    expect(unpacked.document).toContain('完整详情正文')
    expect(unpacked.document).toContain('GET /secret HTTP/1.1')
    expect(unpacked.document).toContain('☒')
    expect(unpacked.document).toContain('inline-code')
    expect(unpacked.document).toContain('UNKNOWN-CONTENT-SENTINEL')
    expect(unpacked.document).toContain('127.0.0.1')
    expect(unpacked.document).toContain('8080')
    expect(unpacked.document).not.toContain('altChunk')
    expect(unpacked.document).toContain('w:pgSz w:w="11906" w:h="16838"')
    expect(unpacked.document).toContain('<w:tblGrid>')
    expect(unpacked.document).not.toContain('</w:tbl><w:tbl>')
    expect(unpacked.document).toContain('</w:tbl><w:p>')
    expect(unpacked.document).toContain('w:color w:val="FF0000"')
    const markdownHeading = unpacked.document
      .match(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)
      .find((entry) => entry.includes('C01 Markdown'))
    expect(markdownHeading).toContain('w:pStyle w:val="Heading1"')
    expect(markdownHeading).toContain('<w:keepNext/>')
    expect(markdownHeading).not.toContain('<w:sz')
    expect(unpacked.contentTypes).not.toContain('afchunk')
    expect(unpacked.relationships).toContain('https://yaklang.com')
    expect(unpacked.relationships).toContain('https://example.com')
    expect(
      unpacked.zip.getEntries().filter((entry) => entry.entryName.startsWith('word/media/')).length,
    ).toBeGreaterThan(0)
    expect(warnings).toContain('不支持的报告项类型：unknown-component')
    expect(renderAsset.mock.calls.some(([request]) => request.kind === 'chart')).toBe(true)
    expect(renderAsset.mock.calls.some(([request]) => request.kind === 'mermaid')).toBe(true)
    expect(renderAsset.mock.calls.some(([request]) => request.kind === 'math')).toBe(true)
    expect(renderAsset.mock.calls.some(([request]) => request.kind === 'image')).toBe(true)
    expect(renderAsset.mock.calls.filter(([request]) => request.kind === 'chart')).toHaveLength(9)
    expect(onProgress).toHaveBeenLastCalledWith({ stage: 'packing', completed: 20, total: 20 })
    expect(onProgress).toHaveBeenCalledWith({ stage: 'parsing' })
    expect(onProgress).toHaveBeenCalledWith({ stage: 'document', completed: 20, total: 20 })
    expect(onProgress.mock.calls.some(([progress]) => progress.stage === 'assets')).toBe(true)
  })

  it('keeps exporting when assets or individual items fail', async () => {
    const renderAsset = vi.fn(async (request) => {
      if (request.kind === 'chart') throw new Error('chart renderer unavailable')
      return { data: pixel, width: 1, height: 1 }
    })
    const report = {
      Title: '容错报告',
      JsonRaw: JSON.stringify([
        { type: 'bar-graph', content: JSON.stringify([{ key: '高危', value: 1 }]) },
        { type: 'json-table', content: '{bad json' },
        { type: 'raw', content: '{bad raw' },
        raw({ type: 'card', name: '损坏卡片', data: [null] }),
        { type: 'markdown', content: 'FINAL-SENTINEL' },
      ]),
    }

    const result = await buildReportDocument(report, { renderAsset })
    const { document } = unzip(result.buffer)

    expect(document).toContain('chart renderer unavailable')
    expect(document).toContain('表格数据无法解析')
    expect(document).toContain('raw 内容无法解析')
    expect(document).toContain('第 4 个报告项转换失败')
    expect(document).toContain('FINAL-SENTINEL')
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining('图表'),
        expect.stringContaining('json-table 解析失败'),
        expect.stringContaining('raw 内容解析失败'),
        expect.stringContaining('第 4 个报告项转换失败'),
      ]),
    )
  })

  it('preserves standalone image size, nested list structure, styled spans and failed chart source', async () => {
    const renderAsset = vi.fn(async (request) => {
      if (request.kind === 'chart') throw new Error('chart failed')
      return { data: pixel, width: 1200, height: 800 }
    })
    const report = {
      Title: '内容完整性',
      JsonRaw: JSON.stringify([
        {
          type: 'markdown',
          content:
            '![独立截图](data:image/png;base64,standalone)\n\n' +
            '正文 ![行内图](data:image/png;base64,inline) 结束\n\n' +
            '- 父项\n  - 子项\n\n  子项说明\n\n' +
            '风险：<span style="color:#8B0000;font-weight:bold">严重</span>',
        },
        raw({
          type: 'e-chart',
          name: 'custom',
          option: { title: { text: 'ECHART-RAW-SENTINEL' }, series: [{ data: [1, 2, 3] }] },
        }),
      ]),
    }

    const { buffer, warnings } = await buildReportDocument(report, { renderAsset })
    const { document } = unzip(buffer)

    expect(document).toContain('wp:extent cx="5905500"')
    expect(document).toContain('wp:extent cx="1143000"')
    expect(document).toContain('w:ind w:left="780"')
    expect(document).toContain('w:color w:val="8B0000"')
    const severeRun = document.match(/<w:r>[\s\S]*?<w:t[^>]*>严重<\/w:t>[\s\S]*?<\/w:r>/)?.[0]
    expect(severeRun).toContain('<w:b/>')
    expect(document).toContain('ECHART-RAW-SENTINEL')
    expect(warnings).toContain('图表 custom生成失败：chart failed')
  })

  it('keeps ordinary seven-column tables on portrait A4 with weighted columns', async () => {
    const headers = ['短', '说明文字很多的列', 'C', 'D', 'E', 'F', 'G']
    const report = {
      Title: '宽表',
      JsonRaw: JSON.stringify([
        {
          type: 'json-table',
          content: JSON.stringify({
            header: headers,
            data: [['1', '这是一段明显更长的内容，用于分配更宽的列', '3', '4', '5', '6', '7']],
          }),
        },
      ]),
    }

    const { document } = unzip((await buildReportDocument(report)).buffer)
    expect(document).toContain('w:orient="portrait"')
    expect(document).toContain('w:pgSz w:w="11906" w:h="16838"')
    const gridWidths = [...document.matchAll(/<w:gridCol w:w="(\d+)"\/>/g)].map((match) => Number(match[1]))
    expect(gridWidths).toHaveLength(7)
    expect(gridWidths[1]).toBeGreaterThan(gridWidths[0])
    expect(gridWidths.reduce((sum, width) => sum + width, 0)).toBe(9638)
  })

  it('splits genuinely wide comparison tables into portrait column groups without losing values or order', async () => {
    const headers = ['记录编号', '资产标识', ...Array.from({ length: 9 }, (_, index) => `比较字段${index + 1}`)]
    const rows = [1, 2].map((record) => [
      `BUSINESS-ID-${record}`,
      `ASSET-${record}`,
      ...Array.from({ length: 9 }, (_, index) => `ROW-${record}-FIELD-${index + 1}-${'长内容'.repeat(12)}`),
    ])
    const { document } = unzip(
      (
        await buildReportDocument({
          Title: '纵向分组宽表',
          JsonRaw: JSON.stringify([{ type: 'json-table', content: JSON.stringify({ header: headers, data: rows }) }]),
        })
      ).buffer,
    )

    expect(document).toContain('w:orient="portrait"')
    expect(document.match(/记录编号/g).length).toBeGreaterThan(1)
    expect(document.match(/导出记录编号/g).length).toBeGreaterThan(1)
    expect(document.match(/资产标识/g).length).toBeGreaterThan(1)
    expect(document).toContain('BUSINESS-ID-1')
    expect(document).toContain('BUSINESS-ID-2')
    for (let field = 1; field <= 9; field += 1) {
      expect(document).toContain(`ROW-1-FIELD-${field}-`)
      expect(document).toContain(`ROW-2-FIELD-${field}-`)
    }
    expect(document.indexOf('ROW-1-FIELD-1-')).toBeLessThan(document.indexOf('ROW-2-FIELD-1-'))
  })

  it('keeps Markdown table rich text when portrait column grouping is required', async () => {
    const markdown = [
      `| 标识 | ${Array.from({ length: 8 }, (_, index) => `字段${index + 1}`).join(' | ')} |`,
      `| --- | ${Array.from({ length: 8 }, () => '---').join(' | ')} |`,
      `| MD-ID | ${Array.from({ length: 8 }, (_, index) => (index === 7 ? '**富文本哨兵** [完整链接](https://example.test/portrait) `行内代码`' : `长内容${index + 1}`.repeat(12))).join(' | ')} |`,
    ].join('\n')
    const { document, relationships } = unzip(
      (
        await buildReportDocument({
          Title: 'Markdown 宽表',
          JsonRaw: JSON.stringify([{ type: 'markdown', content: markdown }]),
        })
      ).buffer,
    )

    expect(document).toContain('w:orient="portrait"')
    expect(document).toContain('富文本哨兵')
    const richRun = [...document.matchAll(/<w:r[ >][\s\S]*?<\/w:r>/g)]
      .map(([run]) => run)
      .find((run) => run.includes('>富文本哨兵</w:t>'))
    expect(richRun).toContain('<w:b/>')
    expect(relationships).toContain('https://example.test/portrait')
    expect(document).toContain('<w:hyperlink')
    expect(document).toContain('行内代码')
  })

  it('uses a summary plus complete field-value details for long vulnerability records', async () => {
    const report = {
      Title: '漏洞详情',
      JsonRaw: JSON.stringify([
        raw({
          type: 'risk-list',
          data: [
            {
              目标: cell(1, 'https://risk.example/1'),
              漏洞: cell(2, 'SQL 注入'),
              等级: cell(3, '严重', '#ff0000'),
              风险描述: cell(4, `DETAIL-FIRST-${'风险详情'.repeat(90)}`),
              修复建议: cell(5, `FIX-FIRST-${'修复建议'.repeat(70)}`),
            },
            {
              目标: cell(1, 'https://risk.example/2'),
              漏洞: cell(2, '弱口令'),
              等级: cell(3, '低危', '#00aa00'),
              风险描述: cell(4, `DETAIL-SECOND-${'第二条详情'.repeat(80)}`),
              额外字段: cell(6, 'LATE-FIELD-SENTINEL'),
            },
          ],
        }),
      ]),
    }
    const { document } = unzip((await buildReportDocument(report)).buffer)

    expect(document).toContain('记录明细')
    expect(document).toContain('DETAIL-FIRST-')
    expect(document).toContain('FIX-FIRST-')
    expect(document).toContain('DETAIL-SECOND-')
    expect(document).toContain('额外字段')
    expect(document).toContain('LATE-FIELD-SENTINEL')
    expect(document.indexOf('DETAIL-FIRST-')).toBeLessThan(document.indexOf('DETAIL-SECOND-'))
    expect(document).toContain('w:color w:val="FF0000"')
    expect(document).toContain('w:color w:val="00AA00"')
  })

  it('keeps readable two-column long-text tables in their original structure', async () => {
    const report = {
      Title: '风险等级说明',
      JsonRaw: JSON.stringify([
        {
          type: 'json-table',
          content: JSON.stringify({
            header: ['风险等级', '等级划分依据'],
            data: [['严重', `原始双列表格-${'这是较长的等级划分说明。'.repeat(80)}`]],
          }),
        },
      ]),
    }
    const { document } = unzip((await buildReportDocument(report)).buffer)

    expect(document.match(/<w:tbl>/g)).toHaveLength(1)
    expect(document).not.toContain('记录明细')
    expect(document).not.toContain('记录编号')
    expect(document).toContain('原始双列表格-')
  })

  it('serializes large merged tables directly as complete native OOXML', async () => {
    const rows = Array.from({ length: 2501 }, (_, rowIndex) => {
      const record = {}
      for (let columnIndex = 0; columnIndex < 8; columnIndex += 1) {
        record[`列${columnIndex + 1}`] = cell(
          columnIndex + 1,
          columnIndex === 0
            ? rowIndex < 1251
              ? '分组<&A'
              : '分组B'
            : columnIndex === 7 && rowIndex === 2500
              ? "REPLACE-$&-$'-$`-$$-\u0001-END <&"
              : `DIRECT-${rowIndex + 1}-${columnIndex + 1}-${'LONG-COMPARISON-'.repeat(4)}`,
          columnIndex === 1 && rowIndex === 2500 ? '#123456' : undefined,
        )
      }
      return record
    })
    const report = {
      Title: '大表格',
      JsonRaw: JSON.stringify([raw({ type: 'search-json-table', data: rows })]),
    }

    const { document } = unzip((await buildReportDocument(report)).buffer)
    expect(document).not.toContain('YAKIT-DIRECT-TABLE')
    expect(document).toContain('REPLACE-$&amp;-$&apos;-$`-$$-�-END &lt;&amp;')
    expect(document).toContain('分组&lt;&amp;A')
    expect(document).toContain('w:color w:val="123456"')
    expect(document).toContain('<w:vMerge w:val="restart"/>')
    expect(document).toContain('<w:vMerge/>')
    expect(document).toContain('<w:cantSplit/>')
    const layoutAt = document.indexOf('<w:tblLayout w:type="fixed"/>')
    const directTable = document.slice(
      document.lastIndexOf('<w:tbl>', layoutAt),
      document.indexOf('</w:tbl>', layoutAt),
    )
    const tableProperties = directTable.slice(directTable.indexOf('<w:tblPr>'), directTable.indexOf('</w:tblPr>'))
    expect(tableProperties.indexOf('<w:tblW')).toBeLessThan(tableProperties.indexOf('<w:tblBorders>'))
    expect(tableProperties.indexOf('<w:tblBorders>')).toBeLessThan(tableProperties.indexOf('<w:tblLayout'))
    expect(directTable).toContain('<w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>')
    const headerCell = directTable.slice(directTable.indexOf('<w:tcPr>'), directTable.indexOf('</w:tcPr>'))
    expect(headerCell.indexOf('<w:tcW')).toBeLessThan(headerCell.indexOf('<w:shd'))
    expect(headerCell.indexOf('<w:shd')).toBeLessThan(headerCell.indexOf('<w:vAlign'))
    const mergedCellStart = directTable.lastIndexOf('<w:tcPr>', directTable.indexOf('<w:vMerge w:val="restart"/>'))
    const mergedCell = directTable.slice(mergedCellStart, directTable.indexOf('</w:tcPr>', mergedCellStart))
    expect(mergedCell.indexOf('<w:tcW')).toBeLessThan(mergedCell.indexOf('<w:vMerge'))
    expect(mergedCell.indexOf('<w:vMerge')).toBeLessThan(mergedCell.indexOf('<w:vAlign'))
    const directTableCount = document.match(/<w:tbl>/g).length
    expect(directTableCount).toBeGreaterThan(1)
    expect(document.match(/<w:tr(?:>|\s)/g)).toHaveLength(directTableCount * 2502)
    expect(document.match(/记录编号/g)).toHaveLength(directTableCount)
    expect(document.match(/分组&lt;&amp;A/g).length).toBeGreaterThan(1)
  })

  it('keeps a very tall two-column table as one portrait direct-OOXML table', async () => {
    const data = Array.from({ length: 10_001 }, (_, index) => [`ROW-${index + 1}`, `VALUE-${index + 1}`])
    const report = {
      Title: '纵向大表',
      JsonRaw: JSON.stringify([{ type: 'json-table', content: JSON.stringify({ header: ['编号', '数值'], data }) }]),
    }
    const { document } = unzip((await buildReportDocument(report)).buffer)

    expect(document).toContain('w:orient="portrait"')
    expect(document.match(/<w:tbl>/g)).toHaveLength(1)
    expect(document).not.toContain('记录编号')
    expect(document).toContain('ROW-10001')
    expect(document).not.toContain('YAKIT-DIRECT-TABLE')
  })

  it('keeps the original first column as the merge key after portrait grouping', async () => {
    const rows = [
      {
        分组: cell(1, 'GROUP-A'),
        主机: cell(2, 'host-a'),
        长字段一: cell(3, 'A'.repeat(180)),
        长字段二: cell(4, 'B'.repeat(180)),
        长字段三: cell(5, 'E'.repeat(180)),
      },
      {
        分组: cell(1, 'GROUP-A'),
        主机: cell(2, 'host-b'),
        长字段一: cell(3, 'C'.repeat(180)),
        长字段二: cell(4, 'D'.repeat(180)),
        长字段三: cell(5, 'F'.repeat(180)),
      },
    ]
    const report = {
      Title: '合并键',
      JsonRaw: JSON.stringify([raw({ type: 'search-json-table', data: rows })]),
    }
    const { document } = unzip((await buildReportDocument(report)).buffer)

    expect(document.match(/<w:tbl>/g).length).toBeGreaterThan(1)
    expect(document.match(/<w:vMerge w:val="restart"\/>/g).length).toBeGreaterThan(1)
    expect(document.match(/<w:vMerge(?: w:val="continue")?\/>/g).length).toBeGreaterThan(1)
    expect(document).toContain('host-a')
    expect(document).toContain('host-b')
  })

  it('rejects an invalid report envelope before packing', async () => {
    await expect(buildReportDocument({ Title: '坏报告', JsonRaw: '{not-json' })).rejects.toThrow('报告数据无法解析')
    await expect(buildReportDocument({ Title: '坏报告', JsonRaw: '{}' })).rejects.toThrow('JsonRaw 不是数组')
  })
})
