import type { FC } from 'react'
import { useInViewport } from 'ahooks'
import YakitGuide from '@/components/yakitUI/YakitGuide/YakitGuide'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import type { AIEntryGuideProps } from './type'
import styles from './AIEntryGuide.module.scss'

const AIEntryGuide: FC<AIEntryGuideProps> = ({ targetId, cacheKey, title, content, placement = 'top' }) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  const [visible] = useInViewport(() => document.getElementById(targetId))
  if (!visible) return null

  // 引导按钮的点击和回车不能传给外层输入框。
  return (
    <div className={styles.guide} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <YakitGuide
        cacheKey={cacheKey}
        steps={[
          {
            target: `[id="${targetId}"]`,
            placement,
            title,
            content: <div className={styles.description}>{content}</div>,
            locale: { last: t('YakitButton.iKnow'), close: t('YakitButton.close') },
          },
        ]}
      />
    </div>
  )
}

export default AIEntryGuide
