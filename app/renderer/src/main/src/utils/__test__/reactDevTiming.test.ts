import { afterEach, expect, it, vi } from 'vitest'
import { observeReactDevTiming } from '../reactDevTiming'

afterEach(() => vi.unstubAllGlobals())
it('only evicts React dev timing names once per batch and disconnects on reload', () => {
  const clearMeasures = vi.fn()
  const disconnect = vi.fn()
  vi.stubGlobal('performance', { clearMeasures })
  vi.stubGlobal(
    'PerformanceObserver',
    class {
      constructor(private callback: (list: unknown) => void) {}
      disconnect = disconnect
      observe() {
        this.callback({
          getEntries: () => [
            { name: 'rpc' },
            { name: 'other', detail: { devtools: { track: 'other' } } },
            { name: 'Update', detail: { devtools: { trackGroup: 'Scheduler ⚛' } } },
            ...[1, 2].map(() => ({ name: 'cell', detail: { devtools: { track: 'Components ⚛' } } })),
          ],
        })
      }
    },
  )
  const dispose = observeReactDevTiming()
  expect(clearMeasures.mock.calls).toEqual([['Update'], ['cell']])
  dispose()
  expect(disconnect).toHaveBeenCalledOnce()
})
