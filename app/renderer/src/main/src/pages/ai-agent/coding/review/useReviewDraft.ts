import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { getReviewState, saveReviewState, type ReviewRequest } from './api'
import { ReviewDraftStore } from './draftStore'
// Keep in-flight saves alive when the user closes the panel or changes directory.
const stores = new Map<string, ReviewDraftStore>()
export function useReviewDraft(request: ReviewRequest) {
  const key = JSON.stringify(request)
  const store = useMemo(() => {
    let store = stores.get(key)
    if (!store) {
      store = new ReviewDraftStore(
        () => getReviewState(request),
        (revision, draft) => saveReviewState(request, revision, draft),
      )
      stores.set(key, store)
      void store.load()
    }
    return store
  }, [key])
  useEffect(
    () => () => {
      void store.flush().catch(() => {})
    },
    [store],
  )
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot)
  return { ...state, store }
}
