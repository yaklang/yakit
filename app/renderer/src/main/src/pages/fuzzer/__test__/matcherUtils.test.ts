import { describe, expect, it } from 'vitest'
import { hasSubMatchers } from '../matcherUtils'

describe('hasSubMatchers', () => {
  it('accepts a matcher with at least one sub matcher', () => {
    expect(hasSubMatchers({ SubMatchers: [{ Group: ['a'] }] })).toBe(true)
  })

  it('rejects matchers with no usable sub matchers', () => {
    expect(hasSubMatchers({ SubMatchers: [] })).toBe(false)
    expect(hasSubMatchers({})).toBe(false)
    expect(hasSubMatchers(undefined)).toBe(false)
    expect(hasSubMatchers(null)).toBe(false)
  })

  it('rejects non-array sub matcher values from incomplete data', () => {
    expect(hasSubMatchers({ SubMatchers: null })).toBe(false)
    expect(hasSubMatchers({ SubMatchers: 'oops' as unknown as unknown[] })).toBe(false)
  })
})
