import type { ReviewFile } from './model'
export type ReviewRange = 'session' | 'working' | 'commit'
export interface ReviewRequest {
  SessionID: string
  ProjectIndex: number
  Range: ReviewRange
  Commit?: string
}
export interface ReviewComparison {
  SessionID: string
  WorkspaceID: string
  ProjectDirs: string[]
  ProjectIndex: number
  Base: string
  Head: string
  Version: string
  Range: ReviewRange
  Files: {
    Path: string
    OldPath: string
    Status: ReviewFile['status']
    Before: string
    After: string
    Notice: string
  }[]
  Commits: { ID: string; Title: string }[]
  InitialDirty: boolean
  BaselineLate: boolean
  IsGit: boolean
}
const { ipcRenderer } = window.require('electron')
export const getReviewComparison = (request: ReviewRequest): Promise<ReviewComparison> =>
  ipcRenderer.invoke('GetAICodingReview', request)
export const comparisonFiles = (comparison: ReviewComparison): ReviewFile[] =>
  (comparison.Files ?? []).map((file) => ({
    path: file.Path,
    oldPath: file.OldPath,
    status: file.Status,
    before: file.Before,
    after: file.After,
    notice: file.Notice,
  }))

export const getReviewState = (Review: ReviewRequest): Promise<import('./draftStore').StoredDraft> =>
  ipcRenderer.invoke('GetAICodingReviewState', Review)
export const saveReviewState = (
  Review: ReviewRequest,
  ExpectedRevision: number,
  draft: import('./reviewState').ReviewDraft,
): Promise<import('./draftStore').StoredDraft> =>
  ipcRenderer.invoke('SaveAICodingReviewState', { Review, ExpectedRevision, StateJSON: JSON.stringify(draft) })
