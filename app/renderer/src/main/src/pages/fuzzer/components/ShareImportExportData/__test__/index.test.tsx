import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import emiter from '@/utils/eventBus/eventBus'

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
  Matchers: [],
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

beforeEach(() => {
  vi.clearAllMocks()
  mocks.modal.options = undefined
  mocks.menu.options = undefined
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('ShareImportExportData YAML hot patch defaults', () => {
  it('disables hot patch for multi-request YAML import', async () => {
    mocks.invoke.mockImplementation((channel: string) => {
      if (channel === 'ImportHTTPFuzzerTaskFromYaml') {
        return Promise.resolve({
          Status: { Ok: true, Reason: '' },
          Requests: { Requests: [createRequest(), createRequest()] },
        })
      }
      return Promise.resolve(undefined)
    })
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
    })
  })

  it('disables hot patch for single-request YAML import', async () => {
    mocks.invoke.mockImplementation((channel: string) => {
      if (channel === 'ImportHTTPFuzzerTaskFromYaml') {
        return Promise.resolve({
          Status: { Ok: true, Reason: '' },
          Requests: { Requests: [createRequest()] },
        })
      }
      return Promise.resolve(undefined)
    })

    openYamlImport()
    emiter.emit('onImportYamlEditorChange', 'raw: []')
    mocks.modal.options.onOk()

    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('send-to-tab', expect.anything()))
    const call = mocks.invoke.mock.calls.find(([channel]) => channel === 'send-to-tab')!
    expect(call[1].data.advancedConfigValue.disableHotPatch).toBe(true)
  })
})
