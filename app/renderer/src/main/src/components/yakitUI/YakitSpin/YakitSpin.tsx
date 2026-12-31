import { Spin } from '@yakit-libs/yakit-ui'
import classNames from 'classnames'
import type { YakitSpinProps } from './YakitSpinType'
import styles from './YakitSpin.module.scss'

export const YakitSpin = ({ size, wrapperClassName, className, ...props }: YakitSpinProps) => (
  <Spin
    {...props}
    size={size === 'default' ? 'medium' : size}
    className={classNames(styles.spin, wrapperClassName, className)}
  />
)
