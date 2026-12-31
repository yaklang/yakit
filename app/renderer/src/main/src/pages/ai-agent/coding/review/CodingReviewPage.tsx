import { useEffect, useMemo, useRef, useState } from 'react'
import { useStartAIChat } from '@/pages/ai-re-act/hooks/useStartAIChat'
import { prepareReviewSession } from './prepareReviewSession'
import {
  createReviewSubmission,
  deliverReview,
  reuseReviewSubmission,
  type ReviewSubmissionReceipt,
} from './submission'
import { Spin } from '@yakit-libs/yakit-ui'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { getPathBaseName } from '@/utils/str'
import CodingReviewPanel, { type CodingReviewPanelProps } from './CodingReviewPanel'
import { comparisonFiles, submitReview } from './api'
import type { ComparisonRequest, ReviewRequest } from './api'
import { useReviewComparison } from './useReviewComparison'
import { useReviewDraft } from './useReviewDraft'
import styles from './CodingReviewPreview.module.scss'

const directoryLabel = (path: string) => getPathBaseName(path.replace(/[\\/]+$/, '') || path)

export default function CodingReviewPage({
  sessionID,
  sourceDirs,
  onClose,
}: {
  sessionID: string
  sourceDirs?: string[]
  onClose: () => void
}) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [project, setProject] = useState(0)
  const [range, setRange] = useState<ComparisonRequest['Range']>('auto')
  const [commit, setCommit] = useState('')
  const request = { SessionID: sessionID, ProjectIndex: project, Range: range, Commit: commit }
  const { data, loading, error, refresh } = useReviewComparison(request)
  const files = useMemo(() => (data ? comparisonFiles(data) : []), [data?.Files])
  const effectiveRange = data?.Range || range
  const committed = effectiveRange === 'branch' || effectiveRange === 'commit'
  const baseRef = data?.BaseRef?.replace(/^refs\/(heads|remotes)\//, '')
  const toolbar = (
    <div className={styles.comparisonControls}>
      <YakitSelect
        aria-label={t('CodingReview.projectDirectory')}
        value={project}
        wrapperStyle={{ width: 'clamp(110px, 14cqw, 190px)' }}
        options={(data?.ProjectDirs ?? []).map((dir, index) => ({
          value: index,
          label: directoryLabel(sourceDirs?.[index] || dir),
          title: dir,
        }))}
        onChange={(index) => {
          setProject(index)
          setRange('auto')
          setCommit('')
        }}
      />
      <YakitSelect
        aria-label={t('CodingReview.comparisonRange')}
        value={effectiveRange === 'commit' ? commit : effectiveRange}
        wrapperStyle={{ width: 'clamp(184px, 18cqw, 230px)' }}
        onChange={(value) => {
          if (value === 'session' || value === 'working' || value === 'branch') {
            setRange(value)
            setCommit('')
          } else {
            setRange('commit')
            setCommit(value)
          }
        }}
        options={[
          ...(data?.IsGit && data.Head ? [{ value: 'branch', label: t('CodingReview.rangeBranch') }] : []),
          { value: 'session', label: t('CodingReview.rangeSession') },
          ...(data?.IsGit
            ? [
                { value: 'working', label: t('CodingReview.rangeWorking') },
                ...(data.Commits ?? []).map((c) => ({ value: c.ID, label: `${c.ID.slice(0, 8)} · ${c.Title}` })),
              ]
            : []),
        ]}
      />
      <YakitButton type="outline2" loading={loading} onClick={refresh}>
        {t('CodingReview.refresh')}
      </YakitButton>
      {data?.Base && (
        <span className={styles.revisions} title={`${baseRef || ''} ${data.Base} → ${data.Head}`}>
          {baseRef && baseRef !== data.Base && `${baseRef} · `}
          {data.Base.slice(0, 8)} → {committed ? data.Head.slice(0, 8) : t('CodingReview.currentFiles')}
        </span>
      )}
    </div>
  )
  return (
    <div className={styles.connectedReview}>
      {error ? (
        <div role="alert" className={styles.reviewError}>
          {error}
          <YakitButton onClick={refresh}>{t('CodingReview.retry')}</YakitButton>
          {range !== 'auto' && (
            <YakitButton
              onClick={() => {
                setRange('auto')
                setCommit('')
              }}
            >
              {t('CodingReview.resetRange')}
            </YakitButton>
          )}
          <YakitButton onClick={onClose}>{t('CodingReview.close')}</YakitButton>
        </div>
      ) : !data ? (
        <div className={styles.empty}>
          <Spin />
          <span>{t('CodingReview.loading')}</span>
          <YakitButton onClick={onClose}>{t('CodingReview.close')}</YakitButton>
        </div>
      ) : (
        <>
          {data.Range === 'session' && data.BaselineLate && (
            <div role="status" className={styles.reviewNotice}>
              {t('CodingReview.lateBaseline')}
            </div>
          )}
          {data.Range === 'session' && data.InitialDirty && (
            <div role="status" className={styles.reviewNotice}>
              {t('CodingReview.initialDirty')}
            </div>
          )}
          <SavedReviewContent
            key={`${sessionID}:${project}:${data.Range}:${commit}`}
            request={{ ...request, Range: data.Range }}
            files={files}
            onClose={onClose}
            toolbar={toolbar}
            comparisonVersion={data.Version}
          />
        </>
      )}
    </div>
  )
}

function SavedReviewContent({ request, ...props }: CodingReviewPanelProps & { request: ReviewRequest }) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const { draft, status, error, loaded, store } = useReviewDraft(request)
  const receiptKey = `coding-review-submission:${JSON.stringify(request)}`
  const [receipt, setReceipt] = useState<ReviewSubmissionReceipt | undefined>(() => {
    try {
      return JSON.parse(localStorage.getItem(receiptKey) || 'null') ?? undefined
    } catch {
      return undefined
    }
  })
  const startChat = useStartAIChat()
  const submission = useRef<AbortController>()
  useEffect(() => () => submission.current?.abort(), [])
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [sendNotice, setSendNotice] = useState('')
  const persistReceipt = (value: ReviewSubmissionReceipt) => {
    localStorage.setItem(receiptKey, JSON.stringify(value))
    setReceipt(value)
  }
  const send = async (ids: string[]) => {
    if (submission.current) return
    const controller = new AbortController()
    submission.current = controller
    setSending(true)
    setSendError('')
    setSendNotice('')
    try {
      await store.flush()
      if (store.snapshot.status !== 'saved') throw new Error(t('CodingReview.saveBeforeSend'))
      if (controller.signal.aborted) return
      const revision = store.getRevision()
      const pending = reuseReviewSubmission(receipt, revision, props.comparisonVersion, ids)
      const intent =
        pending && receipt
          ? receipt
          : {
              request: createReviewSubmission(request, revision, props.comparisonVersion!, ids),
            }
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(45000)])
      const ready = await prepareReviewSession(request.SessionID, startChat, signal)
      if (controller.signal.aborted) return
      if (!ready || signal.aborted) throw new Error(t('CodingReview.connectionFailed'))
      if (store.snapshot.status !== 'saved' || store.getRevision() !== revision)
        throw new Error(t('CodingReview.draftChanged'))
      const result = await deliverReview(intent, persistReceipt, submitReview)
      if (result.result?.Status === 'accepted' || result.result?.Status === 'queued') {
        const requestedIds = [...ids].sort()
        const matchesCurrent =
          result.request.Revision === revision &&
          result.request.ComparisonVersion === props.comparisonVersion &&
          result.request.SuggestionIDs.length === requestedIds.length &&
          result.request.SuggestionIDs.every((id, index) => id === requestedIds[index])
        store.update((d) => ({
          ...d,
          suggestions: d.suggestions.map((item) =>
            result.request.SuggestionIDs.includes(item.id) ? { ...item, selected: false } : item,
          ),
        }))
        if (!matchesCurrent) {
          await store.flush()
          if (!controller.signal.aborted) setSendNotice(t('CodingReview.previousSubmissionConfirmed'))
          return
        }
        // The receipt is durable. A slow draft save must not keep the user away
        // from a running response or close a different review after navigation.
        if (!controller.signal.aborted) props.onClose?.()
        await store.flush()
      }
    } catch (error) {
      setSendError(error instanceof Error ? error.message : String(error))
    } finally {
      submission.current = undefined
      setSending(false)
    }
  }
  if (status === 'loading')
    return (
      <div className={styles.empty}>
        <Spin />
        <span>{t('CodingReview.loading')}</span>
        <YakitButton onClick={props.onClose}>{t('CodingReview.close')}</YakitButton>
      </div>
    )
  if (!loaded)
    return (
      <div role="alert" className={styles.empty}>
        <span>{error}</span>
        <YakitButton
          onClick={() => {
            void store.load()
          }}
        >
          {t('CodingReview.retry')}
        </YakitButton>
        <YakitButton onClick={props.onClose}>{t('CodingReview.close')}</YakitButton>
      </div>
    )
  const deliveryStatus = receipt?.result?.Status
  const retryCurrentDraft =
    deliveryStatus !== 'failed' ||
    (status === 'saved' &&
      receipt?.request.Revision === store.getRevision() &&
      receipt.request.ComparisonVersion === props.comparisonVersion)
  const message = receipt?.result?.Message
  const disconnected = deliveryStatus === 'failed' && message?.startsWith('wait running aireact session timeout:')
  return (
    <CodingReviewPanel
      {...props}
      draftState={draft}
      onDraftChange={store.update}
      onSend={send}
      sending={sending}
      draftToolbar={
        <>
          <div role="status" className={error ? styles.reviewError : styles.reviewNotice}>
            {t(`CodingReview.draftStatus.${status}`)}
            {error && (
              <>
                <span>{error}</span>
                <YakitButton
                  onClick={() => {
                    void store.flush().catch(() => {})
                  }}
                >
                  {t('CodingReview.retry')}
                </YakitButton>
                <YakitPopconfirm
                  title={t('CodingReview.reloadConfirm')}
                  onConfirm={() => {
                    setSendError('')
                    setSendNotice('')
                    return store.load()
                  }}
                >
                  <YakitButton>{t('CodingReview.reloadDraft')}</YakitButton>
                </YakitPopconfirm>
              </>
            )}
          </div>
          {sendError && (
            <div role="alert" className={styles.reviewError}>
              {sendError}
            </div>
          )}
          {sendNotice && !sendError && (
            <div role="status" className={styles.reviewNotice}>
              {sendNotice}
            </div>
          )}
          {receipt && retryCurrentDraft && !sendError && !sendNotice && (
            <div role="status" className={styles.delivery}>
              <span>
                {disconnected
                  ? t('CodingReview.sessionDisconnected')
                  : t(`CodingReview.deliveryStatus.${deliveryStatus ?? 'outcome-unknown'}`)}
              </span>
              {!disconnected && message && <span>{message}</span>}
              {(!deliveryStatus || deliveryStatus === 'failed' || deliveryStatus === 'outcome-unknown') && (
                <YakitButton
                  loading={sending}
                  onClick={() => {
                    void send(receipt.request.SuggestionIDs)
                  }}
                >
                  {t('CodingReview.checkDelivery')}
                </YakitButton>
              )}
              {deliveryStatus === 'failed' && (
                <YakitButton
                  disabled={sending}
                  type="outline2"
                  onClick={() => {
                    localStorage.removeItem(receiptKey)
                    setReceipt(undefined)
                  }}
                >
                  {t('CodingReview.editAndRetry')}
                </YakitButton>
              )}
            </div>
          )}
        </>
      }
    />
  )
}
