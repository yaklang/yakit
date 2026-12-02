import { type FC, useEffect, useState } from 'react'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { AIToolImageReference } from '@/pages/ai-re-act/hooks/aiRender'
import { grpcReadAIImage } from '../grpc'
import styles from './ToolImageGallery.module.scss'

const ToolImage: FC<{
  image: AIToolImageReference
  name: string
  variant: 'thumbnail' | 'original'
}> = ({ image, name, variant }) => {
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

const ToolImageGallery: FC<{ images: AIToolImageReference[] }> = ({ images }) => {
  const { t } = useI18nNamespaces(['aiAgent'])
  const [activeImage, setActiveImage] = useState<AIToolImageReference>()
  const fallbackName = t('ToolInvokerCard.imagePreview.image')

  return (
    <>
      <div className={styles.gallery}>
        {images.map((image) => {
          const name = image.originalName || fallbackName
          return (
            <button
              key={`${image.scope}/${image.resourceId}`}
              type="button"
              className={styles.thumbnail}
              title={name}
              aria-label={name}
              onClick={() => setActiveImage(image)}
            >
              <span className={styles.frame}>
                <ToolImage image={image} name={name} variant="thumbnail" />
              </span>
              <span className={styles.name}>{name}</span>
            </button>
          )
        })}
      </div>
      {activeImage && (
        <YakitModal
          open
          centered
          title={activeImage.originalName || fallbackName}
          width={840}
          footer={null}
          onCancel={() => setActiveImage(undefined)}
        >
          <div className={styles.original}>
            <ToolImage image={activeImage} name={activeImage.originalName || fallbackName} variant="original" />
          </div>
        </YakitModal>
      )}
    </>
  )
}

export default ToolImageGallery
