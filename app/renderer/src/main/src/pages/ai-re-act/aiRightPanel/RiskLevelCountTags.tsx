import React, { Fragment, type FC } from 'react'
import classNames from 'classnames'
import { getRiskTagEntries } from './riskLevelCount'
import type { AIRightPanelRiskCounts } from './type'
import styles from './AIRightPanel.module.scss'

export const RiskLevelCountTags: FC<{ riskCounts?: AIRightPanelRiskCounts }> = ({ riskCounts }) => {
  if (!riskCounts) return null
  const entries = getRiskTagEntries(riskCounts)
  if (!entries.length) return null
  return (
    <span className={styles['risk-tag']}>
      {entries.map((entry, index) => (
        <Fragment key={entry.field}>
          {index > 0 && <span className={styles['risk-tag-separator']}>｜</span>}
          <span className={classNames(styles['risk-tag-value'], styles[`risk-tag-value-${entry.field}`])}>
            {entry.value}
          </span>
        </Fragment>
      ))}
    </span>
  )
}
