import { useEffect, useState } from 'react'
import { getReviewComparison } from './api'
import type { ReviewRequest, ReviewComparison } from './api'
export function useReviewComparison(request: ReviewRequest | undefined) {
  const key = JSON.stringify(request)
  const [generation, setGeneration] = useState(0)
  const [state, setState] = useState<{ data?: ReviewComparison; loading: boolean; error?: string }>({ loading: false })
  useEffect(() => {
    if (!key) return
    let current = true
    setState((previous) => ({ ...previous, loading: true, error: undefined }))
    getReviewComparison(JSON.parse(key))
      .then((data) => {
        if (current) setState({ data, loading: false })
      })
      .catch((error) => {
        if (current) setState((previous) => ({ ...previous, loading: false, error: String(error) }))
      })
    return () => {
      current = false
    }
  }, [key, generation])
  return { ...state, refresh: () => setGeneration((value) => value + 1) }
}
