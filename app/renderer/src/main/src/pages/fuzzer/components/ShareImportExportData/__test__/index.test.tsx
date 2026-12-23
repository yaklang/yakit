import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import emiter from '@/utils/eventBus/eventBus'
import { useEditorHeaderVisibility } from '@/store/editorHeaderVisibility'

const mocks = vi.hoisted(() => {
  const invoke = vi.fn()
  ;(window as any).require = (name: string) => {
    if (name === 'electron') {
      return {
        ipcRenderer: {
          invoke,
          on: vi.fn(),
          off: vi.fn(),
          removeListener: vi.fn(),
          removeAllListeners: vi.fn(),
          send: vi.fn(),
        },
      }
    }
    return {}
  }
  return {
    invoke,
    modal: { options: undefined as any, destroy: vi.fn() },
    menu: { options: undefined as any },
  }
})

const hotPatchState = vi.hoisted(() => ({
  info: { hotPatchCode: 'DEFAULT_HOT_PATCH', hotPatchOpen: false },
}))

vi.mock('@/pages/fuzzer/fuzzerHotPatchUtils', () => ({
  getHotPatchCodeInfo: async () => hotPatchState.info,
}))

vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({
  showYakitModal: (options: any) => {
    mocks.modal.options = options
    return { destroy: mocks.modal.destroy }
  },
}))

vi.mock('@/components/yakitUI/YakitMenu/showByRightContext', () => ({
  showByRightContext: (options: any) => {
    mocks.menu.options = options
  },
}))

vi.mock('@/components/yakitUI/YakitEditor/YakitEditor', () => ({
  YakitEditor: () => null,
}))

import { ShareImportExportData } from '../index'

const createRequest = () => ({
  IsHTTPS: false,
  IsGmTLS: false,
  RandomJA3: false,
  ActualAddr: '',
  MaxBodySize: 0,
  Proxy: '',
  NoSystemProxy: false,
  DisableUseConnPool: false,
  DisableHotPatch: false,
  FuzzTagMode: 'standard',
  FuzzTagSyncIndex: false,
  SNI: '',
  OverwriteSNI: false,
  NoFixContentLength: false,
  DialTimeoutSeconds: 10,
  PerRequestTimeoutSeconds: 30,
  BatchTarget: new Uint8Array(),
  RepeatTimes: 0,
  Concurrent: 20,
  DelayMinSeconds: 0,
  DelayMaxSeconds: 0,
  MaxRetryTimes: 0,
  RetryWaitSeconds: 0,
  RetryMaxWaitSeconds: 0,
  RetryInStatusCode: '',
  RetryNotInStatusCode: '',
  NoFollowRedirect: false,
  RedirectTimes: 0,
  FollowJSRedirect: false,
  DNSServers: [],
  EtcHosts: [],
  Matchers: [] as any[],
  Extractors: [],
  Params: [],
  MutateMethods: [],
  InheritCookies: false,
  InheritVariables: false,
  EnableRandomChunked: false,
  RandomChunkedMinLength: 0,
  RandomChunkedMaxLength: 0,
  RandomChunkedMinDelay: 0,
  RandomChunkedMaxDelay: 0,
  RequestRaw: new Uint8Array(),
})

const openYamlImport = () => {
  render(<ShareImportExportData module="fuzzer" getFuzzerRequestParams={() => []} />)
  fireEvent.click(screen.getByText('YakitButton.import'))
  expect(mocks.menu.options).toBeTruthy()
  mocks.menu.options.onClick({ key: 'yamlDocument' })
  expect(mocks.modal.options).toBeTruthy()
  render(<>{mocks.modal.options.content}</>)
}

const mockYamlImport = (requests: ReturnType<typeof createRequest>[]) => {
  mocks.invoke.mockImplementation((channel: string) => {
    if (channel === 'ImportHTTPFuzzerTaskFromYaml') {
      return Promise.resolve({
        Status: { Ok: true, Reason: '' },
        Requests: { Requests: requests },
      })
    }
    return Promise.resolve(undefined)
  })
}

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
})

const originalHidden = useEditorHeaderVisibility.getState().hidden

beforeEach(() => {
  vi.clearAllMocks()
  mocks.modal.options = undefined
  mocks.menu.options = undefined
  hotPatchState.info = { hotPatchCode: 'DEFAULT_HOT_PATCH', hotPatchOpen: false }
})

afterEach(() => {
  cleanup()
  useEditorHeaderVisibility.setState({ hidden: originalHidden })
  vi.restoreAllMocks()
})

describe('ShareImportExportData YAML hot patch defaults', () => {
  it('disables hot patch by default for multi-request YAML import', async () => {
    mockYamlImport([createRequest(), createRequest()])
    const emitSpy = vi.spyOn(emiter, 'emit')

    openYamlImport()
    emiter.emit('onImportYamlEditorChange', 'raw: []')
    mocks.modal.options.onOk()

    await waitFor(() =>
      expect(emitSpy.mock.calls.some(([name]) => name === 'onFuzzerSequenceImportUpdateMenu')).toBe(true),
    )
    const call = emitSpy.mock.calls.find(([name]) => name === 'onFuzzerSequenceImportUpdateMenu') as any
    const payload = JSON.parse(call[1] as string)
    expect(payload.groupChildren).toHaveLength(2)
    payload.groupChildren.forEach((child: any) => {
      expect(child.pageParams.advancedConfigValue.disableHotPatch).toBe(true)
      expect(child.pageParams.hotPatchCode).toBe('DEFAULT_HOT_PATCH')
    })
  })

  it('follows shared hot patch config for multi-request YAML import', async () => {
    hotPatchState.info = { hotPatchCode: 'OWNER_HOT_PATCH', hotPatchOpen: true }
    mockYamlImport([createRequest(), createRequest()])
    const emitSpy = vi.spyOn(emiter, 'emit')

    openYamlImport()
    emiter.emit('onImportYamlEditorChange', 'raw: []')
    mocks.modal.options.onOk()

    await waitFor(() =>
      expect(emitSpy.mock.calls.some(([name]) => name === 'onFuzzerSequenceImportUpdateMenu')).toBe(true),
    )
    const call = emitSpy.mock.calls.find(([name]) => name === 'onFuzzerSequenceImportUpdateMenu') as any
    const payload = JSON.parse(call[1] as string)
    expect(payload.groupChildren).toHaveLength(2)
    payload.groupChildren.forEach((child: any) => {
      expect(child.pageParams.advancedConfigValue.disableHotPatch).toBe(false)
      expect(child.pageParams.hotPatchCode).toBe('OWNER_HOT_PATCH')
    })
  })

  it('forwards single-request YAML import to send-to-tab', async () => {
    useEditorHeaderVisibility.setState({ hidden: { request: true, response: false } })
    mockYamlImport([createRequest()])

    openYamlImport()
    emiter.emit('onImportYamlEditorChange', 'raw: []')
    mocks.modal.options.onOk()

    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('send-to-tab', expect.anything()))
    const call = mocks.invoke.mock.calls.find(([channel]) => channel === 'send-to-tab')!
    expect(call[1].data.isCache).toBe(false)
    expect(call[1].data.advancedConfigValue).toBeTruthy()
    expect(call[1].data.requestHeadersHidden).toBe(true)
  })
})

const validMatcher = { SubMatchers: [{ Group: ['admin'] }] }
const legacyFlatMatcher = { SubMatchers: [], MatcherType: 'word', Group: ['admin'] }
const emptyMatcher = { SubMatchers: [] }
const missingSubMatchersMatcher = {}

describe('ShareImportExportData YAML matcher import', () => {
  it('drops empty matchers but keeps nested and legacy flat matchers for multi-request YAML import', async () => {
    mockYamlImport([
      {
        ...createRequest(),
        Matchers: [emptyMatcher, validMatcher, legacyFlatMatcher, missingSubMatchersMatcher],
      },
      { ...createRequest(), Matchers: [emptyMatcher] },
    ])
    const emitSpy = vi.spyOn(emiter, 'emit')

    openYamlImport()
    emiter.emit('onImportYamlEditorChange', 'raw: []')
    mocks.modal.options.onOk()

    await waitFor(() =>
      expect(emitSpy.mock.calls.some(([name]) => name === 'onFuzzerSequenceImportUpdateMenu')).toBe(true),
    )
    const call = emitSpy.mock.calls.find(([name]) => name === 'onFuzzerSequenceImportUpdateMenu') as any
    const payload = JSON.parse(call[1] as string)
    expect(payload.groupChildren[0].pageParams.advancedConfigValue.matchers).toEqual([validMatcher, legacyFlatMatcher])
    expect(payload.groupChildren[1].pageParams.advancedConfigValue.matchers).toEqual([])
  })

  it('drops empty matchers but keeps nested and legacy flat matchers for single-request YAML import', async () => {
    mockYamlImport([
      {
        ...createRequest(),
        Matchers: [emptyMatcher, validMatcher, legacyFlatMatcher, missingSubMatchersMatcher],
      },
    ])

    openYamlImport()
    emiter.emit('onImportYamlEditorChange', 'raw: []')
    mocks.modal.options.onOk()

    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('send-to-tab', expect.anything()))
    const call = mocks.invoke.mock.calls.find(([channel]) => channel === 'send-to-tab')!
    expect(call[1].data.advancedConfigValue.matchers).toEqual([validMatcher, legacyFlatMatcher])
  })
})
