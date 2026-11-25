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
})
