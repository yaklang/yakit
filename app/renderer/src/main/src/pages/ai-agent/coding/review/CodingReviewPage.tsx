import { useEffect, useMemo, useState } from 'react'
import { v4 as uuid } from 'uuid'
import { deliverReview, reuseReviewSubmission, type ReviewSubmissionReceipt } from './submission'
import { Spin } from 'antd'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import CodingReviewPanel from './CodingReviewPanel'
import { comparisonFiles, submitReview } from './api'
import type { ReviewRange } from './api'
import type { ReviewFile } from './model'
import { useReviewComparison } from './useReviewComparison'
import { useReviewDraft } from './useReviewDraft'
import type { ReviewRequest } from './api'
import styles from './CodingReviewPreview.module.scss'

export default function CodingReviewPage({
  sessionID,
  sourceDirs,
  onClose,
}: {
  sessionID?: string
  sourceDirs?: string[]
  onClose: () => void
}) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [project, setProject] = useState(0)
  const [range, setRange] = useState<ReviewRange>('session')
  const [commit, setCommit] = useState('')
  const [fixtures, setFixtures] = useState<ReviewFile[]>([])
  const { data, loading, error, refresh } = useReviewComparison(
    sessionID ? { SessionID: sessionID, ProjectIndex: project, Range: range, Commit: commit } : undefined,
  )
  useEffect(() => {
    if (!sessionID && import.meta.env.DEV)
      import('./previewData').then((module) => setFixtures(module.reviewPreviewFiles))
  }, [sessionID])
  const files = useMemo(() => (data ? comparisonFiles(data) : fixtures), [data, fixtures])
  const toolbar = (
    <div className={styles.comparisonControls}>
      <YakitSelect
        aria-label={t('CodingReview.projectDirectory')}
        value={project}
        wrapperStyle={{ width: 190 }}
        options={(data?.ProjectDirs ?? []).map((dir, index) => ({
          value: index,
          label: (sourceDirs?.[index] || dir).split(/[\\/]/).pop(),
          title: dir,
        }))}
        onChange={(index) => {
          setProject(index)
          setRange('session')
          setCommit('')
        }}
      />
      <YakitSelect
        aria-label={t('CodingReview.comparisonRange')}
        value={range === 'commit' ? commit : range}
        wrapperStyle={{ width: 230 }}
        onChange={(value) => {
          if (value === 'session' || value === 'working') {
            setRange(value)
            setCommit('')
          } else {
            setRange('commit')
            setCommit(value)
          }
        }}
        options={[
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
      {data && (
        <span title={`${data.Base} → ${data.Head}`}>
          {data.Base.slice(0, 8)} → {range === 'commit' ? data.Head.slice(0, 8) : t('CodingReview.currentFiles')}
        </span>
      )}
    </div>
  )
  return (
    <div className={styles.connectedReview}>
      {error && (
        <div role="alert" className={styles.reviewError}>
          {error}
          <YakitButton onClick={refresh}>{t('CodingReview.retry')}</YakitButton>
        </div>
      )}
      {data?.BaselineLate && (
        <div role="status" className={styles.reviewNotice}>
          {t('CodingReview.lateBaseline')}
        </div>
      )}
      {data?.InitialDirty && range === 'session' && (
        <div role="status" className={styles.reviewNotice}>
          {t('CodingReview.initialDirty')}
        </div>
      )}
      {loading && !data ? (
        <div className={styles.empty}>
          <Spin />
          <span>{t('CodingReview.loading')}</span>
        </div>
      ) : (
        <ReviewContent
          key={`${sessionID}:${project}:${range}:${commit}`}
          request={
            sessionID ? { SessionID: sessionID, ProjectIndex: project, Range: range, Commit: commit } : undefined
          }
          loading={loading}
          files={files}
          onClose={onClose}
          previewOnly={!sessionID}
          toolbar={toolbar}
          comparisonVersion={data?.Version}
        />
      )}
    </div>
  )
}

function ReviewContent({
  request,
  loading,
  ...props
}: import('./CodingReviewPanel').CodingReviewPanelProps & { request?: ReviewRequest; loading: boolean }) {
  return request ? (
    <SavedReviewContent request={request} loading={loading} {...props} />
  ) : (
    <CodingReviewPanel {...props} />
  )
}
function SavedReviewContent({
  request,
  loading,
  ...props
}: import('./CodingReviewPanel').CodingReviewPanelProps & { request: ReviewRequest; loading: boolean }) {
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
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const persistReceipt = (value: ReviewSubmissionReceipt) => {
    localStorage.setItem(receiptKey, JSON.stringify(value))
    setReceipt(value)
  }
  const send = async (ids: string[]) => {
    if (sending) return
    setSending(true)
    setSendError('')
    try {
      await store.flush()
      if (store.snapshot.status !== 'saved') throw new Error(t('CodingReview.saveBeforeSend'))
      const pending = reuseReviewSubmission(receipt, store.getRevision(), props.comparisonVersion, ids)
      const intent =
        pending && receipt
          ? receipt
          : {
              request: {
                Review: request,
                Revision: store.getRevision(),
                ComparisonVersion: props.comparisonVersion!,
                SuggestionIDs: ids,
                SubmissionID: uuid(),
              },
            }
      const result = await deliverReview(intent, persistReceipt, submitReview)
      if (result.result?.Status === 'accepted' || result.result?.Status === 'queued') {
        store.update((d) => ({
          ...d,
          suggestions: d.suggestions.map((item) =>
            result.request.SuggestionIDs.includes(item.id) ? { ...item, selected: false } : item,
          ),
        }))
        await store.flush()
      }
    } catch (error) {
      setSendError(String(error))
    } finally {
      setSending(false)
    }
  }
  if (status === 'loading' || loading)
    return (
      <div className={styles.empty}>
        <Spin />
        <span>{t('CodingReview.loading')}</span>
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
                    void (store.getRevision() === 0 && !draft.suggestions.length ? store.load() : store.flush()).catch(
                      () => {},
                    )
                  }}
                >
                  {t('CodingReview.retry')}
                </YakitButton>
                <YakitPopconfirm title={t('CodingReview.reloadConfirm')} onConfirm={() => store.load()}>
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
          {receipt && (
            <div role="status" className={styles.reviewNotice}>
              {t(`CodingReview.deliveryStatus.${deliveryStatus ?? 'outcome-unknown'}`)}
              {receipt.result?.Message && <span>{receipt.result.Message}</span>}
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
