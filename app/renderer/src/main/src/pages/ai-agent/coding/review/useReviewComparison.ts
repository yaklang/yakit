import { useEffect, useState } from 'react'
import { getReviewComparison } from './api'
import type { ReviewRequest, ReviewComparison } from './api'
export function useReviewComparison(request: ReviewRequest | undefined) {
  const key = JSON.stringify(request)
  const [generation, setGeneration] = useState(0)
  const [state, setState] = useState<{ data?: ReviewComparison; loading: boolean; error?: string; key?: string }>({
    loading: false,
  })
  useEffect(() => {
    if (!key) return
    let current = true
    setState((previous) => ({
      data: previous.key === key ? previous.data : undefined,
      key,
      loading: true,
      error: undefined,
    }))
    getReviewComparison(JSON.parse(key))
      .then((data) => {
        if (current) setState({ data, key, loading: false })
      })
      .catch((error) => {
        if (current) setState((previous) => ({ ...previous, loading: false, error: String(error) }))
      })
    return () => {
      current = false
    }
  }, [key, generation])
  return {
    ...state,
    data: state.key === key ? state.data : undefined,
    loading: !!key && (state.key !== key || state.loading),
    refresh: () => setGeneration((value) => value + 1),
  }
}
