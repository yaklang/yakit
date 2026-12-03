import { describe, expect, it } from 'vitest'
import { defaultAdvancedConfigShow } from '@/defaultConstants/HTTPFuzzerPage'
import { syncFuzzerSidePanel } from '../webFuzzerSidePanel'

describe('syncFuzzerSidePanel', () => {
  it('opens the panel when the tab is highlighted but the panel is still closed', () => {
    const closed = { ...defaultAdvancedConfigShow, config: false, rule: false }
    const next = syncFuzzerSidePanel(closed, 'config', { type: 'config', open: true })
    expect(next).toEqual({
      showType: 'config',
      show: { ...closed, config: true },
    })
  })

  it('closes the panel when the highlighted tab is collapsed', () => {
    const next = syncFuzzerSidePanel({ ...defaultAdvancedConfigShow, rule: true }, 'rule', {
      type: 'rule',
      open: false,
    })
    expect(next?.show.rule).toBe(false)
    expect(next?.show.config).toBe(defaultAdvancedConfigShow.config)
    expect(next?.showType).toBe('rule')
  })

  it('does nothing when highlight and panel already match', () => {
    expect(syncFuzzerSidePanel(defaultAdvancedConfigShow, 'config', { type: 'config', open: false })).toBeNull()
  })

  it('ignores sequence and concurrency', () => {
    expect(syncFuzzerSidePanel(defaultAdvancedConfigShow, 'config', { type: 'sequence', open: true })).toBeNull()
    expect(syncFuzzerSidePanel(defaultAdvancedConfigShow, 'rule', null)).toBeNull()
  })
})
