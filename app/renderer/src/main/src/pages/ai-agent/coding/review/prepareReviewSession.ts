import { globalSessionEngine } from '@/pages/ai-re-act/hooks/ChatMultiSessionController'
import type { useStartAIChat } from '@/pages/ai-re-act/hooks/useStartAIChat'

// The long-lived chat stream must own the runtime. The short review RPC only
// attaches to it, so restoring the stream must never include the review prompt.
export async function prepareReviewSession(
  sessionId: string,
  startChat: ReturnType<typeof useStartAIChat>,
  signal: AbortSignal,
): Promise<boolean> {
  const engine = globalSessionEngine
  if (engine.isSessionClosing(sessionId)) await engine.whenSessionClosed(sessionId)
  if (signal.aborted || !engine.canStartExecutingSession(sessionId, true)) return false

  const ready = await new Promise<boolean>((resolve) => {
    let unsubscribe: (() => void) | undefined
    const finish = (ready: boolean) => {
      unsubscribe?.()
      signal.removeEventListener('abort', cancel)
      resolve(ready)
    }
    const cancel = () => finish(false)
    signal.addEventListener('abort', cancel, { once: true })
    const waitForHistory = () => {
      if (signal.aborted) return
      const session = engine.getSession(sessionId)
      if (!session) return cancel()
      const check = () => {
        const state = session.store.getState()
        if (!state.execute || engine.isSessionClosing(sessionId)) return cancel()
        // A channel is registered before pong. Wait for recovery_history too,
        // otherwise its replay can overwrite the first events from the review.
        if (!state.initLoading && !state.grpcLoadMoreLoading) finish(engine.isSessionReady(sessionId))
      }
      unsubscribe = session.store.subscribe(check)
      check()
    }
    if (engine.getSessionExecute(sessionId)) return waitForHistory()
    const started = startChat({ target: { kind: 'resume', sessionId }, qs: '' }, waitForHistory, cancel)
    if (!started) cancel()
  })
  // A failed handshake clears loading just before closing the stream.
  return ready && !signal.aborted && engine.getSessionExecute(sessionId) && !engine.isSessionClosing(sessionId)
}
