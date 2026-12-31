import { Tag, TagCopy, type TagColor } from '@yakit-libs/yakit-ui'
import { forwardRef, useState } from 'react'
import type { CopyComponentsProps, YakitTagColor, YakitTagProps } from './YakitTagType'
import styles from './YakitTag.module.scss'
import classNames from 'classnames'
import { useTimeout } from 'ahooks'
import CheckOutlined from '@ant-design/icons/lib/icons/CheckOutlined'
import { setClipboardText } from '@/utils/clipboard'
import { yakitNotify } from '@/utils/notification'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'

const tagColors: Record<YakitTagColor, TagColor> = {
  main: 'primary',
  danger: 'error',
  info: 'orange',
  success: 'success',
  green: 'success',
  warning: 'warning',
  serious: 'error',
  red: 'error',
  yellow: 'yellow',
  purple: 'purple',
  blue: 'blue',
  cyan: 'cyan',
  bluePurple: 'magenta',
  white: 'default',
  lakeBlue: 'lake-blue',
}

export const YakitTag = forwardRef<HTMLSpanElement, YakitTagProps>(function YakitTag(
  {
    color,
    size,
    disable,
    className,
    style,
    enableCopy,
    iconColor,
    copyText,
    onAfterCopy,
    border,
    fullRadius,
    closable,
    closeIcon,
    onClose,
    onClick,
    icon,
    'aria-label': ariaLabel,
    children,
    ...attributes
  },
  ref,
) {
  const tag = (
    <Tag
      className={classNames(styles.tag, color && styles[color], className)}
      style={style}
      color={color && tagColors[color]}
      size={size === 'small' || size === 'large' ? size : 'medium'}
      shape={fullRadius ? 'round' : 'default'}
      bordered={border}
      disabled={disable}
      aria-label={ariaLabel}
      icon={icon}
      closable={!enableCopy && closable}
      closeIcon={!enableCopy && closable ? closeIcon : undefined}
      onClose={onClose}
      onClick={onClick}
    >
      {enableCopy && copyText ? (
        <span className="content-ellipsis" title={copyText}>
          {copyText}
        </span>
      ) : (
        children
      )}
      {enableCopy && copyText && (
        <CopyComponents disabled={disable} copyText={copyText} onAfterCopy={onAfterCopy} iconColor={iconColor} />
      )}
    </Tag>
  )

  // 组件库不透传 DOM 属性，按需为 Tooltip、编辑器和原生 title 保留挂载节点。
  if (!ref && !Object.keys(attributes).length) return tag
  return (
    <span ref={ref} {...attributes}>
      {tag}
    </span>
  )
})

export const CopyComponents: React.FC<CopyComponentsProps> = ({
  className,
  iconColor,
  copySuccessText,
  copyText,
  disabled,
  onAfterCopy,
}) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  const [fallbackPending, setFallbackPending] = useState(false)
  const [fallbackCopied, setFallbackCopied] = useState(false)
  useTimeout(() => setFallbackCopied(false), fallbackCopied ? 2000 : undefined)
  const hintText = copySuccessText || t('YakitNotification.copySuccess')

  return (
    <span
      className={classNames(styles['yakit-copy'], className, { [styles['fallback-copied']]: fallbackCopied })}
      onClick={(event) => event.stopPropagation()}
    >
      <TagCopy
        color={iconColor || 'var(--Colors-Use-Main-Primary)'}
        copyText={copyText}
        disabled={disabled || !copyText || fallbackPending}
        onCopy={(event, { ok, text }) => {
          if (ok) {
            setFallbackCopied(false)
            yakitNotify('success', hintText)
            onAfterCopy?.(event.nativeEvent)
            return
          }
          // 系统剪贴板权限不足时，保留原先的 Electron 复制通道。
          setFallbackCopied(false)
          setFallbackPending(true)
          setClipboardText(text, {
            hintText,
            successCallback: () => {
              setFallbackCopied(true)
              onAfterCopy?.(event.nativeEvent)
            },
            finalCallback: () => setFallbackPending(false),
          })
        }}
      />
      {fallbackCopied && <CheckOutlined className={styles['fallback-check']} />}
    </span>
  )
}
