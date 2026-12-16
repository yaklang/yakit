import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import type { YakitButtonProp } from '@/components/yakitUI/YakitButton/YakitButton'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import styles from './AIReActChat.module.scss'
import LoadingOutlined from '@ant-design/icons/lib/icons/LoadingOutlined'
import classNames from 'classnames'
import React from 'react'
import type { ComponentProps, FC } from 'react'
import { ChevronDownOutlined, ChevronLeftOutlined } from '@yakit-libs/yakit-ui-icons/outline'

type RoundedStopButtonProps = ComponentProps<'div'> & {
  loading?: boolean
  disabled?: boolean
}

export const RoundedStopButton: FC<RoundedStopButtonProps> = (props) => {
  const { loading, disabled, className, onClick, ...rest } = props
  const { t } = useI18nNamespaces(['yakitUi'])
  const inactive = loading || disabled

  return (
    <div
      aria-label={t('YakitButton.stop')}
      {...rest}
      role="button"
      aria-disabled={inactive}
      aria-busy={loading}
      className={classNames(styles['rounded-icon-btn'], className)}
      onClick={(event) => {
        if (inactive) {
          event.stopPropagation()
          return
        }
        onClick?.(event)
      }}
    >
      {loading ? <LoadingOutlined aria-hidden /> : <div className={styles['stop-icon']} />}
    </div>
  )
}

export const ChevrondownButton: React.FC<YakitButtonProp> = React.memo((props) => {
  return (
    <YakitButton
      type="outline2"
      className={styles['side-header-btn']}
      icon={<ChevronDownOutlined color="currentColor" />}
      size="small"
      radius="50%"
      {...props}
    />
  )
})

export const ChevronleftButton: React.FC<YakitButtonProp> = React.memo((props) => {
  return <ChevrondownButton icon={<ChevronLeftOutlined color="currentColor" />} {...props} />
})
