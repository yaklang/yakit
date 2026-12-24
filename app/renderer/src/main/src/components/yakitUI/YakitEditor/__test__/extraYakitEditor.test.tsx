import { ipcRendererMock as ipc, resetIpcMocks } from '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HTTPPacketYakitEditor } from '../extraYakitEditor'

const mocks = vi.hoisted(() => ({
  menu: undefined as any,
  newWebFuzzerTab: vi.fn(),
  sendToWebFuzzer: vi.fn(),
  queryPagesDataById: vi.fn(),
  getRemoteValue: vi.fn(),
  info: vi.fn(),
  failed: vi.fn(),
  yakitNotify: vi.fn(),
}))
vi.mock('../YakitEditor', () => ({
  YakitEditor: (props: any) => {
    mocks.menu = props.contextMenu
    return null
  },
}))
vi.mock('@/pages/fuzzer/HTTPFuzzerPage', () => ({ newWebFuzzerTab: mocks.newWebFuzzerTab }))
vi.mock('@/pages/fuzzer/sendToWebFuzzer', () => ({ sendToWebFuzzer: mocks.sendToWebFuzzer }))
vi.mock('@/pages/websocket/WebsocketFuzzer', () => ({ newWebsocketFuzzerTab: vi.fn() }))
vi.mock('@/store/pageInfo', () => ({
  usePageInfo: (selector: any) => selector({ queryPagesDataById: mocks.queryPagesDataById }),
}))
vi.mock('@/store', () => ({ useStore: () => ({ userInfo: { isLogin: false } }) }))
vi.mock('@/store/httpFlow', () => ({
  useHttpFlowStore: () => ({ setCompareLeft: vi.fn(), setCompareRight: vi.fn() }),
}))
vi.mock('@/utils/kv', () => ({ getRemoteValue: mocks.getRemoteValue, setRemoteValue: vi.fn() }))
vi.mock('@/utils/notification', () => ({
  failed: mocks.failed,
  info: mocks.info,
  yakitNotify: mocks.yakitNotify,
}))
vi.mock('@/pages/notepadManage/hook/useGoEditNotepad', () => ({
  useGoEditNotepad: () => ({ goAddNotepad: vi.fn() }),
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0 }),
}))
vi.mock('@/utils/tool', () => ({ JSONParseLog: JSON.parse }))
vi.mock('../editorUtils', () => ({ fetchCursorContent: vi.fn(), fetchEditorFullContent: vi.fn() }))
vi.mock('@/utils/clipboard', () => ({ setClipboardText: vi.fn() }))
vi.mock('@/utils/openWebsite', () => ({ openExternalWebsite: vi.fn(), saveABSFileToOpen: vi.fn() }))
vi.mock('@/utils/encodec', () => ({ execAutoDecode: vi.fn(), execCodec: vi.fn() }))
vi.mock('@/components/ShowInBrowser', () => ({ showResponseViaResponseRaw: vi.fn() }))
vi.mock('@/pages/invoker/fromPacketToYakCode', () => ({ generateCSRFPocByRequest: vi.fn() }))
vi.mock('@/utils/envfile', () => ({ GetReleaseEdition: () => 'Yakit', PRODUCT_RELEASE_EDITION: { EnpriTrace: 'x' } }))
vi.mock('@/pages/layout/NotepadMenu/utils', () => ({ getNotepadNameByEditionMulLang: () => '' }))
vi.mock('@/utils/globalShortcutKey/events/page/yakEditor', () => ({ YakEditorOptionShortcutKey: {} }))

const request = 'GET / HTTP/1.1\r\nAccept: */*\r\n\r\n'
const sharedRequest = 'POST /shared HTTP/1.1\r\n\r\nbody'
const pageInfo = {
  advancedConfigValue: { isHttps: true },
  request: sharedRequest,
  requestHeadersHidden: true,
}

beforeEach(() => {
  vi.clearAllMocks()
  resetIpcMocks()
  mocks.menu = undefined
  mocks.getRemoteValue.mockResolvedValue(undefined)
  mocks.sendToWebFuzzer.mockResolvedValue(undefined)
  mocks.newWebFuzzerTab.mockResolvedValue(undefined)
  mocks.queryPagesDataById.mockReturnValue({ pageParamsInfo: { webFuzzerPageInfo: pageInfo } })
})
afterEach(cleanup)

const renderEditor = (props: Partial<React.ComponentProps<typeof HTTPPacketYakitEditor>> = {}) => {
  render(<HTTPPacketYakitEditor originValue={request} webFuzzerValue={request} {...props} />)
  return mocks.menu.newFuzzer as { onRun: (editor: any, key: string) => Promise<void> }
}

describe('HTTPPacketYakitEditor send to Web Fuzzer', () => {
  it.each([
    [true, undefined, true],
    [true, false, false],
    [false, true, true],
  ] as const)(
    'shares page tab visibility (tab=%s, prop=%s) without changing the packet',
    async (tabHidden, prop, expected) => {
      mocks.queryPagesDataById.mockReturnValue({
        pageParamsInfo: { webFuzzerPageInfo: { ...pageInfo, requestHeadersHidden: tabHidden } },
      })
      const callback = vi.fn()
      const menu = renderEditor({ pageId: 'page-1', requestHeadersHidden: prop, webFuzzerCallBack: callback })
      await act(async () => {
        await menu.onRun({} as any, 'send-only')
      })
      expect(mocks.queryPagesDataById).toHaveBeenCalledWith(expect.anything(), 'page-1')
      expect(mocks.sendToWebFuzzer).toHaveBeenCalledTimes(1)
      const payload = mocks.sendToWebFuzzer.mock.calls[0][0]
      expect(payload).toMatchObject({ requestHeadersHidden: expected, openFlag: false })
      expect(JSON.parse(payload.shareContent)).toMatchObject({
        request: sharedRequest,
        advancedConfiguration: pageInfo.advancedConfigValue,
      })
      expect(mocks.info).toHaveBeenCalledWith('YakitNotification.sendSuccess')
      expect(callback).toHaveBeenCalled()
    },
  )

  it.each([
    ['send-and-redirect', true, true],
    ['send-only', false, false],
    ['send-only', false, undefined],
  ] as const)(
    'forwards request visibility to newWebFuzzerTab (%s, openFlag=%s, hidden=%s)',
    async (key, openFlag, hidden) => {
      const callback = vi.fn()
      const menu = renderEditor({ requestHeadersHidden: hidden, webFuzzerCallBack: callback })
      await act(async () => {
        await menu.onRun({} as any, key)
      })
      expect(mocks.newWebFuzzerTab).toHaveBeenCalledWith(
        expect.objectContaining({
          request,
          requestHeadersHidden: hidden,
          openFlag,
          isHttps: false,
        }),
      )
      expect(callback).toHaveBeenCalled()
      if (!openFlag) expect(mocks.info).toHaveBeenCalledWith('YakitNotification.sendSuccess')
      else expect(mocks.info).not.toHaveBeenCalled()
    },
  )
})
