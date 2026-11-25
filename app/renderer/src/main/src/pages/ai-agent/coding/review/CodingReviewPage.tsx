import { useEffect, useMemo, useState } from 'react'
import { Spin } from 'antd'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import CodingReviewPanel from './CodingReviewPanel'
import { comparisonFiles } from './api'
import type { ReviewRange } from './api'
import type { ReviewFile } from './model'
import { useReviewComparison } from './useReviewComparison'
import { useReviewDraft } from './useReviewDraft'
import type { ReviewRequest } from './api'
import styles from './CodingReviewPreview.module.scss'

export default function CodingReviewPage({ sessionID, onClose }: { sessionID?: string; onClose: () => void }) {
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
        style={{ width: 190 }}
        options={(data?.ProjectDirs ?? []).map((dir, index) => ({
          value: index,
          label: dir.split(/[\\/]/).pop(),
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
        style={{ width: 230 }}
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
          {data.Base.slice(0, 8)} → {data.Head.slice(0, 8) || t('CodingReview.currentFiles')}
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
  const { draft, status, error, store } = useReviewDraft(request)
  if (status === 'loading' || loading)
    return (
      <div className={styles.empty}>
        <Spin />
        <span>{t('CodingReview.loading')}</span>
      </div>
    )
  return (
    <CodingReviewPanel
      {...props}
      draftState={draft}
      onDraftChange={store.update}
      draftToolbar={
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
            </>
          )}
        </div>
      }
    />
  )
}
