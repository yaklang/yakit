import React, { useRef, useState } from 'react'
import { Trans } from 'react-i18next'
import { ArrowUpOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitAlert } from '@/components/yakitUI/YakitAlert/YakitAlert'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { handleOpenFileSystemDialog } from '@/utils/fileSystemDialog'
import { yakitNotify } from '@/utils/notification'
import { grpcMITMV2ReplaceLargeRequestFile, type MITMV2ReplaceLargeRequestFileResponse } from './utils'
import type { LargeRequestReplacementMarker } from './largeMultipartReplacement'
import styles from './MITMManual.module.scss'

const formatReplacementFileSize = (size: number): string => {
  if (size < 1024) return `${size}B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)}KB`
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)}MB`
  return `${(size / 1024 / 1024 / 1024).toFixed(1)}GB`
}

interface LargeRequestFileReplaceModalProps {
  /** MITM 手动劫持模式需要 taskID；Web Fuzzer 模式不需要。 */
  taskID?: string
  marker: LargeRequestReplacementMarker
  onCancel: () => void
  onComplete: (result: MITMV2ReplaceLargeRequestFileResponse) => void
  /** 两种模式都将 GUI 本地文件分块上传到当前引擎；fuzzer 模式再把返回的引擎路径写入工作副本。 */
  mode?: 'mitm' | 'fuzzer'
}

export const LargeRequestFileReplaceModal: React.FC<LargeRequestFileReplaceModalProps> = React.memo((props) => {
  const { taskID, marker, onCancel, onComplete, mode = 'mitm' } = props
  const { t } = useI18nNamespaces(['mitm'])
  const [filePath, setFilePath] = useState('')
  const [fileSize, setFileSize] = useState<number>()
  const [loading, setLoading] = useState(false)
  const fileRequestId = useRef(0)

  const rememberFile = (path: string, knownSize?: number) => {
    const requestId = ++fileRequestId.current
    setFilePath(path)
    if (knownSize !== undefined) {
      setFileSize(knownSize)
      return
    }
    setFileSize(undefined)
    window
      .require('electron')
      .ipcRenderer.invoke('fetch-file-info-by-path', path)
      .then((info: { size?: number }) => {
        if (fileRequestId.current !== requestId) return
        setFileSize(Number(info?.size) || 0)
      })
      .catch(() => {
        if (fileRequestId.current !== requestId) return
        setFileSize(undefined)
      })
  }

  const pickFile = async () => {
    if (loading) return
    const data = await handleOpenFileSystemDialog({
      title: t('MITMManual.select_replacement_file'),
      properties: ['openFile'],
    })
    const path = data.filePaths?.[0]
    if (path) rememberFile(path)
  }

  const onDropFile = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (loading) return
    const file = event.dataTransfer.files?.[0] as (File & { path?: string }) | undefined
    if (file?.path) rememberFile(file.path, file.size)
  }

  const replaceFile = async () => {
    if (!filePath) {
      yakitNotify('warning', t('MITMManual.select_replacement_file'))
      return
    }
    setLoading(true)
    try {
      let result: MITMV2ReplaceLargeRequestFileResponse
      if (mode === 'fuzzer') {
        const uploaded = await window.require('electron').ipcRenderer.invoke('UploadToTemporaryFile', {
          FilePath: filePath,
        })
        if (!uploaded?.FileName) {
          throw new Error('Yak engine did not return a temporary file path')
        }
        result = { Filename: uploaded.FileName, Size: Number(uploaded.Size) || 0 }
      } else {
        if (!taskID) {
          throw new Error('MITM mode requires taskID')
        }
        result = await grpcMITMV2ReplaceLargeRequestFile({
          TaskID: taskID,
          ReplaceBody: marker.kind === 'body',
          PartIndex: marker.kind === 'multipart' ? marker.partIndex : undefined,
          FilePath: filePath,
        })
      }
      yakitNotify('success', t('MITMManual.replace_large_file_uploaded'))
      const displayName = filePath.replace(/\\/g, '/').split('/').pop() || filePath
      onComplete({ ...result, DisplayName: displayName })
    } finally {
      setLoading(false)
    }
  }

  const selectedText = !filePath
    ? t('MITMManual.click_to_select_local_file')
    : fileSize === undefined
      ? t('MITMManual.selected_replacement_file_path', { path: filePath })
      : t('MITMManual.selected_replacement_file', {
          path: filePath,
          size: formatReplacementFileSize(fileSize),
        })

  return (
    <div className={styles['large-request-replace-modal']}>
      <div className={styles['large-request-replace-body']}>
        <YakitAlert
          type="warning"
          showIcon
          closable={false}
          message={
            <Trans
              i18nKey={
                marker.kind === 'body'
                  ? 'MITMManual.replace_large_body_warning'
                  : 'MITMManual.replace_large_file_warning'
              }
              ns="mitm"
              values={{ fileTag: '{{file(...)}}' }}
              components={{ code: <code className={styles['large-request-replace-code']} /> }}
            />
          }
        />
        <div>
          <div className={styles['large-request-replace-label']}>{t('MITMManual.select_replacement_file_title')}</div>
          <div
            className={styles['large-request-replace-dragger']}
            data-disabled={loading || undefined}
            role="button"
            tabIndex={loading ? -1 : 0}
            onClick={pickFile}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                pickFile()
              }
            }}
            onDragOver={(event) => {
              event.preventDefault()
              event.stopPropagation()
            }}
            onDrop={onDropFile}
          >
            <div className={styles['large-request-replace-icon']}>
              <ArrowUpOutlined color="currentColor" />
            </div>
            <div className={styles['large-request-replace-selected']}>{selectedText}</div>
            <div className={styles['large-request-replace-hint']}>{t('MITMManual.replace_large_file_stream_hint')}</div>
          </div>
        </div>
      </div>
      <div className={styles['large-request-replace-actions']}>
        {marker.kind === 'multipart' && (
          <span className={styles['large-request-replace-boundary']}>{t('MITMManual.keep_multipart_boundary')}</span>
        )}
        <div className={styles['large-request-replace-buttons']}>
          <YakitButton type="outline2" disabled={loading} onClick={onCancel}>
            {t('MITMManual.cancel')}
          </YakitButton>
          <YakitButton type="primary" loading={loading} onClick={replaceFile}>
            {t('MITMManual.confirm_replace')}
          </YakitButton>
        </div>
      </div>
    </div>
  )
})
