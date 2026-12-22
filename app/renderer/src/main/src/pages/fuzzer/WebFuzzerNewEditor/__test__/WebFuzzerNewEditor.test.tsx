import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useEffect, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fuzzerBinaryFoldThresholdOptions, useFuzzerBinaryFold } from '../../fuzzerBinaryFold'
import { WebFuzzerNewEditor, type WebFuzzerNewEditorProps } from '../WebFuzzerNewEditor'

const { packetProps, requestEditor } = vi.hoisted(() => {
  window.require = (() => ({ ipcRenderer: {} })) as never
  return { packetProps: vi.fn(), requestEditor: { getModel: () => null } }
})

vi.mock('@/utils/editors', () => ({
  HeaderVisibilityButton: ({ hidden, disabled, onToggle }) => (
    <button aria-label="header button" aria-pressed={hidden} disabled={disabled} onClick={onToggle} />
  ),
  NewHTTPPacketEditor: (props: { extraEnd: ReactNode; onEditor: (editor: typeof requestEditor) => void }) => {
    packetProps(props)
    useEffect(() => props.onEditor(requestEditor), [props.onEditor])
    return props.extraEnd
  },
}))
vi.mock('../../HTTPFuzzerPage', () => ({ copyAsUrl: vi.fn(), ByteCountTag: () => null, showDictsAndSelect: vi.fn() }))
vi.mock('../../InsertFileFuzzTag', () => ({ insertFileFuzzTag: vi.fn(), insertTemporaryFileFuzzTag: vi.fn() }))
vi.mock('../../fuzzerTemplates', () => ({ monacoEditorWrite: vi.fn() }))
vi.mock('@/pages/mitm/MITMManual/LargeMultipartFileReplaceModal', () => ({ LargeRequestFileReplaceModal: () => null }))
vi.mock('@/components/yakitUI/YakitEditor/useSelectionByteCount', () => ({ useSelectionByteCount: () => 0 }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))

const props: WebFuzzerNewEditorProps = {
  request: '{{hexd(41)}}',
  refreshTrigger: false,
  hex: false,
  isHttps: false,
  hotPatchCode: '',
  hotPatchCodeWithParamGetter: '',
  setRequest: vi.fn(),
  setHotPatchCode: vi.fn(),
  setHotPatchCodeWithParamGetter: vi.fn(),
  firstNodeExtra: (controls) => <>{controls}</>,
  pageId: 'test-request',
  binaryFoldThreshold: 32,
}

describe('Web Fuzzer 请求编辑器', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.restoreAllMocks())

  it('默认跟随全局折叠开关，页签可单独覆盖，0 表示全部折叠', () => {
    const options = fuzzerBinaryFoldThresholdOptions((key) => key)
    expect(options.map(({ value }) => value)).toEqual([32, 16, 64, 0])
    expect(options.at(-1)?.label).toBe('YakitEditor.binaryFoldAll')

    const { result, rerender } = renderHook(useFuzzerBinaryFold, { initialProps: true })
    expect(result.current).toMatchObject({ foldBinaryFuzztag: true, binaryFoldThreshold: 32 })
    act(() => {
      result.current.setFoldBinaryFuzztag(false)
      result.current.setBinaryFoldThreshold(0)
    })
    rerender(false)
    rerender(true)
    expect(result.current).toMatchObject({ foldBinaryFuzztag: false, binaryFoldThreshold: 0 })
  })

  it('传递折叠阈值（含 0）和组件可见状态', () => {
    const view = render(<WebFuzzerNewEditor {...props} />)
    expect(packetProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        extraEditorProps: expect.objectContaining({ binaryFoldThreshold: 32, foldBinaryFuzztag: undefined }),
      }),
    )
    view.rerender(<WebFuzzerNewEditor {...props} foldBinaryFuzztag binaryFoldThreshold={0} />)
    expect(packetProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        extraEditorProps: expect.objectContaining({ binaryFoldThreshold: 0, foldBinaryFuzztag: true }),
      }),
    )
  })

  it('forwards preserveHeadersOnRefresh to the packet editor', () => {
    const view = render(<WebFuzzerNewEditor {...props} preserveHeadersOnRefresh />)
    expect(packetProps).toHaveBeenLastCalledWith(expect.objectContaining({ preserveHeadersOnRefresh: true }))
    view.rerender(<WebFuzzerNewEditor {...props} preserveHeadersOnRefresh={false} />)
    expect(packetProps).toHaveBeenLastCalledWith(expect.objectContaining({ preserveHeadersOnRefresh: false }))
  })

  it('passes the request header control to the toolbar and disables it in HEX', () => {
    const onRequestHeadersHiddenChange = vi.fn()
    const view = render(
      <WebFuzzerNewEditor
        {...props}
        requestHeadersHidden={false}
        onRequestHeadersHiddenChange={onRequestHeadersHiddenChange}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'header button' }))
    expect(onRequestHeadersHiddenChange).toHaveBeenCalledWith(true)

    view.rerender(
      <WebFuzzerNewEditor
        {...props}
        requestHeadersHidden
        onRequestHeadersHiddenChange={onRequestHeadersHiddenChange}
        hex
      />,
    )
    expect(screen.getByRole('button', { name: 'header button' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'header button' })).toBeDisabled()
  })
})
