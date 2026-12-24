import { describe, expect, it, vi } from 'vitest'
import { ReviewDraftStore } from '../draftStore'
import { emptyReviewDraft } from '../reviewState'
const initial = { Revision: 0, StateJSON: JSON.stringify(emptyReviewDraft()) }
describe('review autosave', () => {
  it('serializes writes and saves edits made while a request is in flight', async () => {
    let finish!: (value: typeof initial) => void
    const write = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      )
      .mockResolvedValueOnce({ ...initial, Revision: 2 })
    const store = new ReviewDraftStore(async () => initial, write)
    await store.load()
    store.update((d) => ({ ...d, viewedHunks: ['first'] }))
    const saving = store.flush()
    store.update((d) => ({ ...d, viewedHunks: ['first', 'second'] }))
    finish({ ...initial, Revision: 1 })
    await saving
    expect(write).toHaveBeenCalledTimes(2)
    expect(write.mock.calls[1][0]).toBe(1)
    expect(write.mock.calls[1][1].viewedHunks).toEqual(['first', 'second'])
    expect(store.snapshot.status).toBe('saved')
  })
  it('retains the draft after an error and retries with the same revision', async () => {
    const write = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ...initial, Revision: 1 })
    const store = new ReviewDraftStore(async () => initial, write)
    await store.load()
    store.update((d) => ({ ...d, viewedHunks: ['keep'] }))
    await expect(store.flush()).rejects.toThrow('offline')
    expect(store.snapshot.draft.viewedHunks).toEqual(['keep'])
    expect(store.snapshot.status).toBe('error')
    await store.flush()
    expect(write.mock.calls[1][0]).toBe(0)
    expect(store.snapshot.status).toBe('saved')
  })
  it('restores a persisted draft without writing an empty draft first', async () => {
    const write = vi.fn()
    const draft = { ...emptyReviewDraft(), viewedVersions: { 'a.ts': 'saved' } }
    const store = new ReviewDraftStore(async () => ({ Revision: 8, StateJSON: JSON.stringify(draft) }), write)
    await store.load()
    await store.flush()
    expect(store.snapshot.draft).toEqual(draft)
    expect(store.getRevision()).toBe(8)
    expect(write).not.toHaveBeenCalled()
  })
  it('keeps an unread draft blocked until loading succeeds', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(initial)
    const write = vi.fn()
    const store = new ReviewDraftStore(read, write)
    await store.load()
    expect(store.snapshot.loaded).toBe(false)
    expect(store.snapshot.status).toBe('error')
    await store.load()
    expect(store.snapshot.loaded).toBe(true)
    expect(store.snapshot.status).toBe('saved')
    expect(write).not.toHaveBeenCalled()
  })
  it('discards a conflicting local edit only on explicit reload and uses the fresh revision', async () => {
    const remote = { ...emptyReviewDraft(), viewedHunks: ['remote'] }
    const read = vi
      .fn()
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce({
        Revision: 3,
        StateJSON: JSON.stringify(remote),
      })
    const write = vi.fn().mockRejectedValueOnce(new Error('conflict')).mockResolvedValueOnce({
      Revision: 4,
      StateJSON: '{}',
    })
    const store = new ReviewDraftStore(read, write)
    await store.load()
    store.update((d) => ({ ...d, viewedHunks: ['local'] }))
    await expect(store.flush()).rejects.toThrow('conflict')
    expect(store.snapshot.draft.viewedHunks).toEqual(['local'])
    await store.load()
    await store.flush()
    expect(store.snapshot.draft).toEqual(remote)
    expect(write).toHaveBeenCalledTimes(1)
    store.update((d) => ({ ...d, viewedHunks: [...d.viewedHunks, 'next'] }))
    await store.flush()
    expect(write.mock.calls[1][0]).toBe(3)
    expect(store.getRevision()).toBe(4)
  })
  it('only marks idle saved or failed-load stores as evictable', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(initial)
    const write = vi
      .fn()
      .mockRejectedValueOnce(new Error('conflict'))
      .mockResolvedValueOnce({ ...initial, Revision: 1 })
    const store = new ReviewDraftStore(read, write)
    await store.load()
    expect(store.canEvict()).toBe(true)

    await store.load()
    expect(store.canEvict()).toBe(true)

    store.update((d) => ({ ...d, viewedHunks: ['pending'] }))
    expect(store.canEvict()).toBe(false)

    await expect(store.flush()).rejects.toThrow('conflict')
    expect(store.canEvict()).toBe(false)

    await store.flush()
    expect(store.canEvict()).toBe(true)
  })
})
