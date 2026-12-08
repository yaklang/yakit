import { describe, expect, it } from 'vitest'
import { buildPreviewBlocks } from '../ReportVirtualPreview'
import type { ReportItem } from '../schema'

describe('报告预览投影', () => {
  it('隐藏封面与空白项但不改写导出源数据，非法内容保留回退显示', () => {
    const items: ReportItem[] = [
      { type: 'raw', content: JSON.stringify({ type: 'report-cover', data: 'high' }) },
      { type: 'markdown', content: '  \n' },
      { type: 'markdown', content: '# 完整报告\n正文' },
      { type: 'raw', content: '{invalid' },
      { type: 'json-table', content: JSON.stringify({ header: ['数值'], data: [[0], [1]] }) },
    ]
    const source = JSON.stringify(items)
    const blocks = buildPreviewBlocks(items)
    expect(blocks.map((block) => block.id)).toEqual(['2/markdown-0', '3', '4'])
    expect(blocks.map((block) => block.item)).toEqual(items.slice(2))
    expect(JSON.stringify(items)).toBe(source)
  })

  it('大量报告项保留末尾内容及稳定源项标识', () => {
    const items = Array.from({ length: 1000 }, (_, index) => ({ type: 'markdown', content: `内容-${index}` }))
    const blocks = buildPreviewBlocks(items)
    expect(blocks).toHaveLength(1000)
    expect(blocks.at(-1)).toEqual({ id: '999/markdown-0', item: items[999] })
  })
})
