import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_REPORT_CHART_COLORS, readReportChartColors, resolveReportChartColors } from '../reportChartColors'

const variables = [
  '--Colors-Use-Primary-Default',
  '--Colors-Use-Status-Serious',
  '--Colors-Use-Status-High',
  '--Colors-Use-Status-Medium',
  '--Colors-Use-Status-Safe',
]

afterEach(() => {
  variables.forEach((name) => document.documentElement.style.removeProperty(name))
})

describe('reportChartColors', () => {
  it('reads serializable colors from the active report theme', () => {
    const values = ['#112233', '#223344', '#334455', '#445566', 'rgb(1, 2, 3)']
    variables.forEach((name, index) => document.documentElement.style.setProperty(name, values[index]))
    expect(readReportChartColors()).toEqual({
      primary: '#112233',
      serious: '#223344',
      high: '#334455',
      medium: '#445566',
      safe: 'rgb(1, 2, 3)',
    })
  })

  it('normalizes browser colors and falls back for invalid values', () => {
    const colors = resolveReportChartColors({ primary: 'red', serious: 'not-a-color' })
    expect(colors.primary).toMatch(/^(?:#ff0000|rgb\(255, 0, 0\))$/i)
    expect(colors.serious).toBe(DEFAULT_REPORT_CHART_COLORS.serious)
    expect(colors.high).toBe(DEFAULT_REPORT_CHART_COLORS.high)
  })
})
