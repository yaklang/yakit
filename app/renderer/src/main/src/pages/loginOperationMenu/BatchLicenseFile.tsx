import type { FC } from 'react'
import { useLockFn } from 'ahooks'
import moment from 'moment'
import { UploadOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { yakitDialog, yakitShell } from '@/services/electronBridge'
import { yakitNotify } from '@/utils/notification'
import { createLicenseBatchTemplate } from './licenseBatchTemplate'
import styles from './LicenseAdminPage.module.scss'

interface BatchLicenseFileProps {
  file?: File
  onChange: (file?: File) => void
  disabled: boolean
}

export const BatchLicenseFile: FC<BatchLicenseFileProps> = ({ file, onChange, disabled }) => {
  const { t } = useI18nNamespaces(['admin', 'yakitUi'])

  const selectFile = (files: FileList | null) => {
    if (disabled || !files?.length) return
    const selected = files[0]
    if (files.length !== 1 || !/\.xlsx$/i.test(selected.name) || !selected.size || selected.size > 10 * 1024 * 1024) {
      onChange(undefined)
      yakitNotify('error', t('BatchLicense.invalidFile'))
      return
    }
    if (selected.name.includes('\0') || !/^[^"\\/\r\n]+\.xlsx$/i.test(selected.name)) {
      onChange(undefined)
      yakitNotify('error', t('BatchLicense.invalidFileName'))
      return
    }
    onChange(selected)
  }

  const downloadTemplate = useLockFn(async () => {
    try {
      const { canceled, filePath } = await yakitDialog.saveFileSystemDialog({
        defaultPath: `${t('BatchLicense.templateName')}_${moment().format('YYYYMMDD_HHmmss')}.xlsx`,
        filters: [{ name: 'Excel', extensions: ['xlsx'] }],
      })
      if (canceled || !filePath) return
      const data = await createLicenseBatchTemplate(
        t('BatchLicense.templateSheet'),
        t('BatchLicense.templateInstructions'),
      )
      const status = await yakitDialog.writeFile({ route: filePath, data })
      if (status !== 'success') {
        yakitNotify('error', t('BatchLicense.templateSaveFailed'))
        return
      }
      try {
        await yakitShell.openSpecifiedFile(filePath)
      } catch {
        yakitNotify('warning', t('BatchLicense.templateRevealFailed', { path: filePath }))
      }
    } catch {
      yakitNotify('error', t('BatchLicense.templateSaveFailed'))
    }
  })

  return (
    <div className={styles['batch-file']}>
      <label
        className={styles['file-picker']}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          selectFile(e.dataTransfer.files)
        }}
      >
        <input
          type="file"
          accept=".xlsx"
          disabled={disabled}
          aria-label={t('BatchLicense.file')}
          onChange={(e) => {
            selectFile(e.target.files)
            e.target.value = ''
          }}
        />
        <UploadOutlined size={20} />
        {file ? (
          <>
            <span className="content-ellipsis" title={file.name}>
              {file.name}
            </span>
            <span>
              {Math.ceil(file.size / 1024)} KB · {t('YakitButton.replace')}
            </span>
          </>
        ) : (
          t('BatchLicense.chooseFile')
        )}
      </label>
      <div className={styles['file-actions']}>
        <YakitButton type="text" size="small" disabled={disabled} onClick={downloadTemplate}>
          {t('BatchLicense.downloadTemplate')}
        </YakitButton>
        {file && (
          <YakitButton type="text" size="small" colors="danger" disabled={disabled} onClick={() => onChange(undefined)}>
            {t('YakitButton.remove')}
          </YakitButton>
        )}
      </div>
      <div>{t('BatchLicense.fileHint')}</div>
    </div>
  )
}
