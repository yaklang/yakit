import * as echarts from 'echarts'
import html2canvas from 'html2canvas'
import katex from 'katex'
import mermaid from 'mermaid'
import 'katex/dist/katex.min.css'
import { CHART_MAX_HEIGHT, CHART_MAX_WIDTH, fitChartViewport } from './chartViewport'
import { buildChartSpec, type ReportItem } from './options'
import type { ReportChartColors } from '../pages/graph/reportChartColors'

interface AssetRequest {
  kind: 'chart' | 'mermaid' | 'math' | 'image'
  item?: ReportItem
  source?: string
  display?: boolean
  chartColors?: Partial<ReportChartColors>
}

interface AssetResult {
  dataUrl: string
  width: number
  height: number
}

declare global {
  interface Window {
    renderReportAsset: (request: AssetRequest) => Promise<AssetResult>
  }
}

const TIMEOUT_MS = 30_000
const MAX_WIDTH = CHART_MAX_WIDTH
const MAX_HEIGHT = CHART_MAX_HEIGHT
const MAX_CHART_SOURCE_LENGTH = 5 * 1024 * 1024
const MAX_TEXT_SOURCE_LENGTH = 500 * 1024
const MAX_IMAGE_SOURCE_LENGTH = 30 * 1024 * 1024
const PIXEL_RATIO = 2
let sequence = 0
let pending = Promise.resolve<unknown>(undefined)

document.documentElement.style.background = '#fff'
document.body.style.cssText = 'margin:0;background:#fff;color:#252a32;font-family:Arial,"Microsoft YaHei",sans-serif;'

// 隐藏窗口可能将动画帧降到每秒一次，因此导出图表关闭动画并同步渲染，
// 这里只为字体、图片等仍在等待的资源主动让出一次事件循环。
const yieldToBrowser = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

const withTimeout = <T,>(promise: Promise<T>, timeoutMs = TIMEOUT_MS) =>
  new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error(`Report asset render timed out after ${timeoutMs}ms`)),
      timeoutMs,
    )
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        window.clearTimeout(timer)
        reject(error)
      },
    )
  })

const normalizeSize = (width: number, height: number) => {
  // 限制画布尺寸可避免异常报告占用过多显存；文档端仍按返回尺寸等比插图。
  const safeWidth = Math.max(1, width)
  const safeHeight = Math.max(1, height)
  const scale = Math.min(1, MAX_WIDTH / safeWidth, MAX_HEIGHT / safeHeight)
  return { width: Math.round(safeWidth * scale), height: Math.round(safeHeight * scale) }
}

const createHost = (width: number, height: number) => {
  const host = document.createElement('div')
  host.style.cssText = [
    'position:fixed',
    'left:0',
    'top:0',
    `width:${width}px`,
    `height:${height}px`,
    'overflow:hidden',
    'background:#fff',
  ].join(';')
  document.body.appendChild(host)
  return host
}

const renderChart = async (request: AssetRequest): Promise<AssetResult> => {
  if (!request.item) throw new Error('Chart item is required')
  const spec = buildChartSpec(request.item, request.chartColors)
  const size = fitChartViewport(spec.width, spec.height)
  const host = createHost(size.width, size.height)
  const chart = echarts.init(host, undefined, { renderer: 'canvas', width: size.width, height: size.height })
  try {
    // 资源页运行在隐藏窗口中，禁用动画后才能稳定截取最终帧。
    chart.setOption({ ...spec.option, animation: false }, { notMerge: true, lazyUpdate: false })
    chart.resize({ width: size.width, height: size.height })
    await yieldToBrowser()
    return {
      dataUrl: chart.getDataURL({ type: 'png', pixelRatio: PIXEL_RATIO, backgroundColor: '#fff' }),
      ...size,
    }
  } finally {
    chart.dispose()
    host.remove()
  }
}

const svgToPng = async (svg: string, fallbackWidth = 900, fallbackHeight = 500): Promise<AssetResult> => {
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  const viewBox = (parsed.getAttribute('viewBox') || '').split(/\s+/).map(Number)
  const widthAttribute = parsed.getAttribute('width') || ''
  const heightAttribute = parsed.getAttribute('height') || ''
  const rawWidth = (widthAttribute.endsWith('%') ? 0 : Number.parseFloat(widthAttribute)) || viewBox[2] || fallbackWidth
  const rawHeight =
    (heightAttribute.endsWith('%') ? 0 : Number.parseFloat(heightAttribute)) || viewBox[3] || fallbackHeight
  const size = normalizeSize(rawWidth, rawHeight)
  const blobUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = await loadImage(blobUrl)
    const canvas = document.createElement('canvas')
    canvas.width = size.width * PIXEL_RATIO
    canvas.height = size.height * PIXEL_RATIO
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context is unavailable')
    context.scale(PIXEL_RATIO, PIXEL_RATIO)
    context.fillStyle = '#fff'
    context.fillRect(0, 0, size.width, size.height)
    context.drawImage(image, 0, 0, size.width, size.height)
    return { dataUrl: canvas.toDataURL('image/png'), ...size }
  } finally {
    URL.revokeObjectURL(blobUrl)
  }
}

const renderMermaid = async (source: string): Promise<AssetResult> => {
  mermaid.initialize({
    startOnLoad: false,
    theme: 'default',
    securityLevel: 'strict',
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    suppressErrorRendering: true,
    fontFamily: 'Arial, Microsoft YaHei, sans-serif',
  })
  const { svg } = await mermaid.render(`report-export-mermaid-${++sequence}`, source)
  return svgToPng(svg)
}

const renderMath = async (source: string, displayMode = false): Promise<AssetResult> => {
  const host = document.createElement('div')
  host.style.cssText = [
    'position:fixed',
    'left:0',
    'top:0',
    'display:inline-block',
    'padding:18px',
    'background:#fff',
    'color:#252a32',
    'font-size:20px',
  ].join(';')
  host.innerHTML = katex.renderToString(source, { displayMode, throwOnError: true, output: 'html' })
  document.body.appendChild(host)
  try {
    await document.fonts?.ready
    await yieldToBrowser()
    const rect = host.getBoundingClientRect()
    const size = normalizeSize(Math.ceil(rect.width), Math.ceil(rect.height))
    const canvas = await html2canvas(host, {
      backgroundColor: '#fff',
      scale: PIXEL_RATIO * Math.min(1, size.width / rect.width, size.height / rect.height),
      logging: false,
      useCORS: true,
    })
    return { dataUrl: canvas.toDataURL('image/png'), ...size }
  } finally {
    host.remove()
  }
}

const loadImage = (source: string) =>
  withTimeout(
    new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.decoding = 'async'
      image.crossOrigin = 'anonymous'
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Report image failed to load'))
      image.src = source
    }),
  )

const renderImage = async (source: string): Promise<AssetResult> => {
  if (!/^(data:image\/(?:png|jpe?g|gif|webp|bmp);base64,|https?:\/\/)/i.test(source)) {
    throw new Error('Unsupported report image source')
  }
  const image = await loadImage(source)
  const size = normalizeSize(image.naturalWidth || image.width, image.naturalHeight || image.height)
  const canvas = document.createElement('canvas')
  canvas.width = size.width * PIXEL_RATIO
  canvas.height = size.height * PIXEL_RATIO
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas 2D context is unavailable')
  context.scale(PIXEL_RATIO, PIXEL_RATIO)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, size.width, size.height)
  context.drawImage(image, 0, 0, size.width, size.height)
  return { dataUrl: canvas.toDataURL('image/png'), ...size }
}

const render = async (request: AssetRequest): Promise<AssetResult> => {
  // 主进程只传递结构化请求；在资源页再次限制类型和大小，防止单个报告项拖垮导出任务。
  if (!request || !['chart', 'mermaid', 'math', 'image'].includes(request.kind)) {
    throw new Error('Invalid report asset request')
  }
  if (request.kind === 'chart' && JSON.stringify(request.item || {}).length > MAX_CHART_SOURCE_LENGTH) {
    throw new Error('Report chart source is too large')
  }
  if (
    (request.kind === 'mermaid' || request.kind === 'math') &&
    (request.source || '').length > MAX_TEXT_SOURCE_LENGTH
  ) {
    throw new Error('Report text asset source is too large')
  }
  if (request.kind === 'image' && (request.source || '').length > MAX_IMAGE_SOURCE_LENGTH) {
    throw new Error('Report image source is too large')
  }
  await document.fonts?.ready
  switch (request.kind) {
    case 'chart':
      return renderChart(request)
    case 'mermaid':
      return renderMermaid(request.source || '')
    case 'math':
      return renderMath(request.source || '', request.display)
    case 'image':
      return renderImage(request.source || '')
    default:
      throw new Error(`Unsupported report asset kind: ${(request as AssetRequest).kind}`)
  }
}

window.renderReportAsset = (request) => {
  // ECharts、Mermaid 和字体加载共享页面状态，串行执行可避免容器和全局配置相互覆盖。
  const task = pending.then(() => withTimeout(render(request)))
  pending = task.catch(() => undefined)
  return task.catch((error) => {
    const details = error?.message || error?.str || (typeof error === 'object' ? JSON.stringify(error) : String(error))
    throw new Error(details)
  })
}
