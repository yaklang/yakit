import React, { useEffect, useRef, useState } from 'react'
import type { AICustomFileProps } from './type'
import { useNodeViewContext } from '@prosemirror-adapter/react'
import { useCreation, useMemoizedFn } from 'ahooks'
import styles from './AICustomFile.module.scss'
import classNames from 'classnames'

import { toAtomFileUrl } from '@/utils/atomFileUrl'
import { yakitNotify } from '@/utils/notification'
import { randomString } from '@/utils/randomUtil'
import { Image, Progress } from 'antd'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'

const { ipcRenderer } = window.require('electron')

export const AICustomFile: React.FC<AICustomFileProps> = React.memo((props) => {
  const { sessionId, chatDataStoreKey } = props
  const { node, contentRef, view, selected, setAttrs } = useNodeViewContext()
  const { t } = useI18nNamespaces(['aiAgent'])

  const [showSrc, setShowSrc] = useState<string>('')
  const [progress, setProgress] = useState<number>(0)
  const [previewImages, setPreviewImages] = useState<Array<{ src: string; alt: string }>>([])
  const [previewIndex, setPreviewIndex] = useState<number>()

  const tokenRef = useRef<string>(randomString(8))
  const attrs = useCreation(() => {
    return node.attrs
  }, [node.attrs])
  const editable = useCreation(() => {
    return view.editable
  }, [view.editable])
  useEffect(() => {
    // blob:开头需要上传，其他情况直接展示
    if (editable && attrs?.src && attrs?.src.startsWith('blob')) {
      onSaveLocal(attrs?.src)
    } else {
      setShowSrc(attrs?.src)
    }
  }, [editable])

  const handleIpcFinish = useMemoizedFn((e, path: string) => {
    setProgress(100)
    setAttrs({ src: path })
    setShowSrc(path)
  })

  useEffect(() => {
    const token = tokenRef.current
    ipcRenderer.on(`save-ai-image-progress-${token}`, (e, progress: number) => {
      setProgress(progress)
    })
    ipcRenderer.on(`save-ai-image-finish-${token}`, handleIpcFinish)
    ipcRenderer.on(`save-ai-image-err-${token}`, (e, err) => {
      yakitNotify('error', `save-ai-image-err: ${err}`)
    })
    return () => {
      ipcRenderer.removeAllListeners(`save-ai-image-progress-${token}`)
      ipcRenderer.removeAllListeners(`save-ai-image-finish-${token}`)
      ipcRenderer.removeAllListeners(`save-ai-image-err-${token}`)
    }
  }, [])

  const onSaveLocal = useMemoizedFn(async (blobUrl: string) => {
    setShowSrc(blobUrl)
    try {
      const response = await fetch(blobUrl)
      const blob = await response.blob()

      const mimeType = blob.type || 'image/png'
      const suffix = mimeType.split('/')[1] || 'png'

      const arrayBuffer = await blob.arrayBuffer()
      const buffer = new Uint8Array(arrayBuffer)
      setProgress(0)
      const filename = `image_${Date.now()}.${suffix}`
      setAttrs({ alt: filename })
      if (!chatDataStoreKey) {
        yakitNotify('error', '图片保存失败: 无法识别当前 AI 存储路径')
        return
      }
      ipcRenderer.invoke(
        'save-ai-image',
        {
          buffer,
          filename,
          sessionID: sessionId,
          chatDataStoreKey,
        },
        tokenRef.current,
      )
    } catch (error) {
      yakitNotify('error', `图片上传失败: ${error}`)
    }
  })
  const isUpdate = useCreation(() => {
    return progress > 0 && progress < 100
  }, [progress])
  const imageSrc = showSrc ? (showSrc.startsWith('blob:') ? showSrc : toAtomFileUrl(showSrc)) : ''
  const imageAlt = attrs.alt || t('AIMilkdownInput.previewImage')
  /** 收集同一文档里的全部图片，预览时可左右切换 */
  const openPreview = useMemoizedFn(() => {
    const images: Array<{ src: string; alt: string }> = []
    view.state.doc.descendants((child) => {
      if (child.type !== node.type) return
      const src = child.attrs.src
      if (!src) return
      images.push({
        src: src.startsWith('blob:') ? src : toAtomFileUrl(src),
        alt: child.attrs.alt || t('AIMilkdownInput.previewImage'),
      })
    })
    if (!images.length) return
    const index = images.findIndex((image) => image.src === imageSrc)
    setPreviewImages(images)
    setPreviewIndex(index >= 0 ? index : 0)
  })

  return (
    <div
      className={classNames(styles['ai-custom-file'], {
        [styles['ai-custom-file-readonly']]: !editable,
        [styles['ai-custom-file-selected']]: selected,
        [styles['ai-custom-file-update']]: isUpdate,
      })}
      ref={contentRef}
      contentEditable={false}
    >
      {isUpdate && <Progress type="circle" percent={progress} className={styles['progress']} width={30} />}
      {imageSrc && (
        <button type="button" className={styles['image-preview-trigger']} aria-label={imageAlt} onClick={openPreview}>
          <img src={imageSrc} alt={imageAlt} />
        </button>
      )}
      {previewIndex !== undefined && (
        <div style={{ display: 'none' }}>
          <Image.PreviewGroup
            items={previewImages}
            preview={{
              visible: true,
              current: previewIndex,
              onChange: (current) => setPreviewIndex(current),
              onVisibleChange: (visible) => {
                if (!visible) setPreviewIndex(undefined)
              },
            }}
          />
        </div>
      )}
    </div>
  )
})
