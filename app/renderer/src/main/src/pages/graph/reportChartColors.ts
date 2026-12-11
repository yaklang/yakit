export type ReportChartColors = {
  primary: string
  serious: string
  high: string
  medium: string
  safe: string
}

// 预览和独立导出页共用兜底色；默认柱色沿用 ECharts 蓝色，避免导出时变成橙色。
export const DEFAULT_REPORT_CHART_COLORS: ReportChartColors = {
  primary: '#5470c6',
  serious: '#d64545',
  high: '#f36d3d',
  medium: '#e9aa28',
  safe: '#46a758',
}

const SERIALIZABLE_COLOR =
  /^(?:#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgba?\(\s*(?:\d+(?:\.\d+)?\s*,\s*){2}\d+(?:\.\d+)?(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/i

const normalizeColor = (value: unknown, fallback: string) => {
  const color = typeof value === 'string' ? value.trim() : ''
  if (!color) return fallback
  if (SERIALIZABLE_COLOR.test(color)) return color
  if (typeof document === 'undefined' || !document.body) return fallback

  // 将命名色、HSL 和 CSS 变量解析成可跨进程传递的颜色值，不携带页面样式依赖。
  const probe = document.createElement('span')
  probe.style.color = color
  if (!probe.style.color) return fallback
  probe.style.display = 'none'
  document.body.appendChild(probe)
  const resolved = window.getComputedStyle(probe).color.trim()
  probe.remove()
  return SERIALIZABLE_COLOR.test(resolved) ? resolved : fallback
}

export const resolveReportChartColors = (colors: Partial<ReportChartColors> = {}): ReportChartColors => ({
  primary: normalizeColor(colors.primary, DEFAULT_REPORT_CHART_COLORS.primary),
  serious: normalizeColor(colors.serious, DEFAULT_REPORT_CHART_COLORS.serious),
  high: normalizeColor(colors.high, DEFAULT_REPORT_CHART_COLORS.high),
  medium: normalizeColor(colors.medium, DEFAULT_REPORT_CHART_COLORS.medium),
  safe: normalizeColor(colors.safe, DEFAULT_REPORT_CHART_COLORS.safe),
})

// 此模块也被无 Electron 桥接的资源页引用，因此只依赖原生 DOM，不导入通用 UI 工具。
export const readReportChartColors = (): ReportChartColors =>
  typeof document === 'undefined'
    ? DEFAULT_REPORT_CHART_COLORS
    : resolveReportChartColors({
        primary: getComputedStyle(document.documentElement).getPropertyValue('--Colors-Use-Primary-Default'),
        serious: getComputedStyle(document.documentElement).getPropertyValue('--Colors-Use-Status-Serious'),
        high: getComputedStyle(document.documentElement).getPropertyValue('--Colors-Use-Status-High'),
        medium: getComputedStyle(document.documentElement).getPropertyValue('--Colors-Use-Status-Medium'),
        safe: getComputedStyle(document.documentElement).getPropertyValue('--Colors-Use-Status-Safe'),
      })
