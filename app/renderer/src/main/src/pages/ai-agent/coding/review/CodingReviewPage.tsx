import { useMemo, useState } from 'react'
import {
  createReviewSubmission,
  deliverReview,
  reuseReviewSubmission,
  type ReviewSubmissionReceipt,
} from './submission'
import { Spin } from 'antd'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitPopconfirm } from '@/components/yakitUI/YakitPopconfirm/YakitPopconfirm'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import CodingReviewPanel from './CodingReviewPanel'
import { comparisonFiles, submitReview } from './api'
import type { ComparisonRequest, ReviewRequest } from './api'
import { useReviewComparison } from './useReviewComparison'
import { useReviewDraft } from './useReviewDraft'
import styles from './CodingReviewPreview.module.scss'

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
        wrapperStyle={{ width: 190 }}
        options={(data?.ProjectDirs ?? []).map((dir, index) => ({
          value: index,
          label: (sourceDirs?.[index] || dir).split(/[\\/]/).pop(),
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
        wrapperStyle={{ width: 230 }}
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

function SavedReviewContent({
  request,
  ...props
}: import('./CodingReviewPanel').CodingReviewPanelProps & { request: ReviewRequest }) {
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
              request: createReviewSubmission(request, store.getRevision(), props.comparisonVersion!, ids),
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
  if (status === 'loading')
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
