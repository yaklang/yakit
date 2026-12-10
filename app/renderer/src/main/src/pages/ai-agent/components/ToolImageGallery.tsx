import { type FC, useEffect, useState } from 'react'
import { Image } from 'antd'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { AIToolImageReference } from '@/pages/ai-re-act/hooks/aiRender'
import { grpcReadAIImage } from '../grpc'
import styles from './ToolImageGallery.module.scss'

const ToolImage: FC<{
  image: AIToolImageReference
  name: string
  variant: 'thumbnail' | 'original'
  onSrc?: (src: string) => void
}> = ({ image, name, variant, onSrc }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [src, setSrc] = useState('')
  const [failed, setFailed] = useState(false)
  const { sessionId, scope, resourceId } = image

  useEffect(() => {
    let active = true
    let url = ''
    grpcReadAIImage({ SessionID: sessionId, Scope: scope, ImageID: resourceId, Variant: variant })
      .then(({ Data, MIMEType }) => {
        if (!active) return
        if (!Data?.length || !MIMEType?.startsWith('image/')) {
          setFailed(true)
          return
        }
        url = URL.createObjectURL(new Blob([new Uint8Array(Data)], { type: MIMEType }))
        setSrc(url)
        onSrc?.(url)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [sessionId, scope, resourceId, variant])

  if (src && !failed) {
    return <img src={src} alt={variant === 'original' ? name : ''} onError={() => setFailed(true)} />
  }
  return (
    <span className={styles.status}>
      {t(failed ? 'ToolInvokerCard.imagePreview.unavailable' : 'ToolInvokerCard.imagePreview.loading')}
    </span>
  )
}

/** 原图在后台读取，预览先用缩略图占位，读到原图后替换 */
const ToolImagePreview: FC<{
  image: AIToolImageReference
  name: string
  fallbackSrc?: string
  onClose: () => void
}> = ({ image, name, fallbackSrc, onClose }) => {
  const [originalSrc, setOriginalSrc] = useState('')
  const previewSrc = originalSrc || fallbackSrc

  return (
    <div style={{ display: 'none' }}>
      <ToolImage image={image} name={name} variant="original" onSrc={setOriginalSrc} />
      {previewSrc && (
        <Image
          src={previewSrc}
          alt={name}
          preview={{
            visible: true,
            src: previewSrc,
            onVisibleChange: (visible) => {
              if (!visible) onClose()
            },
          }}
        />
      )}
    </div>
  )
}

const ToolImageGallery: FC<{ images: AIToolImageReference[] }> = ({ images }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [activeImage, setActiveImage] = useState<AIToolImageReference>()
  const [thumbnailSrcs, setThumbnailSrcs] = useState<Record<string, string>>({})
  const fallbackName = t('ToolInvokerCard.imagePreview.image')
  const getImageKey = (image: AIToolImageReference) => `${image.scope}/${image.resourceId}`

  return (
    <>
      <div className={styles.gallery}>
        {images.map((image) => {
          const name = image.originalName || fallbackName
          const key = getImageKey(image)
          return (
            <button
              key={key}
              type="button"
              className={styles.thumbnail}
              title={name}
              aria-label={name}
              onClick={() => setActiveImage(image)}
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
      {activeImage && (
        <ToolImagePreview
          image={activeImage}
          name={activeImage.originalName || fallbackName}
          fallbackSrc={thumbnailSrcs[getImageKey(activeImage)]}
          onClose={() => setActiveImage(undefined)}
        />
      )}
    </>
  )
}

export default ToolImageGallery
