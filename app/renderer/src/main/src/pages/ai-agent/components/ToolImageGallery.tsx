import { type FC, useEffect, useState } from 'react'
import { Image } from 'antd'
import { useMemoizedFn } from 'ahooks'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { AIToolImageReference } from '@/pages/ai-re-act/hooks/aiRender'
import { grpcReadAIImage } from '../grpc'
import styles from './ToolImageGallery.module.scss'

const ToolImage: FC<{
  image: AIToolImageReference
  name: string
  variant: 'thumbnail' | 'original'
  onSrc?: (src: string) => void
  onError?: () => void
}> = ({ image, name, variant, onSrc, onError }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  const { sessionId, scope, resourceId } = image
  const fail = () => {
    setFailed(true)
    onError?.()
  }

  useEffect(() => {
    let active = true
    let url = ''
    grpcReadAIImage({ SessionID: sessionId, Scope: scope, ImageID: resourceId, Variant: variant })
      .then(({ Data, MIMEType }) => {
        if (!active) return
        if (!Data?.length || !MIMEType?.startsWith('image/')) {
          fail()
          return
        }
        url = URL.createObjectURL(new Blob([new Uint8Array(Data)], { type: MIMEType }))
        setSrc(url)
        onSrc?.(url)
      })
      .catch(() => {
        if (active) fail()
      })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [sessionId, scope, resourceId, variant])

  if (src && !failed) {
    return <img src={src} alt={variant === 'original' ? name : ''} onError={fail} />
  }
  return (
    <span className={styles.status}>
      {t(failed ? 'ToolInvokerCard.imagePreview.unavailable' : 'ToolInvokerCard.imagePreview.loading')}
    </span>
  )
}

/** 当前图的原图状态；失败时回退到缩略图，与单图预览保持一致 */
type PreviewStatus = { src?: string; failed?: boolean }

/** 当前图加载中且没有可用缩略图时的占位，保持预览挂载而不是闪关 */
const LOADING_PREVIEW_SRC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='

const ToolImageGallery: FC<{ images: AIToolImageReference[] }> = ({ images }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [activeIndex, setActiveIndex] = useState<number>()
  const [thumbnailSrcs, setThumbnailSrcs] = useState<Record<string, string>>({})
  const [originals, setOriginals] = useState<Record<string, PreviewStatus>>({})
  const fallbackName = t('ToolInvokerCard.imagePreview.image')
  const getImageKey = (image: AIToolImageReference) => `${image.scope}/${image.resourceId}`
  const activeImage = activeIndex === undefined ? undefined : images[activeIndex]
  const activeKey = activeImage ? getImageKey(activeImage) : ''
  const getPreviewSrc = (image: AIToolImageReference) => {
    const key = getImageKey(image)
    // 只有当前图尝试原图；其余图先用缩略图，切换后再按需读取
    if (key !== activeKey) return thumbnailSrcs[key] || ''
    const original = originals[key]
    if (original?.failed) return thumbnailSrcs[key] || ''
    return original?.src || thumbnailSrcs[key] || ''
  }
  const previewItems = images.map((image) => ({
    src: getPreviewSrc(image) || LOADING_PREVIEW_SRC,
    alt: image.originalName || fallbackName,
  }))
  const previewSrc = activeIndex === undefined ? '' : getPreviewSrc(images[activeIndex])

  const closePreview = useMemoizedFn(() => {
    setActiveIndex(undefined)
    setOriginals({})
  })

  useEffect(() => {
    // 缩略图和原图都不可用时结束预览，下次点击可重新发起读取
    if (activeIndex !== undefined && !previewSrc && originals[activeKey]?.failed) closePreview()
  }, [activeIndex, activeKey, originals, previewSrc, closePreview])

  const onChangePreview = useMemoizedFn((current: number) => {
    // 切换后丢弃目标图上一轮的原图地址，避免复用已经释放的 Blob URL
    const nextKey = getImageKey(images[current])
    setOriginals((old) => {
      if (!old[nextKey]) return old
      const next = { ...old }
      delete next[nextKey]
      return next
    })
    setActiveIndex(current)
  })

  return (
    <>
      <div className={styles.gallery}>
        {images.map((image, index) => {
          const name = image.originalName || fallbackName
          const key = getImageKey(image)
          return (
            <button
              key={key}
              type="button"
              className={styles.thumbnail}
              title={name}
              aria-label={name}
              onClick={() => setActiveIndex(index)}
            >
              <span className={styles.frame}>
                <ToolImage
                  image={image}
                  name={name}
                  variant="thumbnail"
                  onSrc={(src) => setThumbnailSrcs((old) => (old[key] === src ? old : { ...old, [key]: src }))}
                />
              </span>
              <span className={styles.name}>{name}</span>
            </button>
          )
        })}
      </div>
      {activeIndex !== undefined && activeImage && (
        <div style={{ display: 'none' }}>
          <ToolImage
            key={activeKey}
            image={activeImage}
            name={activeImage.originalName || fallbackName}
            variant="original"
            onSrc={(src) =>
              setOriginals((old) =>
                old[activeKey]?.src === src && !old[activeKey]?.failed ? old : { ...old, [activeKey]: { src } },
              )
            }
            onError={() =>
              setOriginals((old) => (old[activeKey]?.failed ? old : { ...old, [activeKey]: { failed: true } }))
            }
          />
          <Image.PreviewGroup
            items={previewItems}
            preview={{
              visible: true,
              current: activeIndex,
              onChange: onChangePreview,
              onVisibleChange: (visible) => {
                if (!visible) closePreview()
              },
            }}
          />
        </div>
      )}
    </>
  )
}

export default ToolImageGallery
