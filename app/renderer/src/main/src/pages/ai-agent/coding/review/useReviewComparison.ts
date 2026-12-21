import { useEffect, useState } from 'react'
import { getReviewComparison } from './api'
import type { ComparisonRequest, ReviewComparison } from './api'
export function useReviewComparison(request: ComparisonRequest) {
  const key = JSON.stringify(request)
  const [generation, setGeneration] = useState(0)
  const [state, setState] = useState<{ data?: ReviewComparison; loading: boolean; error?: string; key?: string }>({
    loading: false,
  })
  useEffect(() => {
    let current = true
    setState((previous) => ({
      data: previous.key === key ? previous.data : undefined,
      key,
      loading: true,
      error: undefined,
    }))
    getReviewComparison(JSON.parse(key))
      .then((data) => {
        if (!current) return
        setState((previous) => {
          const cached = previous.key === key ? previous.data : undefined
          // Unchanged snapshots share their parsed line tables across refreshes.
          const same = cached && data.Version && cached.Version === data.Version
          return { data: same ? { ...data, Files: cached.Files } : data, key, loading: false }
        })
      })
      .catch((error) => {
        if (current) setState({ key, loading: false, error: String(error) })
      })
    return () => {
      current = false
    }
  }, [key, generation])
  return {
    ...state,
    data: state.key === key ? state.data : undefined,
    loading: state.key !== key || state.loading,
    refresh: () => setGeneration((value) => value + 1),
  }
}
