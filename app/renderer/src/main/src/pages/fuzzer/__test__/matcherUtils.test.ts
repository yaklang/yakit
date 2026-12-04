import { describe, expect, it } from 'vitest'
import { hasMatcherContent, hasSubMatchers } from '../matcherUtils'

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

describe('hasMatcherContent', () => {
  it('accepts a matcher with sub matchers', () => {
    expect(hasMatcherContent({ SubMatchers: [{ Group: ['a'] }] })).toBe(true)
  })

  it('accepts a legacy flat matcher carrying its own condition', () => {
    expect(hasMatcherContent({ SubMatchers: [], MatcherType: 'word', Group: ['admin'] })).toBe(true)
  })

  it('accepts a legacy flat matcher without a SubMatchers array', () => {
    expect(hasMatcherContent({ MatcherType: 'word', Group: ['admin'] })).toBe(true)
  })

  it('rejects empty groups and matchers without a usable condition', () => {
    expect(hasMatcherContent({ SubMatchers: [] })).toBe(false)
    expect(hasMatcherContent({ SubMatchers: [], MatcherType: 'word', Group: [''] })).toBe(false)
    expect(hasMatcherContent({ SubMatchers: [], MatcherType: 'word', Group: ['  '] })).toBe(false)
    expect(hasMatcherContent({ SubMatchers: [], MatcherType: '', Group: ['admin'] })).toBe(false)
    expect(hasMatcherContent({ SubMatchers: [], Group: ['admin'] })).toBe(false)
    expect(hasMatcherContent({})).toBe(false)
    expect(hasMatcherContent(undefined)).toBe(false)
    expect(hasMatcherContent(null)).toBe(false)
  })

  it('rejects non-array group values from incomplete data', () => {
    expect(hasMatcherContent({ SubMatchers: [], MatcherType: 'word', Group: null })).toBe(false)
    expect(hasMatcherContent({ SubMatchers: [], MatcherType: 'word', Group: 'oops' as unknown as string[] })).toBe(
      false,
    )
    expect(hasMatcherContent({ SubMatchers: [], MatcherType: 'word', Group: [1] as unknown as string[] })).toBe(false)
  })
})
