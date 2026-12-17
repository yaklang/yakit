import { useState } from 'react'
import type { TFunction } from '@/i18n/useI18nNamespaces'

export const fuzzTagModeOptions = (t: TFunction) => [
  { value: 'close', label: t('HttpQueryAdvancedConfig.close') },
  { value: 'standard', label: t('HttpQueryAdvancedConfig.standard') },
  { value: 'legacy', label: t('HttpQueryAdvancedConfig.compatibility') },
]

export const fuzzerBinaryFoldThresholdOptions = (t: TFunction) =>
  [32, 16, 64, 0].map((value) => ({
    value,
    label: value === 0 ? t('YakitEditor.binaryFoldAll') : t('YakitEditor.binaryInlineBytes', { value }),
  }))

/** 页签可覆盖全局「折叠二进制」；阈值默认 32，0 表示全部折叠。 */
export const useFuzzerBinaryFold = (globalEnabled: boolean) => {
  const [override, setFoldBinaryFuzztag] = useState<boolean>()
  const [binaryFoldThreshold, setBinaryFoldThreshold] = useState(32)
  return {
    defaultBinaryFold: globalEnabled,
    foldBinaryFuzztag: override ?? globalEnabled,
    setFoldBinaryFuzztag,
    binaryFoldThreshold,
    setBinaryFoldThreshold,
  }
}
