import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { DiffScroll } from '../DiffScroll'

afterEach(cleanup)
it('keeps independent rails, synchronizes both ways and ignores clamped feedback', () => {
  const root = document.createElement('div')
  const props = { container: { current: root }, widths: { before: 1000, after: 200 }, split: true }
  const { container, rerender, unmount } = render(<DiffScroll {...props} sync={false} />)
  const [left, right] = Array.from(container.firstElementChild!.children)
  let rightOffset = 0
  Object.defineProperty(right, 'scrollLeft', {
    get: () => rightOffset,
    set: (n) => {
      rightOffset = Math.min(50, n)
    },
  })
  left.scrollLeft = 125
  fireEvent.scroll(left)
  expect(right.scrollLeft).toBe(0)
  rerender(<DiffScroll {...props} sync />)
  expect(right.scrollLeft).toBe(50)
  fireEvent.scroll(right)
  expect(left.scrollLeft).toBe(125)
  expect(root.style.getPropertyValue('--diff-after')).toBe('-50px')
  right.scrollLeft = 0
  fireEvent.scroll(right)
  expect(left.scrollLeft).toBe(0)
  expect(root.style.getPropertyValue('--diff-before')).toBe('0px')
  unmount()
  expect(root.style.getPropertyValue('--diff-after')).toBe('')
})
