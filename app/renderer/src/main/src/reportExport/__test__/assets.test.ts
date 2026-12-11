import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('echarts', () => ({ init: vi.fn() }))
vi.mock('html2canvas', () => ({ default: vi.fn() }))
vi.mock('katex', () => ({ default: { renderToString: vi.fn(() => '') } }))
vi.mock('mermaid', () => ({ default: { initialize: vi.fn(), render: vi.fn() } }))

import '../assets'

const CHART_LIMIT = 5 * 1024 * 1024
const TEXT_LIMIT = 500 * 1024
const IMAGE_LIMIT = 30 * 1024 * 1024

class FakeImage {
  naturalWidth = 3200
  naturalHeight = 100
  width = 3200
  height = 100
  decoding = ''
  crossOrigin: string | null = null
  onload: (() => void) | null = null
  onerror: (() => void) | null = null

  set src(_value: string) {
    queueMicrotask(() => this.onload?.())
  }
}

const renderAsset = (request: unknown) => window.renderReportAsset(request as never)

describe('report asset page', () => {
  beforeEach(() => {
    vi.stubGlobal('Image', FakeImage)
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: Promise.resolve() },
    })
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const element = Document.prototype.createElement.call(document, tagName)
      if (tagName === 'canvas') {
        Object.assign(element, {
          getContext: () => ({
            scale() {},
            fillRect() {},
            drawImage() {},
            fillStyle: '',
          }),
          toDataURL: () => 'data:image/png;base64,ok',
        })
      }
      return element
    })
  })

  it('rejects an empty request and an unknown kind', async () => {
    await expect(renderAsset(undefined)).rejects.toThrow('Invalid report asset request')
    await expect(renderAsset({ kind: 'video' })).rejects.toThrow('Invalid report asset request')
  })

  it('rejects oversized chart, text, and image sources before rendering', async () => {
    await expect(renderAsset({ kind: 'chart', item: { content: 'x'.repeat(CHART_LIMIT) } })).rejects.toThrow(
      'Report chart source is too large',
    )
    await expect(renderAsset({ kind: 'mermaid', source: 'm'.repeat(TEXT_LIMIT + 1) })).rejects.toThrow(
      'Report text asset source is too large',
    )
    await expect(renderAsset({ kind: 'math', source: 'm'.repeat(TEXT_LIMIT + 1) })).rejects.toThrow(
      'Report text asset source is too large',
    )
    await expect(renderAsset({ kind: 'image', source: { length: IMAGE_LIMIT + 1 } })).rejects.toThrow(
      'Report image source is too large',
    )
  })

  it('rejects image sources outside the raster data URI and http allowlist', async () => {
    await expect(renderAsset({ kind: 'image', source: 'data:image/svg+xml;base64,abc' })).rejects.toThrow(
      'Unsupported report image source',
    )
    await expect(renderAsset({ kind: 'image', source: 'file:///tmp/a.png' })).rejects.toThrow(
      'Unsupported report image source',
    )
    await expect(renderAsset({ kind: 'image', source: 'ftp://example.com/a.png' })).rejects.toThrow(
      'Unsupported report image source',
    )
  })

  it('keeps the queue moving after a rejected request and scales wide images proportionally', async () => {
    const rejected = renderAsset({ kind: 'video' })
    const rendered = renderAsset({ kind: 'image', source: 'https://example.com/wide.png' })
    await expect(rejected).rejects.toThrow('Invalid report asset request')
    await expect(rendered).resolves.toMatchObject({
      dataUrl: 'data:image/png;base64,ok',
      width: 1600,
      height: 50,
    })
  })
})
