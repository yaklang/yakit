import { Card, type CardProps } from '@yakit-libs/yakit-ui'
import classNames from 'classnames'
import styles from './AutoCard.module.scss'

export type AutoCardProps = CardProps

export const AutoCard = ({ className, style, ...props }: AutoCardProps) => (
  <Card
    data-antd-card
    {...props}
    className={classNames(styles['yakit-autoCard-wrap'], className)}
    style={{ width: '100%', height: '100%', ...style }}
  />
)
