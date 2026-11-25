import { describe, expect, it, vi } from 'vitest'
import { deliverReview, reuseReviewSubmission } from '../submission'
import type { ReviewSubmissionReceipt } from '../submission'
const receipt: ReviewSubmissionReceipt = {
  request: {
    Review: { SessionID: 's', ProjectIndex: 0, Range: 'session' },
    Revision: 4,
    ComparisonVersion: 'v1',
    SuggestionIDs: ['one'],
    SubmissionID: 'fixed-id',
  },
}
describe('review delivery', () => {
  it('recovers accepted but unsaved deselection without suppressing edited or reselected suggestions', () => {
    const accepted: ReviewSubmissionReceipt = {
      ...receipt,
      result: { SubmissionID: 'fixed-id', Status: 'accepted', Message: '' },
    }
    expect(reuseReviewSubmission(accepted, 4, 'v1', ['one'])).toBe(true)
    expect(reuseReviewSubmission(accepted, 5, 'v1', ['one'])).toBe(false)
    expect(reuseReviewSubmission(accepted, 4, 'v2', ['one'])).toBe(false)
    expect(reuseReviewSubmission(accepted, 4, 'v1', ['two'])).toBe(false)
  })
  it('keeps an uncertain delivery identity even if the draft was edited afterwards', () => {
    expect(reuseReviewSubmission(receipt, 5, 'v2', ['two'])).toBe(true)
  })
  it('records the ID before sending and keeps it when the response is lost', async () => {
    const order: string[] = []
    const persist = vi.fn(() => {
      order.push('persist')
    })
    const send = vi.fn(async () => {
      order.push('send')
      throw new Error('connection lost')
    })
    const unknown = await deliverReview(receipt, persist, send)
    expect(order).toEqual(['persist', 'send', 'persist'])
    expect(unknown.result?.Status).toBe('outcome-unknown')
    const retry = vi.fn().mockResolvedValue({ Status: 'queued', SubmissionID: 'fixed-id', Message: '' })
    const confirmed = await deliverReview(unknown, persist, retry)
    expect(retry).toHaveBeenCalledWith(receipt.request)
    expect(confirmed.result?.Status).toBe('queued')
  })
  it('does not invoke IPC when the local receipt cannot be persisted', async () => {
    const send = vi.fn()
    await expect(
      deliverReview(
        receipt,
        () => {
          throw new Error('storage full')
        },
        send,
      ),
    ).rejects.toThrow('storage full')
    expect(send).not.toHaveBeenCalled()
  })
})
