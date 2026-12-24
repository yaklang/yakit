import { emptyReviewDraft, type ReviewDraft } from './reviewState'
export interface StoredDraft {
  Revision: number
  StateJSON: string
}
export class ReviewDraftStore {
  snapshot: { draft: ReviewDraft; status: 'loading' | 'saved' | 'saving' | 'error'; error?: string; loaded: boolean } =
    {
      draft: emptyReviewDraft(),
      status: 'loading',
      loaded: false,
    }
  private listeners = new Set<() => void>()
  private revision = 0
  private generation = 0
  private savedGeneration = 0
  private running?: Promise<void>
  private loading?: Promise<void>
  private timer?: ReturnType<typeof setTimeout>
  constructor(
    private read: () => Promise<StoredDraft>,
    private write: (revision: number, draft: ReviewDraft) => Promise<StoredDraft>,
  ) {}
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  getSnapshot = () => this.snapshot
  private publish(next: typeof this.snapshot) {
    this.snapshot = next
    this.listeners.forEach((fn) => fn())
  }
  load = (): Promise<void> => {
    if (this.loading) return this.loading
    if (!this.snapshot.loaded && this.snapshot.status !== 'loading') {
      this.publish({ ...this.snapshot, status: 'loading', error: undefined })
    }
    this.loading = (async () => {
      try {
        const result = await this.read()
        this.revision = Number(result.Revision)
        this.generation = this.savedGeneration = 0
        this.publish({ draft: JSON.parse(result.StateJSON), status: 'saved', loaded: true })
      } catch (error) {
        this.publish({ ...this.snapshot, status: 'error', error: String(error) })
      } finally {
        this.loading = undefined
      }
    })()
    return this.loading
  }
  update = (change: (draft: ReviewDraft) => ReviewDraft) => {
    this.generation++
    this.publish({ ...this.snapshot, draft: change(this.snapshot.draft), status: 'saving' })
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.flush().catch(() => {})
    }, 400)
  }
  flush = (): Promise<void> => {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.running) return this.running
    this.running = this.save().finally(() => {
      this.running = undefined
    })
    return this.running
  }
  private async save() {
    while (this.savedGeneration !== this.generation) {
      const generation = this.generation
      const draft = this.snapshot.draft
      try {
        const result = await this.write(this.revision, draft)
        this.revision = Number(result.Revision)
        this.savedGeneration = generation
        this.publish({
          ...this.snapshot,
          status: generation === this.generation ? 'saved' : 'saving',
          error: undefined,
        })
      } catch (error) {
        this.publish({ ...this.snapshot, status: 'error', error: String(error) })
        throw error
      }
    }
  }
  canEvict = () => !this.running && !this.loading && !this.timer && this.savedGeneration === this.generation
  getRevision = () => this.revision
}
