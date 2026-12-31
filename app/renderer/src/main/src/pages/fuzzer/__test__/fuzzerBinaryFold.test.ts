import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { TFunction } from '@/i18n/useI18nNamespaces'
import { fuzzTagModeOptions, fuzzerBinaryFoldThresholdOptions, useFuzzerBinaryFold } from '../fuzzerBinaryFold'

const t = ((key: string, opts?: Record<string, unknown>) =>
  opts ? `${key}:${JSON.stringify(opts)}` : key) as unknown as TFunction

describe('fuzzerBinaryFold', () => {
  it('返回 FuzzTag 模式选项与 i18n 文案', () => {
    expect(fuzzTagModeOptions(t)).toEqual([
      { value: 'close', label: 'HttpQueryAdvancedConfig.close' },
      { value: 'standard', label: 'HttpQueryAdvancedConfig.standard' },
      { value: 'legacy', label: 'HttpQueryAdvancedConfig.compatibility' },
    ])
  })

  it('返回折叠阈值选项且 0 表示全部折叠', () => {
    expect(fuzzerBinaryFoldThresholdOptions(t)).toEqual([
      { value: 32, label: 'YakitEditor.binaryInlineBytes:{"value":32}' },
      { value: 16, label: 'YakitEditor.binaryInlineBytes:{"value":16}' },
      { value: 64, label: 'YakitEditor.binaryInlineBytes:{"value":64}' },
      { value: 0, label: 'YakitEditor.binaryFoldAll' },
    ])
  })

  it('各页签独立控制折叠和阈值，默认折叠超过 32 字节的标签', () => {
    const first = renderHook(useFuzzerBinaryFold)
    const second = renderHook(useFuzzerBinaryFold)

    act(() => {
      first.result.current.setFoldBinaryFuzztag(false)
      first.result.current.setBinaryFoldThreshold(0)
    })

    expect(first.result.current).toMatchObject({ foldBinaryFuzztag: false, binaryFoldThreshold: 0 })
    expect(second.result.current).toMatchObject({ foldBinaryFuzztag: true, binaryFoldThreshold: 32 })
  })
})
