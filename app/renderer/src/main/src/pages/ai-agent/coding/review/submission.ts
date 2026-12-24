import { v5 as uuidv5 } from 'uuid'
import type { ReviewRequest, ReviewSubmissionRequest, ReviewSubmissionResult } from './api'
export interface ReviewSubmissionReceipt {
  request: ReviewSubmissionRequest
  result?: ReviewSubmissionResult
}
export function createReviewSubmission(
  review: ReviewRequest,
  revision: number,
  comparisonVersion: string,
  ids: string[],
): ReviewSubmissionRequest {
  const intent = {
    Review: {
      SessionID: review.SessionID,
      ProjectIndex: review.ProjectIndex,
      Range: review.Range,
      Commit: review.Commit ?? '',
    },
    Revision: revision,
    ComparisonVersion: comparisonVersion,
    SuggestionIDs: [...ids].sort(),
  }
  // The saved revision identifies the user's intent across restarts. Browser
  // storage is only a receipt cache, not the sole protection against duplicates.
  return {
    ...intent,
    SubmissionID: uuidv5(`memfit/coding-review:${JSON.stringify(intent)}`, uuidv5.URL),
  }
}
export function reuseReviewSubmission(
  receipt: ReviewSubmissionReceipt | undefined,
  revision: number,
  comparisonVersion: string | undefined,
  ids: string[],
) {
  if (!receipt) return false
  const status = receipt.result?.Status
  if (!status || status === 'outcome-unknown') return true
  if (status === 'failed' && ids.length !== receipt.request.SuggestionIDs.length) return false
  // Recover an accepted delivery whose deselection was not saved. A later edit
  // or explicit reselection has a new revision and is a new user intent.
  return (
    receipt.request.Revision === revision &&
    receipt.request.ComparisonVersion === comparisonVersion &&
    ids.every((id) => receipt.request.SuggestionIDs.includes(id))
  )
}
// Persist the ID before invoking IPC. Retrying a timeout queries the same intent,
// so a lost response cannot turn one click into two Agent tasks.
export async function deliverReview(
  receipt: ReviewSubmissionReceipt,
  persist: (receipt: ReviewSubmissionReceipt) => void,
  send: (request: ReviewSubmissionRequest) => Promise<ReviewSubmissionResult>,
) {
  persist(receipt)
  try {
    const result = await send(receipt.request)
    const saved = { ...receipt, result }
    persist(saved)
    return saved
  } catch (error) {
    const saved: ReviewSubmissionReceipt = {
      ...receipt,
      result: { SubmissionID: receipt.request.SubmissionID, Status: 'outcome-unknown', Message: String(error) },
    }
    persist(saved)
    return saved
  }
}
