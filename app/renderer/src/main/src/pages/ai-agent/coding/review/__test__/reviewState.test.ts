import { describe, expect, it } from 'vitest'
import { fileStamp, staleSuggestion } from '../reviewState'
import { reviewFeedback } from '../model'
describe('review versioning', () => {
  const file = { path: 'a.ts', before: 'a', after: 'b' }
  it('invalidates viewed state when content changes, including EOF and path', () => {
    expect(fileStamp({ ...file })).toBe(fileStamp(file))
    expect(fileStamp({ ...file, after: 'b\n' })).not.toBe(fileStamp(file))
    expect(fileStamp({ ...file, path: 'b.ts' })).not.toBe(fileStamp(file))
  })
  it('never silently moves a suggestion to changed or missing source', () => {
    const item = {
      id: '1',
      scope: 'line' as const,
      path: file.path,
      selected: true,
      text: 'fix',
      fileVersion: fileStamp(file),
    }
    expect(staleSuggestion(item, [file])).toBe(false)
    expect(staleSuggestion(item, [{ ...file, after: 'changed' }])).toBe(true)
    expect(staleSuggestion(item, [])).toBe(true)
  })
  it('does not send resolved suggestions', () => {
    expect(
      reviewFeedback([{ id: '1', scope: 'overall', text: 'resolved', selected: true, resolved: true }], {
        overall: 'all',
        file: 'file',
        line: 'line',
        before: 'old',
        after: 'new',
      }),
    ).toBe('')
  })
})
