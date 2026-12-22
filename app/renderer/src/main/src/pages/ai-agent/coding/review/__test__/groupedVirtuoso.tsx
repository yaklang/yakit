import { useImperativeHandle, type ReactNode, type Ref } from 'react'
import { vi } from 'vitest'

export const scrollToIndex = vi.fn()

// JSDOM cannot measure a viewport. Render each group using Virtuoso's global row indices.
export function GroupedVirtuoso({
  ref,
  groupCounts,
  rangeChanged,
  groupContent,
  itemContent,
}: {
  ref: Ref<{ scrollToIndex: typeof scrollToIndex }>
  groupCounts: number[]
  rangeChanged: (range: { startIndex: number }) => void
  groupContent: (group: number) => ReactNode
  itemContent: (index: number, group: number) => ReactNode
}) {
  useImperativeHandle(ref, () => ({ scrollToIndex }))
  let start = 0
  return (
    <div data-testid="document" onScroll={(event) => rangeChanged({ startIndex: event.currentTarget.scrollTop })}>
      {groupCounts.map((count, group) => {
        const offset = start
        start += count
        return (
          <div key={group}>
            {groupContent(group)}
            {Array.from({ length: count }, (_, row) => (
              <div key={row} data-index={offset + row}>
                {itemContent(offset + row, group)}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
