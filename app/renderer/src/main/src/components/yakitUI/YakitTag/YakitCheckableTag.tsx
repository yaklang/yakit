import { Tag } from '@yakit-libs/yakit-ui'
import classNames from 'classnames'
import { memo } from 'react'
import type { YakitCheckableTagProps } from './YakitTagType'
import styles from './YakitTag.module.scss'

export const YakitCheckableTag = memo(function YakitCheckableTag({
  wrapClassName,
  disable,
  disabled,
  ...props
}: YakitCheckableTagProps) {
  return (
    <div className={classNames(styles.checkable, wrapClassName)}>
      <Tag.CheckableTag {...props} disabled={disabled ?? disable} />
    </div>
  )
})
