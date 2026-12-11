import { useEffect, useState } from 'react'
import { YakitAlert } from '@/components/yakitUI/YakitAlert/YakitAlert'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { SystemInfo } from '@/constants/hardware'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitManagedBrowser } from '@/services/electronBridge'
import type { QuestionRequest } from '../../interactive-ui/types'

export function YTrayHandoffButton({ request }: { request: QuestionRequest }) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [verified, setVerified] = useState<string>()
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const handoff = request._meta?.['com.yaklang/ytray-browser-handoff']
  const id = handoff && typeof handoff === 'object' && 'id' in handoff ? handoff.id : undefined
  const validId = typeof id === 'string' && /^[0-9a-f]{32}$/.test(id)
  const endpoint =
    SystemInfo.mode === 'local' && request.replyTo?.kind === 'tool' ? request.replyTo.endpointSha256 : undefined
  useEffect(() => {
    if (!endpoint || !validId || !yakitManagedBrowser?.isYTrayBrowserEndpoint) return
    let active = true
    void yakitManagedBrowser
      .isYTrayBrowserEndpoint(endpoint)
      .then((matches) => {
        if (active && matches) setVerified(endpoint)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [endpoint, validId])
  if (!endpoint || verified !== endpoint || !validId) return null
  const open = async () => {
    if (SystemInfo.mode !== 'local') return
    setOpening(true)
    setError('')
    try {
      await yakitManagedBrowser.openYTrayBrowserHandoff(id, endpoint)
    } catch (reason) {
      setError(String(reason))
    } finally {
      setOpening(false)
    }
  }
  return (
    <>
      <YakitButton type="outline2" size="small" loading={opening} onClick={open}>
        {t('AIBrowserHandoffCard.openBrowser', { browser: t('AIBrowserHandoffCard.browser') })}
      </YakitButton>
      {error && <YakitAlert type="error" message={error} />}
    </>
  )
}
