import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { TFunction } from '@/i18n/useI18nNamespaces'
import {
  editorFoldBinaryFuzztag,
  fuzzTagModeOptions,
  fuzzerBinaryFoldThresholdOptions,
  fuzzerBinarySettingsVisible,
  useFuzzerBinaryFold,
} from '../fuzzerBinaryFold'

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

  it('useFuzzerBinaryFold 默认跟随全局开关，页签覆盖后独立生效且可调整阈值', () => {
    const { result, rerender } = renderHook(({ enabled }) => useFuzzerBinaryFold(enabled), {
      initialProps: { enabled: true },
    })
    expect(result.current.defaultBinaryFold).toBe(true)
    expect(result.current.foldBinaryFuzztag).toBe(true)
    expect(result.current.binaryFoldThreshold).toBe(32)

    rerender({ enabled: false })
    expect(result.current.foldBinaryFuzztag).toBe(false)

    act(() => {
      result.current.setFoldBinaryFuzztag(true)
      result.current.setBinaryFoldThreshold(0)
    })
    expect(result.current.foldBinaryFuzztag).toBe(true)
    expect(result.current.binaryFoldThreshold).toBe(0)

    rerender({ enabled: false })
    expect(result.current.defaultBinaryFold).toBe(false)
    expect(result.current.foldBinaryFuzztag).toBe(true)
  })

  it('全局关闭或 FuzzTag 关闭时不显示二进制弹层控件', () => {
    expect(fuzzerBinarySettingsVisible(false, 'standard')).toBe(false)
    expect(fuzzerBinarySettingsVisible(false, 'legacy')).toBe(false)
    expect(fuzzerBinarySettingsVisible(true, 'close')).toBe(false)
    expect(fuzzerBinarySettingsVisible(true, 'standard')).toBe(true)
    expect(fuzzerBinarySettingsVisible(true, 'legacy')).toBe(true)
  })

  it('Web Fuzzer 请求和响应共用同一三态：全局关闭或不显示组件时禁用，关闭折叠时仍渲染', () => {
    // HTTPFuzzerPage / FuzzerSequence 都用这个结果传给请求编辑器和 ResponseViewer。
    expect(editorFoldBinaryFuzztag(false, true, false)).toBeUndefined()
    expect(editorFoldBinaryFuzztag(false, true, true)).toBeUndefined()
    expect(editorFoldBinaryFuzztag(true, false, true)).toBeUndefined()
    expect(editorFoldBinaryFuzztag(true, true, false)).toBe(false)
    expect(editorFoldBinaryFuzztag(true, true, true)).toBe(true)
  })
})
