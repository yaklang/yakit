import { useEffect, useState } from 'react'
import { YakitAlert } from '@/components/yakitUI/YakitAlert/YakitAlert'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { callBrowserExtensionCapability } from '@/pages/browserExtension/browserExtensionClient'
import type { BrowserHandoffCardData } from '../../hooks/aiRender'
import styles from './QuestionCard.module.scss'

interface HandoffPresentation {
  state: 'waiting_for_user' | 'not_found' | 'page_changed' | 'completed' | 'cancelled'
  dataUrl?: string
}

const QR_IMAGE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/

export function BrowserHandoffDetails({ handoff, disabled }: { handoff: BrowserHandoffCardData; disabled: boolean }) {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [presentation, setPresentation] = useState<HandoffPresentation>()
  const [qrError, setQrError] = useState('')
  const [openError, setOpenError] = useState('')
  const [opening, setOpening] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const { handoffId, deviceId, reason } = handoff

  useEffect(() => {
    if (reason !== 'qr_code') return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const read = async () => {
      try {
        const next = await callBrowserExtensionCapability<HandoffPresentation>(
          deviceId,
          'browser.handoff.presentation.get',
          { handoffId },
          20_000,
        )
        if (!active) return
        setQrError('')
        setPresentation({ state: next.state, dataUrl: QR_IMAGE.test(next.dataUrl || '') ? next.dataUrl : undefined })
        if (next.state === 'completed' || next.state === 'cancelled') return
      } catch (error) {
        if (!active) return
        setPresentation(undefined)
        setQrError(String(error))
      }
      timer = setTimeout(() => void read(), 2_000)
    }
    void read()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [deviceId, handoffId, reason, refresh])

  const open = async () => {
    setOpening(true)
    setOpenError('')
    try {
      await callBrowserExtensionCapability(deviceId, 'browser.handoff.focus', { handoffId }, 20_000)
    } catch (error) {
      setOpenError(String(error))
    } finally {
      setOpening(false)
    }
  }
  const browser = t('AIBrowserHandoffCard.browser')
  const qrMessage =
    presentation?.state === 'page_changed'
      ? t('AIBrowserHandoffCard.pageChanged', { browser })
      : presentation
        ? t('AIBrowserHandoffCard.notFound')
        : t('AIBrowserHandoffCard.locating')
  const qrPending = reason === 'qr_code' && presentation?.state !== 'completed' && presentation?.state !== 'cancelled'

  return (
    <div className={styles.browserHandoffDetails}>
      {qrPending && !qrError && (
        <div className={styles.browserHandoffQr}>
          {presentation?.dataUrl ? (
            <>
              <img src={presentation.dataUrl} alt={t('AIBrowserHandoffCard.qrAlt', { browser })} />
              <span>{t('AIBrowserHandoffCard.localOnly')}</span>
            </>
          ) : (
            <span role="status">{qrMessage}</span>
          )}
        </div>
      )}
      {(openError || qrError) && <YakitAlert type="error" message={openError || qrError} />}
      <div className={styles.questionActionGroup}>
        <YakitButton type="outline2" size="small" disabled={disabled} loading={opening} onClick={() => void open()}>
          {t('AIBrowserHandoffCard.openBrowser', { browser })}
        </YakitButton>
        {qrPending && (
          <YakitButton type="text2" size="small" disabled={disabled} onClick={() => setRefresh((value) => value + 1)}>
            {t('AIBrowserHandoffCard.refresh')}
          </YakitButton>
        )}
      </div>
    </div>
  )
}
