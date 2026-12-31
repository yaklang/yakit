import type { SpinProps, SpinRef } from '@yakit-libs/yakit-ui'
import type { Ref } from 'react'

export interface YakitSpinProps extends Omit<SpinProps, 'size'> {
  size?: SpinProps['size'] | 'default'
  wrapperClassName?: string
  ref?: Ref<SpinRef>
}
