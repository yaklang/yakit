import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { getReviewState, saveReviewState, type ReviewRequest } from './api'
import { ReviewDraftStore } from './draftStore'

interface StoreEntry {
  store: ReviewDraftStore
  refs: number
}

// Keep in-flight or unsaved drafts alive when the user closes the panel or
// changes directory, and evict idle saved stores once no view subscribes.
const stores = new Map<string, StoreEntry>()

function evictIfIdle(key: string, entry: StoreEntry) {
  if (entry.refs === 0 && stores.get(key) === entry && entry.store.canEvict()) {
    stores.delete(key)
  }
}

export function useReviewDraft(request: ReviewRequest) {
  const key = JSON.stringify(request)
  const entry = useMemo(() => {
    let current = stores.get(key)
    if (!current) {
      const store = new ReviewDraftStore(
        () => getReviewState(request),
        (revision, draft) => saveReviewState(request, revision, draft),
      )
      current = { store, refs: 0 }
      stores.set(key, current)
      void store.load().finally(() => evictIfIdle(key, current!))
    }
    return current
  }, [key])
  useEffect(() => {
    entry.refs++
    if (!entry.store.snapshot.loaded && entry.store.snapshot.status === 'error') {
      void entry.store.load().finally(() => evictIfIdle(key, entry))
    }
    return () => {
      entry.refs--
      void entry.store
        .flush()
        .catch(() => {})
        .finally(() => evictIfIdle(key, entry))
    }
  }, [key, entry])
  const state = useSyncExternalStore(entry.store.subscribe, entry.store.getSnapshot)
  return { ...state, store: entry.store }
}
