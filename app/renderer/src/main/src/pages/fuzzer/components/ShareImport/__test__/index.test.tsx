import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  return { invoke }
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: 'zh' } }),
}))
vi.mock('@/store', () => ({
  useStore: () => ({ userInfo: { isLogin: false, token: '' } }),
}))
vi.mock('@/services/fetch', () => ({
  NetWorkApi: vi.fn(),
}))

import { NetWorkApi } from '@/services/fetch'
import { ShareImport } from '../index'

const originalHidden = useEditorHeaderVisibility.getState().hidden

beforeEach(() => {
  vi.clearAllMocks()
  mocks.invoke.mockResolvedValue(undefined)
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useEditorHeaderVisibility.setState({ hidden: originalHidden })
})

describe('ShareImport WebFuzzer share forwarding', () => {
  it('forwards fuzzer share content through sendToWebFuzzer with shared header visibility', async () => {
    useEditorHeaderVisibility.setState({ hidden: { request: true, response: false } })
    vi.mocked(NetWorkApi).mockImplementation(async (params) => {
      if (params.url === 'module/extract/pwd') return false
      if (params.url === 'module/extract') {
        return { module: 'fuzzer', extract_content: '{"request":"GET / HTTP/1.1"}' }
      }
      return undefined
    })
    const onClose = vi.fn()
    render(<ShareImport onClose={onClose} />)

    fireEvent.change(screen.getByPlaceholderText('WebFuzzer.ShareImport.pleaseEnterShareId'), {
      target: { value: 'share-1' },
    })
    fireEvent.click(screen.getByText('YakitButton.ok'))

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith('send-to-tab', {
        type: 'fuzzer',
        data: {
          shareContent: '{"request":"GET / HTTP/1.1"}',
          requestHeadersHidden: true,
        },
      }),
    )
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
})
