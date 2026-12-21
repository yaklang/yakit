// React 19.2 records changed props (including source files) in the unbounded
// User Timing buffer. DevTools receives trace events before this observer runs.
export function observeReactDevTiming() {
  const observer = new PerformanceObserver((list) => {
    const names = new Set<string>()
    for (const entry of list.getEntries()) {
      const { track, trackGroup } = (entry as PerformanceMeasure).detail?.devtools ?? {}
      if (track === 'Components ⚛' || trackGroup === 'Scheduler ⚛') names.add(entry.name)
    }
    for (const name of names) performance.clearMeasures(name)
  })
  observer.observe({ type: 'measure', buffered: true })
  return () => observer.disconnect()
}
