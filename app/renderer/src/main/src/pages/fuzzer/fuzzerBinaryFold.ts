import { useState } from 'react'

export const FUZZER_BINARY_FOLD_THRESHOLDS = [32, 16, 64, 0] as const

type FoldLabel = (key: string, options?: { value: number }) => string

export const fuzzerBinaryFoldThresholdOptions = (t: FoldLabel) =>
  FUZZER_BINARY_FOLD_THRESHOLDS.map((value) => ({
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
