import { type ReactElement, useCallback, useRef, useState } from 'react'
import { type InputRef } from '@yakit-libs/yakit-ui'
import { ArrowUpRightOutlined, XOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '../YakitButton/YakitButton'
import { YakitInput } from '../YakitInput/YakitInput'
import { YakitPopover } from '../YakitPopover/YakitPopover'
import { YakitSelect } from '../YakitSelect/YakitSelect'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import {
  type BinaryTagKind,
  binaryTagNames,
  bytesToBase64,
  bytesToEscapedText,
  bytesToHex,
  isUtf8Bytes,
  readEncodedBytes,
  textToBytes,
} from './binaryFuzztag'
import styles from './BinaryFuzztagQuickEdit.module.scss'

interface BinaryFuzztagQuickEditProps {
  anchor: { left: number; top: number; width: number; height: number }
  initialData: Uint8Array
  initialKind: BinaryTagKind
  settings?: ReactElement
  onApply: (bytes: Uint8Array, kind: BinaryTagKind) => Promise<void>
  onAdvanced: (bytes: Uint8Array, kind: BinaryTagKind) => void
  onDelete: () => void
  onClose: (restoreFocus?: boolean) => void
}

type Format = 'hex' | 'text' | 'base64'

const FORMATS: Format[] = ['hex', 'text', 'base64']
const TAG_OPTIONS = Object.entries(binaryTagNames).map(([value, name]) => ({ value, label: `{{${name}(...)}}` }))
const PRESETS = [
  { hex: '00', label: '00 NULL' },
  { hex: '0d0a', label: '0d0a CRLF' },
  { hex: '09', label: '09 TAB' },
  { hex: 'deadbeef', label: 'deadbeef' },
  { hex: '61646d696e', label: '"admin"' },
]

export function BinaryFuzztagQuickEdit({
  anchor,
  initialData,
  initialKind,
  settings,
  onApply,
  onAdvanced,
  onDelete,
  onClose,
}: BinaryFuzztagQuickEditProps) {
  const { t } = useI18nNamespaces(['yakitUi'])
  const [kind, setKind] = useState(initialKind)
  const didFocusHex = useRef(false)
  const focusHex = useCallback((input: InputRef | null) => {
    // YakitInput 会在重渲染时重新传入 ref，只在打开快编时聚焦一次。
    if (!input || didFocusHex.current) return
    didFocusHex.current = true
    requestAnimationFrame(() => {
      input.focus({ preventScroll: true })
      input.select()
    })
  }, [])
  const [draft, setDraft] = useState<{ bytes: Uint8Array; format?: Format; input?: string; invalid?: boolean }>({
    bytes: initialData,
  })
  const [saving, setSaving] = useState(false)

  const { bytes, invalid } = draft
  const utfOk = isUtf8Bytes(bytes)
  const values: Record<Format, string> = {
    hex: bytesToHex(bytes),
    text: utfOk ? bytesToEscapedText(bytes) : t('YakitEditor.binaryQuickNonUtf8', { size: bytes.length }),
    base64: bytesToBase64(bytes),
  }
  const labels: Record<Format, string> = {
    hex: 'HEX',
    text: t('YakitEditor.binaryLosslessText'),
    base64: 'Base64',
  }
  const placeholders: Record<Format, string> = {
    hex: t('YakitEditor.binaryQuickHexPlaceholder'),
    text: t('YakitEditor.binaryQuickTextPlaceholder'),
    base64: t('YakitEditor.binaryQuickBase64Placeholder'),
  }

  const edit = (format: Format, input: string) => {
    const next = format === 'text' ? textToBytes(input) : readEncodedBytes(format, input)
    setDraft((current) => ({ format, input, bytes: next ?? current.bytes, invalid: next === null }))
  }
  const applyPreset = (hex: string) => {
    const next = readEncodedBytes('hex', hex)
    if (next) setDraft({ bytes: next })
  }

  return (
    <YakitPopover
      trigger="click"
      placement="bottomLeft"
      open
      arrow={false}
      styles={{ body: { padding: 0 } }}
      onOpenChange={(open) => {
        if (!open && !saving) onClose()
      }}
      content={
        <form
          className={styles['binary-quick-edit']}
          aria-label={t('YakitEditor.binaryQuickEdit')}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault()
          }}
          onSubmit={async (event) => {
            event.preventDefault()
            if (invalid || saving) return
            setSaving(true)
            try {
              await onApply(bytes, kind)
            } finally {
              setSaving(false)
            }
          }}
        >
          <header>
            <div className={styles['binary-quick-group']}>
              <strong>{t('YakitEditor.binaryQuickEdit')}</strong>
              <YakitSelect<BinaryTagKind>
                size="small"
                wrapperStyle={{ width: 148 }}
                aria-label={t('YakitEditor.binaryTagType')}
                value={kind}
                disabled={saving}
                options={TAG_OPTIONS}
                onChange={setKind}
                showSearch={false}
                virtual={false}
                getPopupContainer={(trigger) => trigger.parentElement ?? trigger}
              />
              <span className={styles['binary-quick-size']}>{bytes.length} B</span>
            </div>
            <div className={styles['binary-quick-group']}>
              {settings}
              <YakitButton
                size="small"
                type="outline1"
                icon={<ArrowUpRightOutlined size={12} />}
                iconPosition="end"
                disabled={invalid || saving}
                onClick={() => onAdvanced(bytes, kind)}
              >
                {t('YakitEditor.binaryQuickAdvanced')}
              </YakitButton>
              <YakitButton
                size="small"
                type="text2"
                aria-label={t('YakitEditor.binaryQuickClose')}
                icon={<XOutlined size={14} />}
                disabled={saving}
                onClick={() => onClose(true)}
              />
            </div>
          </header>
          <div className={styles['binary-quick-body']}>
            <div className={styles['binary-quick-fields']}>
              {FORMATS.map((format) => {
                const fieldInvalid = !!invalid && draft.format === format
                const locked = format === 'text' && !utfOk && draft.format !== 'text'
                return (
                  <label key={format}>
                    <div className={styles['binary-quick-label']}>
                      <span className={styles[`binary-quick-${format}`]}>{labels[format]}</span>
                      {fieldInvalid && (
                        <span className={styles['binary-quick-error']} role="alert">
                          {t('YakitEditor.binaryWorkspaceInvalidEncoding')}
                        </span>
                      )}
                      {locked && (
                        <span className={styles['binary-quick-lock']}>{t('YakitEditor.binaryQuickTextLocked')}</span>
                      )}
                    </div>
                    <YakitInput
                      size="small"
                      ref={format === 'hex' ? focusHex : undefined}
                      aria-label={labels[format]}
                      placeholder={placeholders[format]}
                      status={fieldInvalid ? 'error' : undefined}
                      disabled={saving || locked}
                      value={draft.format === format && !locked ? draft.input : values[format]}
                      onChange={(event) => edit(format, event.target.value)}
                      onBlur={() => {
                        if (format === 'text' && !utfOk) setDraft({ bytes })
                      }}
                    />
                  </label>
                )
              })}
            </div>
            <div className={styles['binary-quick-presets']}>
              <span>{t('YakitEditor.binaryQuickPresets')}</span>
              {PRESETS.map(({ hex, label }) => (
                <YakitButton key={hex} size="small" type="outline2" disabled={saving} onClick={() => applyPreset(hex)}>
                  {label}
                </YakitButton>
              ))}
            </div>
          </div>
          <footer>
            <YakitButton
              size="small"
              type="outline2"
              className={styles['binary-quick-delete']}
              disabled={saving}
              onClick={onDelete}
            >
              {t('YakitEditor.binaryQuickDelete')}
            </YakitButton>
            <YakitButton size="small" type="primary" htmlType="submit" loading={saving} disabled={invalid}>
              {t('YakitEditor.binaryQuickApply')}
            </YakitButton>
          </footer>
        </form>
      }
    >
      <span aria-hidden="true" style={{ position: 'absolute', pointerEvents: 'none', ...anchor }} />
    </YakitPopover>
  )
}
