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

/**
 * 传给编辑器的三态：
 * - `undefined` 不渲染二进制组件（回到 fuzztag 原文）
 * - `false` 渲染内联预览，长标签不折叠
 * - `true` 按阈值折叠
 *
 * 全局「使用二进制弹框展示」关闭时固定为 `undefined`，与 History 一致。
 * 页签关掉 FuzzTag 或「显示 FuzzTag 组件」时同样不渲染。
 * 只有组件可见时，页签「折叠组件」才决定 `true` / `false`。
 */
/** 全局关闭或页签关掉 FuzzTag 时，弹层里的显示、折叠和阈值都不出现。 */
export const fuzzerBinarySettingsVisible = (globalEnabled: boolean, fuzzTagMode: string) =>
  globalEnabled && fuzzTagMode !== 'close'

export const editorFoldBinaryFuzztag = (
  globalEnabled: boolean,
  componentVisible: boolean,
  fold: boolean,
): boolean | undefined => {
  if (!globalEnabled || !componentVisible) return undefined
  return fold
}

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
