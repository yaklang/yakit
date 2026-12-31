import type { CopyTextProps } from '@yakit-libs/yakit-ui'

export interface YakitCopyTextProps extends Pick<CopyTextProps, 'showText' | 'copyText' | 'iconColor' | 'wrapStyle'> {
  onAfterCopy?: (event: MouseEvent) => void
}
