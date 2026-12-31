import React from 'react'
import { CheckableTagGroup } from '@yakit-libs/yakit-ui'
import styles from '../yakitUI/YakitTag/YakitTag.module.scss'

interface OptionProps {
  label: string
  value: string
  disable?: boolean
}

interface YakitCheckableTagListProps {
  data: OptionProps[]
  value: string[]
  setValue: (s: string[]) => void
}
export const YakitCheckableTagList: React.FC<YakitCheckableTagListProps> = React.memo((props) => {
  const { data, value, setValue } = props
  return (
    <CheckableTagGroup
      multiple
      className={styles['checkable-group']}
      options={data.map(({ label, value, disable }) => ({ label, value, disabled: disable }))}
      value={value}
      onChange={setValue}
    />
  )
})
