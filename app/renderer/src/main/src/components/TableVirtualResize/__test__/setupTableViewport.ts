import { afterAll, beforeEach, vi } from 'vitest'

// ahooks 的 resize-observer-polyfill 在模块加载时就保存构造函数。
// 必须先于表格导入，否则它会一直使用全局 setup 中不会派发事件的占位实现。
vi.stubGlobal(
  'ResizeObserver',
  class {
    constructor(private callback: ResizeObserverCallback) {}
    observe(target: Element) {
      this.callback(
        [{ target, contentRect: { width: 600, height: 300 } } as ResizeObserverEntry],
        this as unknown as ResizeObserver,
      )
    }
    unobserve() {}
    disconnect() {}
  },
)

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
})

afterAll(() => {
  vi.unstubAllGlobals()
})
