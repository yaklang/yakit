import { describe, expect, it } from 'vitest'
import { fitChartViewport } from '../chartViewport'

describe('chart export viewport', () => {
  it('caps width and height independently so fixed chart padding still fits', () => {
    expect(fitChartViewport(7200, 440)).toEqual({ width: 1600, height: 440 })
    expect(fitChartViewport(760, 4200)).toEqual({ width: 760, height: 1200 })
    expect(fitChartViewport(0, 0.4)).toEqual({ width: 1, height: 1 })
  })
})
