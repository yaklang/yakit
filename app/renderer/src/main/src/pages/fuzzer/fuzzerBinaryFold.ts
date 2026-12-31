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

/** 每个 Web Fuzzer 页签独立控制折叠，阈值 0 表示全部折叠。 */
export const useFuzzerBinaryFold = () => {
  const [foldBinaryFuzztag, setFoldBinaryFuzztag] = useState(true)
  const [binaryFoldThreshold, setBinaryFoldThreshold] = useState(32)
  return {
    foldBinaryFuzztag,
    setFoldBinaryFuzztag,
    binaryFoldThreshold,
    setBinaryFoldThreshold,
  }
}
