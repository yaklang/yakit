export const CHART_MAX_WIDTH = 1600
export const CHART_MAX_HEIGHT = 1200

// 图表的 grid 和字号是固定像素。宽、高分别限幅，避免宽图被等比压到边距以下。
export const fitChartViewport = (width: number, height: number) => ({
  width: Math.min(CHART_MAX_WIDTH, Math.max(1, width)),
  height: Math.min(CHART_MAX_HEIGHT, Math.max(1, height)),
})
