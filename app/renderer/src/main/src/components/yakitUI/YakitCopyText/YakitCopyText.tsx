import { CopyText } from '@yakit-libs/yakit-ui'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { setClipboardText } from '@/utils/clipboard'
import { yakitNotify } from '@/utils/notification'
import type { YakitCopyTextProps } from './YakitCopyTextPropsType'
import styles from './YakitCopyText.module.scss'

export const YakitCopyText = ({ onAfterCopy, ...props }: YakitCopyTextProps) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  return (
    <CopyText
      {...props}
      className={styles.copy}
      onAfterCopy={(event, { ok, text }) => {
        if (ok) {
          yakitNotify('success', t('YakitNotification.copySuccess'))
          onAfterCopy?.(event.nativeEvent)
        } else {
          // 系统禁止网页写入剪贴板时，沿用桌面端的复制通道。
          setClipboardText(text, { successCallback: () => onAfterCopy?.(event.nativeEvent) })
        }
      }}
    />
  )
}
