import type { StoredDraft } from './draftStore'
import type { ReviewDraft } from './reviewState'
import type { ReviewFile } from './model'
export type ReviewRange = 'branch' | 'session' | 'working' | 'commit'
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
  BaseRef?: string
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
    Version: string
    Hunks?: ReviewFile['hunks']
  }[]
  Commits: { ID: string; Title: string }[]
  InitialDirty: boolean
  BaselineLate: boolean
  IsGit: boolean
}
const { ipcRenderer } = window.require('electron')
export type ComparisonRequest = Omit<ReviewRequest, 'Range'> & { Range: ReviewRange | 'auto' }
export const getReviewComparison = (request: ComparisonRequest): Promise<ReviewComparison> =>
  ipcRenderer.invoke('GetAICodingReview', request)
export const comparisonFiles = (comparison: ReviewComparison): ReviewFile[] =>
  (comparison.Files ?? []).map((file) => ({
    path: file.Path,
    oldPath: file.OldPath,
    status: file.Status,
    before: file.Before,
    after: file.After,
    notice: file.Notice,
    version: file.Version,
    hunks: file.Hunks,
  }))

export const getReviewState = (Review: ReviewRequest): Promise<StoredDraft> =>
  ipcRenderer.invoke('GetAICodingReviewState', Review)
export const saveReviewState = (
  Review: ReviewRequest,
  ExpectedRevision: number,
  draft: ReviewDraft,
): Promise<StoredDraft> =>
  ipcRenderer.invoke('SaveAICodingReviewState', { Review, ExpectedRevision, StateJSON: JSON.stringify(draft) })

export interface ReviewSubmissionRequest {
  Review: ReviewRequest
  Revision: number
  ComparisonVersion: string
  SuggestionIDs: string[]
  SubmissionID: string
}
export interface ReviewSubmissionResult {
  SubmissionID: string
  Status: 'accepted' | 'queued' | 'failed' | 'outcome-unknown'
  Message: string
}
export const submitReview = (request: ReviewSubmissionRequest): Promise<ReviewSubmissionResult> =>
  ipcRenderer.invoke('SubmitAICodingReview', request)
