import { type FC, useEffect, useRef, useState } from 'react'
import type { AICustomFileProps } from './type'
import { useNodeViewContext } from '@prosemirror-adapter/react'
import { useMemoizedFn } from 'ahooks'
import styles from './AICustomFile.module.scss'
import classNames from 'classnames'

import { toAtomFileUrl } from '@/utils/atomFileUrl'
import { yakitNotify } from '@/utils/notification'
import { randomString } from '@/utils/randomUtil'
import { Image, Progress } from 'antd'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'

const { ipcRenderer } = window.require('electron')

export const AICustomFile: FC<AICustomFileProps> = (props) => {
  const { sessionId, chatDataStoreKey } = props
  const { node, contentRef, view, getPos, setAttrs } = useNodeViewContext()
  const { t } = useI18nNamespaces(['aiAgent'])

  const savedPreview = useRef<{ path: string; url: string }>()
  const [progress, setProgress] = useState<number>(0)
  const [previewImages, setPreviewImages] = useState<Array<{ src: string; alt: string }>>([])
  const [previewIndex, setPreviewIndex] = useState<number>()

  const { editable } = view
  const { src, alt } = node.attrs
  useEffect(() => {
    if (!editable || !src?.startsWith('blob:')) return
    if (!chatDataStoreKey) {
      yakitNotify('error', '图片保存失败: 无法识别当前 AI 存储路径')
      return
    }

    const token = randomString(8)
    const controller = new AbortController()
    const { signal } = controller
    const save = async () => {
      const response = await fetch(src, { signal })
      const blob = await response.blob()
      const buffer = new Uint8Array(await blob.arrayBuffer())
      if (signal.aborted) return
      setProgress(0)
      const suffix = blob.type.split('/')[1] || 'png'
      const filename = `image_${Date.now()}_${token}.${suffix}`
      const path = await ipcRenderer.invoke(
        'save-ai-image',
        { buffer, filename, sessionID: sessionId, chatDataStoreKey },
        token,
      )

      const commit = () => {
        if (signal.aborted || view.isDestroyed) return
        const pos = getPos()
        if (pos === undefined || view.state.doc.nodeAt(pos)?.attrs.src !== src) return
        // 等输入法提交并同步选区后，再一次性写回文件名和路径。
        if (view.composing) {
          view.dom.addEventListener('compositionend', () => requestAnimationFrame(commit), { once: true, signal })
          return
        }
        savedPreview.current = { path, url: src }
        setAttrs({ src: path, alt: filename })
      }
      commit()
    }

    ipcRenderer.on(`save-ai-image-progress-${token}`, (_event, value: number) => setProgress(value))
    save().catch((error) => {
      if (!signal.aborted) {
        setProgress(0)
        yakitNotify('error', `图片上传失败: ${error}`)
      }
    })
    return () => {
      controller.abort()
      ipcRenderer.removeAllListeners(`save-ai-image-progress-${token}`)
    }
  }, [editable, src, chatDataStoreKey, sessionId, view, getPos, setAttrs])

  const isUpdate = progress > 0 && progress < 100
  const preview = savedPreview.current
  const showSrc = preview && preview.path === src ? preview.url : src
  const imageSrc = showSrc ? (showSrc.startsWith('blob:') ? showSrc : toAtomFileUrl(showSrc)) : ''
  const imageAlt = alt || t('AIMilkdownInput.previewImage')
  /** 收集同一文档里的全部图片，预览时可左右切换 */
  const openPreview = useMemoizedFn(() => {
    const images: Array<{ src: string; alt: string }> = []
    view.state.doc.descendants((child) => {
      if (child.type !== node.type) return
      const src = child.attrs.src
      if (!src) return
      images.push({
        src: child === node ? imageSrc : src.startsWith('blob:') ? src : toAtomFileUrl(src),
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
}
