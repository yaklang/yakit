import { render } from '@testing-library/react'
import { useEffect, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WebFuzzerNewEditor, type WebFuzzerNewEditorProps } from '../WebFuzzerNewEditor'

const { packetProps, requestEditor } = vi.hoisted(() => {
  window.require = (() => ({ ipcRenderer: {} })) as never
  return { packetProps: vi.fn(), requestEditor: { getModel: () => null } }
})

vi.mock('@/utils/editors', () => ({
  HeaderVisibilityButton: () => null,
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

  it('传递折叠阈值（含 0）', () => {
    const view = render(<WebFuzzerNewEditor {...props} />)
    expect(packetProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        extraEditorProps: expect.objectContaining({ binaryFoldThreshold: 32 }),
      }),
    )
    view.rerender(<WebFuzzerNewEditor {...props} binaryFoldThreshold={0} />)
    expect(packetProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        extraEditorProps: expect.objectContaining({ binaryFoldThreshold: 0 }),
      }),
    )
  })
})
