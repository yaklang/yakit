import type React from 'react'
import { useLayoutEffect, useState } from 'react'
import type * as Hooks from 'ahooks'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NewHTTPPacketEditor, type NewHTTPPacketEditorProp } from '../editors'
import { BeautifyButton } from '@/components/yakitUI/YakitButton/EditorToolbarButton'
import { useEditorHeaderVisibility } from '@/store/editorHeaderVisibility'
import { RemoteHistoryGV } from '@/enums/history'

const mocks = vi.hoisted(() => ({
  newWebFuzzerTab: vi.fn(),
  width: 1000,
  detect: vi.fn(),
  render: vi.fn(),
  noop: vi.fn(),
  save: vi.fn(),
  editors: [] as { search: (line: number | null) => void; hiddenAreas: ReturnType<typeof vi.fn> }[],
}))
vi.mock('../prettifyPacket', () => ({
  formatPacketRender: mocks.detect,
  prettifyPacketRender: mocks.render,
  prettifyPacketCode: vi.fn(),
}))
vi.mock('ahooks', async (original) => ({
  ...(await original<typeof Hooks>()),
  useSize: () => ({ width: mocks.width, height: 500 }),
}))
vi.mock('react-monaco-editor', () => ({ default: () => null, monaco: { editor: {} } }))
vi.mock('../monacoSpec/theme', () => ({ applyYakitMonacoTheme: vi.fn() }))
vi.mock('../monacoSpec/fuzzHTTPMonacoSpec', () => ({}))
vi.mock('../monacoSpec/yakEditor', () => ({ setEditorContext: vi.fn(), YAK_FORMATTER_COMMAND_ID: 'format' }))
vi.mock('../monacoSpec/html', () => ({}))
vi.mock('@/utils/editorMarkers', () => ({ ConvertYakStaticAnalyzeErrorToMarker: vi.fn() }))
vi.mock('@/components/yakitUI/YakitEditor/extraYakitEditor', () => ({
  HTTPPacketYakitEditor: ({ value, setValue, editorDidMount }) => {
    const [document] = useState(() => {
      const listeners = new Set<() => void>()
      const findListeners = new Set<() => void>()
      const findState = {
        isRevealed: false,
        currentMatch: null as { startLineNumber: number; endLineNumber: number } | null,
        onFindReplaceStateChange: (fn: () => void) => {
          findListeners.add(fn)
          return { dispose: () => findListeners.delete(fn) }
        },
      }
      const hiddenAreas = vi.fn()
      mocks.editors.push({
        hiddenAreas,
        search: (line) => {
          findState.isRevealed = line !== null
          findState.currentMatch = line === null ? null : { startLineNumber: line, endLineNumber: line }
          findListeners.forEach((fn) => fn())
        },
      })
      const model = {
        value,
        getValue: () => model.value,
        getLineCount: () => model.value.split('\n').length,
        getLineContent: (n: number) => model.value.split('\n')[n - 1],
      }
      return {
        model,
        listeners,
        editor: {
          getModel: () => model,
          setSelection: vi.fn(),
          setHiddenAreas: hiddenAreas,
          getContribution: () => ({ getState: () => findState }),
          onDidChangeModelContent: (fn: () => void) => {
            listeners.add(fn)
            return { dispose: () => listeners.delete(fn) }
          },
          onDidChangeModel: () => ({ dispose: vi.fn() }),
          onDidDispose: () => ({ dispose: vi.fn() }),
        },
      }
    })
    useLayoutEffect(() => {
      editorDidMount(document.editor)
    }, [document, editorDidMount])
    // Controlled value updates change Monaco's document but suppress its onChange callback.
    useLayoutEffect(() => {
      if (document.model.value !== value) {
        document.model.value = value
        document.listeners.forEach((fn) => fn())
      }
    }, [document, value])
    return (
      <>
        <div data-testid="packet">{value}</div>
        <textarea
          aria-label="packet input"
          value={value}
          onChange={(event) => {
            document.model.value = event.target.value
            setValue(event.target.value)
            document.listeners.forEach((fn) => fn())
          }}
        />
      </>
    )
  },
}))
vi.mock('@/components/yakitUI/YakitEditor/binaryFuzztag', () => ({
  packetTextToRawBytes: (text: string) => new TextEncoder().encode(text),
  rawBytesToPacketText: (bytes: Uint8Array) => {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
    if (!text.includes('\uFFFD')) return text
    const split = text.indexOf('\r\n\r\n')
    return split < 0 ? `{{unquote(${text})}}` : `${text.slice(0, split + 4)}{{unquote(${text.slice(split + 4)})}}`
  },
  originValueMatchesOriginalPackage: (text: string, bytes: Uint8Array) => {
    const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
    const binary =
      utf8.includes('\uFFFD') ||
      [...utf8].some((char) => {
        const code = char.charCodeAt(0)
        return code <= 0x08 || code === 0x0b || code === 0x0c || (code >= 0x0e && code <= 0x1f)
      })
    return binary && text === utf8
  },
}))
vi.mock('@/utils/kv', () => ({ getRemoteValue: async () => undefined, setRemoteValue: mocks.save }))
vi.mock('antd', () => ({
  Card: ({ title, extra, children }: React.PropsWithChildren<{ title?: React.ReactNode; extra?: React.ReactNode }>) => (
    <div>
      {title}
      {extra}
      {children}
    </div>
  ),
  Tooltip: ({ title, children }: React.PropsWithChildren<{ title?: React.ReactNode }>) => (
    <span title={typeof title === 'string' ? title : undefined}>{children}</span>
  ),
  Form: Object.assign(({ children }: React.PropsWithChildren) => <form>{children}</form>, {
    Item: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  }),
}))
vi.mock('@ant-design/icons', () => ({
  EnterOutlined: () => null,
  FullscreenOutlined: () => null,
  SettingOutlined: () => null,
  ThunderboltFilled: () => null,
}))
vi.mock('@yakit-libs/yakit-ui-icons/outline', () => ({
  DotsVerticalOutlined: () => <svg data-testid="more" />,
  WandOutlined: () => <svg data-testid="wand" />,
  EyeOffOutlined: () => null,
  EyeOutlined: () => null,
}))
vi.mock('@/components/yakitUI/YakitTag/YakitCheckableTag', () => ({
  YakitCheckableTag: ({
    checked,
    onChange,
    children,
  }: React.PropsWithChildren<{ checked: boolean; onChange: (checked: boolean) => void }>) => (
    <button aria-pressed={checked} onClick={() => onChange(!checked)}>
      {children}
    </button>
  ),
}))
vi.mock('@/components/yakitUI/YakitSwitch/YakitSwitch', () => ({
  YakitSwitch: ({ checked, onChange, ...props }) => (
    <input type="checkbox" role="switch" checked={checked} onChange={() => onChange(!checked)} {...props} />
  ),
}))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({ icon, size, type, children, ...props }) => (
    <button {...props}>
      {icon}
      {children}
    </button>
  ),
}))
vi.mock('@/components/yakitUI/YakitEditor/BinaryFuzztagHexEditor', () => ({
  BinaryFuzztagHexEditor: ({ dataRef, onChange }) => (
    <button
      data-testid="hex-editor"
      onClick={() => {
        dataRef.current = new TextEncoder().encode('GET /hex HTTP/1.1\r\nAccept: */*\r\n\r\n')
        onChange()
      }}
    >
      Edit HEX
    </button>
  ),
}))
vi.mock('@/components/yakitUI/YakitPopover/YakitPopover', () => ({
  YakitPopover: ({ children, content }: React.PropsWithChildren<{ content?: React.ReactNode }>) => (
    <>
      {children}
      {content}
    </>
  ),
}))
vi.mock('@/components/yakitUI/YakitSelect/YakitSelect', () => ({ YakitSelect: () => null }))
vi.mock('@/components/yakitUI/YakitModal/YakitModalConfirm', () => ({ showYakitModal: vi.fn() }))
vi.mock('@/components/yakitUI/YakitDrawer/YakitDrawer', () => ({ showYakitDrawer: vi.fn() }))
vi.mock('../eventBus/eventBus', () => ({ default: { on: vi.fn(), off: vi.fn() } }))
vi.mock('@/pages/plugins/builtInData', () => ({ GetPluginLanguage: () => 'http' }))
vi.mock('@/hook/useTheme', () => ({ useTheme: () => ({ theme: 'light' }) }))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: 'zh' } }),
}))
vi.mock('@/store/editorFontSize', () => ({
  fontSizeOptions: [],
  useEditorFontSize: () => ({ fontSize: 12, setFontSize: mocks.noop, initFontSize: mocks.noop }),
}))
vi.mock('@/store/editorShowLineBreaks', () => ({
  useEditorShowLineBreaks: () => ({
    showLineBreaks: false,
    setShowLineBreaks: mocks.noop,
    initShowLineBreaks: mocks.noop,
  }),
}))
vi.mock('../notification', () => ({ failed: vi.fn(), yakitNotify: vi.fn(), yakitFailed: vi.fn() }))
vi.mock('../tool', () => ({ JSONParseLog: JSON.parse }))
vi.mock('@/components/yakitUI/YakitEditor/editorUtils', () => ({ resolveWebFuzzerPacket: (_, packet) => packet }))
vi.mock('@/pages/fuzzer/HTTPFuzzerPage', () => ({ newWebFuzzerTab: mocks.newWebFuzzerTab }))

const a = new TextEncoder().encode('HTTP/1.1 200 OK\r\n\r\nresponse A')
const b = new TextEncoder().encode('HTTP/1.1 200 OK\r\n\r\nresponse B')
const getNetwork = vi.fn(() => ({ Proxy: 'http://proxy:8080' }))
const props: NewHTTPPacketEditorProp = {
  originValue: new TextDecoder().decode(a),
  originalPackage: a,
  url: 'https://target.test/page',
  previewResponseId: 'A',
  isResponse: true,
  readOnly: true,
  showDefaultExtra: false,
  getPreviewNetwork: getNetwork,
}
const next = { ...props, originValue: new TextDecoder().decode(b), originalPackage: b, previewResponseId: 'B' }
const clickRender = () => fireEvent.click(screen.getByRole('button', { name: 'NewHTTPPacketEditor.render' }))
const advance = (ms: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  mocks.editors.length = 0
  mocks.width = 1000
  mocks.save.mockResolvedValue(undefined)
  useEditorHeaderVisibility.setState({ hidden: { request: false, response: false } })
  mocks.detect.mockImplementation((_packet, done) => done('<p>renderable</p>'))
  mocks.render.mockReset().mockResolvedValue('<p>preview</p>')
})
afterEach(async () => {
  cleanup()
  await act(async () => {})
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('NewHTTPPacketEditor preview interactions', () => {
  it.each(['extra', 'AfterBeautifyRenderBtn', 'extraEnd'] as const)('switches %s actions at 600px', (slot) => {
    const onClick = vi.fn()
    const action = <BeautifyButton onClick={onClick} />
    const editorProps = { ...props, isShowBeautifyRender: false, [slot]: action }
    mocks.width = 599
    const view = render(<NewHTTPPacketEditor {...editorProps} />)
    const button = () => screen.getByRole('button', { name: 'YakitButton.beautify' })
    expect(button()).toContainElement(screen.getByTestId('wand'))
    expect(button().textContent).toBe('')
    fireEvent.click(button())
    expect(onClick).toHaveBeenCalledOnce()

    mocks.width = 600
    view.rerender(<NewHTTPPacketEditor {...editorProps} title="Response" />)
    expect(button()).toHaveTextContent('YakitButton.beautify')
    expect(screen.queryByTestId('wand')).toBeNull()
  })

  it('respects the compact and disabled props outside an editor toolbar', () => {
    const view = render(<BeautifyButton compact disabled />)
    const button = () => screen.getByRole('button', { name: 'YakitButton.beautify' })
    expect(button()).toBeDisabled()
    expect(button()).toContainElement(screen.getByTestId('wand'))

    view.rerender(<BeautifyButton compact={false} />)
    expect(button()).toBeEnabled()
    expect(button()).toHaveTextContent('YakitButton.beautify')
    expect(screen.queryByTestId('wand')).toBeNull()
  })

  it('does not add a compact beautify action when disabled or unavailable', () => {
    mocks.width = 599
    const view = render(<NewHTTPPacketEditor {...props} isShowBeautifyRender={false} />)
    expect(screen.queryByTestId('wand')).toBeNull()
    view.rerender(<NewHTTPPacketEditor {...props} originValue={'x'.repeat(512 * 1024 + 1)} />)
    expect(screen.queryByTestId('wand')).toBeNull()
    expect(screen.getByRole('button', { name: 'HEX' })).toBeInTheDocument()
  })

  it('keeps beautify accessible when the other options collapse and preserves selection on resize', () => {
    mocks.width = 450
    const view = render(<NewHTTPPacketEditor {...props} />)
    const button = () => screen.getByRole('button', { name: 'YakitButton.beautify' })
    expect(button()).toContainElement(screen.getByTestId('wand'))
    expect(button().textContent).toBe('')
    fireEvent.click(button())
    expect(button()).toHaveAttribute('aria-pressed', 'true')

    mocks.width = 600
    view.rerender(<NewHTTPPacketEditor {...props} title="Response" />)
    expect(button()).toHaveTextContent('YakitButton.beautify')
    expect(button()).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(button())
    expect(button()).toHaveAttribute('aria-pressed', 'false')
  })

  it('keeps a single beautify control and other modes when compact type tags render', () => {
    mocks.width = 590
    render(<NewHTTPPacketEditor {...props} />)
    const beautifyButtons = screen.getAllByRole('button', { name: 'YakitButton.beautify' })
    expect(beautifyButtons).toHaveLength(1)
    expect(beautifyButtons[0]).toContainElement(screen.getByTestId('wand'))
    expect(screen.getByRole('button', { name: 'HEX' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.render' })).toBeInTheDocument()
  })

  it('puts the collapsed menu first in compact request toolbars', () => {
    mocks.width = 520
    const extra = <button>Browser</button>
    const view = render(<NewHTTPPacketEditor {...props} extra={extra} showHeaderVisibilityToggle />)
    const more = () => screen.getByTestId('more')
    expect(more().parentElement?.firstElementChild).toBe(more())

    view.rerender(<NewHTTPPacketEditor {...props} isResponse={false} extra={extra} showHeaderVisibilityToggle />)
    const browser = screen.getByRole('button', { name: 'Browser' })
    const headerToggle = screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })
    const beautify = screen.getByTestId('wand')
    expect(more().parentElement?.firstElementChild).toBe(more())
    expect(more().compareDocumentPosition(browser) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(more().compareDocumentPosition(headerToggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(more().compareDocumentPosition(beautify) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  const headerCases = [
    ['request', false, 'NewHTTPPacketEditor.hideRequestHeaders'],
    ['response', true, 'NewHTTPPacketEditor.hideResponseHeaders'],
  ] as const

  it.each(headerCases)(
    'moves the History %s header toggle into the compact type menu',
    (_role, isResponse, headerLabel) => {
      mocks.width = 399
      render(
        <NewHTTPPacketEditor
          {...props}
          isResponse={isResponse}
          extra={<button>Browser</button>}
          showHeaderVisibilityToggle
          compactPacketToolbar
        />,
      )

      const headerToggle = screen.getByRole('switch', { name: headerLabel })
      const browser = screen.getByRole('button', { name: 'Browser' })
      const more = screen.getByTestId('more')
      expect(headerToggle).not.toBeChecked()
      expect(more.compareDocumentPosition(headerToggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(headerToggle.compareDocumentPosition(browser) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      fireEvent.click(headerToggle)
      expect(headerToggle).toBeChecked()
    },
  )

  it.each(headerCases)(
    'keeps History %s beautify state across the 400px boundary',
    (_role, isResponse, headerLabel) => {
      mocks.width = 400
      const editorProps = { ...props, isResponse, compactPacketToolbar: true, showHeaderVisibilityToggle: true }
      const view = render(<NewHTTPPacketEditor {...editorProps} />)

      expect(screen.queryByTestId('more')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'YakitButton.beautify' }))
      expect(screen.getByRole('button', { name: 'YakitButton.beautify' })).toHaveAttribute('aria-pressed', 'true')

      mocks.width = 399
      view.rerender(<NewHTTPPacketEditor {...editorProps} title="Compact editor" />)
      expect(screen.getByTestId('more')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'YakitButton.beautify' })).toBeNull()
      const beautify = screen.getByRole('switch', { name: 'YakitButton.beautify' })
      expect(beautify).toBeChecked()
      fireEvent.click(beautify)
      expect(beautify).not.toBeChecked()

      mocks.width = 400
      view.rerender(<NewHTTPPacketEditor {...editorProps} title="Editor" />)
      expect(screen.queryByTestId('more')).toBeNull()
      expect(screen.getByRole('button', { name: 'YakitButton.beautify' })).toHaveAttribute('aria-pressed', 'false')
      expect(screen.getByRole('button', { name: headerLabel })).toBeInTheDocument()
    },
  )

  it('keeps the History request header toggle in the toolbar when the menu is unavailable', () => {
    mocks.width = 399
    render(<NewHTTPPacketEditor originValue="" isResponse={false} showHeaderVisibilityToggle compactPacketToolbar />)

    expect(screen.queryByTestId('more')).toBeNull()
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })).toBeInTheDocument()
  })

  it.each(headerCases)(
    'moves Web Fuzzer %s header toggle into the existing compact menu',
    (_role, isResponse, headerLabel) => {
      mocks.width = 580
      const editorProps = { ...props, isResponse, showHeaderVisibilityToggle: true, headerVisibilityInMore: true }
      const view = render(<NewHTTPPacketEditor {...editorProps} />)
      expect(screen.queryByTestId('more')).toBeNull()
      expect(screen.getByRole('button', { name: headerLabel })).toBeInTheDocument()

      mocks.width = 579
      view.rerender(<NewHTTPPacketEditor {...editorProps} title="Compact" />)
      const headerToggle = screen.getByRole('switch', { name: headerLabel })
      expect(screen.getByTestId('more')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: headerLabel })).toBeNull()
      expect(headerToggle).not.toBeChecked()
      fireEvent.click(headerToggle)
      expect(headerToggle).toBeChecked()

      view.rerender(<NewHTTPPacketEditor {...editorProps} title="HEX" noShowHex={false} />)
      expect(headerToggle).toBeDisabled()
    },
  )

  it('omits beautify from the compact type-options popover while keeping other modes', () => {
    mocks.width = 450
    render(<NewHTTPPacketEditor {...props} />)
    expect(screen.getByRole('button', { name: 'YakitButton.beautify' })).toBeInTheDocument()
    expect(screen.getByText('HEX')).toBeInTheDocument()
    expect(screen.getByText('NewHTTPPacketEditor.render')).toBeInTheDocument()
    expect(screen.queryByText('YakitButton.beautify')).toBeNull()
  })

  it('requires the real render control and waits for the 300 ms debounce', async () => {
    const view = render(<NewHTTPPacketEditor {...props} />)
    expect(mocks.render).not.toHaveBeenCalled()
    expect(getNetwork).not.toHaveBeenCalled()
    clickRender()
    await advance(299)
    expect(mocks.render).not.toHaveBeenCalled()
    await advance(1)
    expect(mocks.render).toHaveBeenCalledExactlyOnceWith(
      a,
      expect.objectContaining({ network: { Proxy: 'http://proxy:8080' } }),
    )
    expect(view.container.querySelector('iframe')?.getAttribute('srcdoc')).toBe('<p>preview</p>')
    expect(view.container.querySelector('iframe')?.getAttribute('sandbox')).toBe('')
  })

  it('restores render mode without granting online loading', async () => {
    render(<NewHTTPPacketEditor {...props} typeOptionVal="render" />)
    await advance(300)
    expect(mocks.render).toHaveBeenCalledExactlyOnceWith(a, expect.objectContaining({ network: undefined }))
    expect(getNetwork).not.toHaveBeenCalled()
  })

  it('revokes the click when the response changes during debounce', async () => {
    const view = render(<NewHTTPPacketEditor {...props} />)
    clickRender()
    await advance(100)
    view.rerender(<NewHTTPPacketEditor {...next} />)
    await advance(299)
    expect(mocks.render).not.toHaveBeenCalled()
    await advance(1)
    expect(mocks.render).toHaveBeenCalledExactlyOnceWith(b, expect.objectContaining({ network: undefined }))
  })

  it('cancels the old request and prevents its late result from replacing the new response', async () => {
    let resolveA!: (html: string) => void
    let resolveB!: (html: string) => void
    mocks.render
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveA = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveB = resolve
          }),
      )
    const view = render(<NewHTTPPacketEditor {...props} />)
    clickRender()
    await advance(300)
    const first = mocks.render.mock.calls[0][1].signal as AbortSignal
    expect(first.aborted).toBe(false)
    view.rerender(<NewHTTPPacketEditor {...next} />)
    expect(first.aborted).toBe(true)
    await advance(300)
    await act(async () => {
      resolveB('<p>B</p>')
    })
    expect(view.container.querySelector('iframe')?.getAttribute('srcdoc')).toBe('<p>B</p>')
    await act(async () => {
      resolveA('<p>stale A</p>')
    })
    expect(view.container.querySelector('iframe')?.getAttribute('srcdoc')).toBe('<p>B</p>')
  })

  it.each(['leave render', 'unmount'])('cancels the active request on %s', async (action) => {
    mocks.render.mockImplementation(() => new Promise(() => {}))
    const view = render(<NewHTTPPacketEditor {...props} />)
    clickRender()
    await advance(300)
    const signal = mocks.render.mock.calls[0][1].signal as AbortSignal
    if (action === 'unmount') view.unmount()
    else clickRender()
    expect(signal.aborted).toBe(true)
    expect(view.container.querySelector('iframe')).toBeNull()
  })

  it('cancels a pending debounce on unmount', async () => {
    const view = render(<NewHTTPPacketEditor {...props} />)
    clickRender()
    view.unmount()
    await advance(300)
    expect(mocks.render).not.toHaveBeenCalled()
  })
})

describe('NewHTTPPacketEditor header visibility controls', () => {
  const request = 'GET / HTTP/1.1\nAccept: */*\nHost: example.com\n\nbody'
  const RequestEditor = ({ initialHidden = false, ...rest }: NewHTTPPacketEditorProp & { initialHidden?: boolean }) => {
    const [hidden, setHidden] = useState(initialHidden)
    return (
      <NewHTTPPacketEditor
        {...rest}
        showHeaderVisibilityToggle
        requestHeadersHidden={hidden}
        onRequestHeadersHiddenChange={setHidden}
      />
    )
  }
  const ResponseEditor = ({
    initialHidden = false,
    ...rest
  }: NewHTTPPacketEditorProp & { initialHidden?: boolean }) => {
    const [hidden, setHidden] = useState(initialHidden)
    return (
      <NewHTTPPacketEditor
        {...rest}
        showHeaderVisibilityToggle
        responseHeadersHidden={hidden}
        onResponseHeadersHiddenChange={setHidden}
      />
    )
  }
  const response = 'HTTP/1.1 200 OK\nServer: example\nContent-Length: 0\n\nbody'

  it.each([true, false])('sends the current switch (%s) over the shared preference', async (hidden) => {
    useEditorHeaderVisibility.setState({ hidden: { request: !hidden, response: !hidden } })
    render(<RequestEditor originValue={request} initialHidden={hidden} sendToWebFuzzer />)
    fireEvent.click(screen.getByText('FUZZ'))
    await act(async () => vi.dynamicImportSettled())
    expect(mocks.newWebFuzzerTab).toHaveBeenCalledWith(
      expect.objectContaining({ request, requestHeadersHidden: hidden }),
    )
  })

  it('shared-mode request editor sends its effective visibility', async () => {
    render(<NewHTTPPacketEditor originValue={request} showHeaderVisibilityToggle sendToWebFuzzer />)
    await act(async () => {})
    act(() => useEditorHeaderVisibility.setState({ hidden: { request: true, response: false } }))
    fireEvent.click(screen.getByText('FUZZ'))
    await act(async () => vi.dynamicImportSettled())
    expect(mocks.newWebFuzzerTab).toHaveBeenLastCalledWith(expect.objectContaining({ requestHeadersHidden: true }))

    fireEvent.click(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' }))
    await act(async () => {})
    fireEvent.click(screen.getByText('FUZZ'))
    await act(async () => vi.dynamicImportSettled())
    expect(mocks.newWebFuzzerTab).toHaveBeenLastCalledWith(expect.objectContaining({ requestHeadersHidden: false }))
  })

  it('response editor forwards its request visibility prop when sending', async () => {
    render(
      <NewHTTPPacketEditor
        originValue={response}
        isResponse
        showHeaderVisibilityToggle
        requestHeadersHidden={true}
        sendToWebFuzzer
      />,
    )
    fireEvent.click(screen.getByText('FUZZ'))
    await act(async () => vi.dynamicImportSettled())
    expect(mocks.newWebFuzzerTab).toHaveBeenLastCalledWith(expect.objectContaining({ requestHeadersHidden: true }))
  })

  it('new request tabs stay expanded even when the shared preference is enabled', () => {
    useEditorHeaderVisibility.setState({ hidden: { request: true, response: false } })
    render(<NewHTTPPacketEditor originValue={request} showHeaderVisibilityToggle requestHeadersHidden={false} />)
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it.each([
    ['typing a header', request.replace('example.com', 'edited.test')],
    ['typing in the body', request + ' changed'],
    ['pasting a full request', 'POST /pasted HTTP/1.1\nAccept: text/plain\n\npasted body'],
    ['cutting the packet', ''],
    ['undo/redo', request.replace('Accept: */*\n', '')],
  ])('%s turns off only the current request without changing the saved default', (_operation, edited) => {
    useEditorHeaderVisibility.setState({ hidden: { request: true, response: true } })
    const onChange = vi.fn()
    render(
      <>
        <RequestEditor originValue={request} initialHidden onChange={onChange} />
        <RequestEditor originValue={request} initialHidden />
        <NewHTTPPacketEditor {...props} showHeaderVisibilityToggle />
      </>,
    )
    fireEvent.change(screen.getAllByRole('textbox', { name: 'packet input' })[0], { target: { value: edited } })
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(onChange).toHaveBeenLastCalledWith(edited)
    expect(useEditorHeaderVisibility.getState().hidden.request).toBe(true)
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('manual toggles and later global defaults do not change other request tabs', () => {
    render(
      <>
        <RequestEditor originValue={request} />
        <RequestEditor originValue={request} />
      </>,
    )
    fireEvent.click(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })[0])
    act(() => useEditorHeaderVisibility.setState({ hidden: { request: true, response: false } }))
    expect(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })).toHaveLength(1)
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('rerendering without document changes preserves the tab state, and never re-hides after an edit', () => {
    const view = render(<RequestEditor originValue={request} initialHidden refreshTrigger={0} />)
    view.rerender(<RequestEditor originValue={request} initialHidden refreshTrigger={1} />)
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.change(screen.getByRole('textbox', { name: 'packet input' }), { target: { value: request + ' edit' } })
    view.rerender(<RequestEditor originValue={request} initialHidden refreshTrigger={2} />)
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    fireEvent.click(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' }))
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('editing HEX turns off request hiding before switching back to text', async () => {
    const view = render(<RequestEditor originValue={request} initialHidden noShowHex={false} />)
    await advance(0)
    fireEvent.click(screen.getByTestId('hex-editor'))
    view.rerender(<RequestEditor originValue={request} initialHidden noShowHex />)
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('keeps the selected sequence step hidden on controlled replacement until a real edit', () => {
    const change = vi.fn()
    const step = (originValue: string, refreshTrigger: number, hidden: boolean) => (
      <NewHTTPPacketEditor
        originValue={originValue}
        refreshTrigger={refreshTrigger}
        showHeaderVisibilityToggle
        preserveHeadersOnRefresh
        requestHeadersHidden={hidden}
        onRequestHeadersHiddenChange={change}
      />
    )
    const view = render(step(request, 0, false))
    const next = 'GET /next HTTP/1.1\nHost: example.com\nAccept: */*\n\nbody'
    view.rerender(step(next, 1, true))
    expect(change).not.toHaveBeenCalled()
    expect(mocks.editors.at(-1)?.hiddenAreas.mock.lastCall?.[0]).toMatchObject([{ startLineNumber: 3 }])
    fireEvent.change(screen.getByRole('textbox', { name: 'packet input' }), { target: { value: next + ' edit' } })
    expect(change).toHaveBeenCalledExactlyOnceWith(false)
  })

  it('a controlled document replacement also turns off hiding, while initial loading does not', () => {
    const view = render(<RequestEditor originValue={request} initialHidden refreshTrigger={0} />)
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    view.rerender(<RequestEditor originValue={request + ' replacement'} initialHidden refreshTrigger={1} />)
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByTestId('packet')).toHaveTextContent('replacement')
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('search reveals only the current request and leaves preferences and other views untouched', () => {
    useEditorHeaderVisibility.setState({ hidden: { request: true, response: true } })
    render(
      <>
        <RequestEditor originValue={request} initialHidden />
        <RequestEditor originValue={request} initialHidden />
        <NewHTTPPacketEditor {...props} showHeaderVisibilityToggle />
      </>,
    )
    act(() => mocks.editors[0].search(2))
    expect(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(useEditorHeaderVisibility.getState().hidden).toEqual({ request: true, response: true })
    expect(mocks.save).not.toHaveBeenCalled()
    act(() => mocks.editors[0].search(null))
    fireEvent.click(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' }))
    expect(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveLength(2)
  })

  it('search reveals one response without saving, and its eye button can re-enable the existing default', async () => {
    const response = 'HTTP/1.1 200 OK\nServer: example\n\nbody'
    useEditorHeaderVisibility.setState({ hidden: { request: false, response: true } })
    render(
      <>
        <NewHTTPPacketEditor {...props} originValue={response} showHeaderVisibilityToggle />
        <NewHTTPPacketEditor {...props} originValue={response} showHeaderVisibilityToggle />
      </>,
    )
    act(() => mocks.editors[0].search(2))
    act(() => mocks.editors[0].search(null))
    const button = screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideResponseHeaders' })
    expect(button.closest('[title]')).toHaveAttribute('title', 'NewHTTPPacketEditor.hideResponseHeaders')
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(useEditorHeaderVisibility.getState().hidden.response).toBe(true)
    expect(mocks.save).not.toHaveBeenCalled()
    fireEvent.click(button)
    expect(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveLength(2)
    expect(mocks.save).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })[0])
    await advance(0)
    expect(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.hideResponseHeaders' })).toHaveLength(2)
    expect(mocks.save).toHaveBeenCalledTimes(1)
    expect(JSON.parse(mocks.save.mock.calls[0][1]).response.hidden).toBe(false)
  })

  it('keeps a searched response expanded across refreshes, but applies defaults to a new response or explicit preferences', () => {
    const response = 'HTTP/1.1 200 OK\nServer: example\n\nbody'
    useEditorHeaderVisibility.setState({ hidden: { request: false, response: true } })
    const view = render(
      <NewHTTPPacketEditor {...props} originValue={response} showHeaderVisibilityToggle refreshTrigger={0} />,
    )
    act(() => mocks.editors[0].search(2))
    act(() => mocks.editors[0].search(null))
    view.rerender(
      <NewHTTPPacketEditor {...props} originValue={response} showHeaderVisibilityToggle refreshTrigger={1} />,
    )
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    view.rerender(
      <NewHTTPPacketEditor {...props} originValue={response + ' new'} showHeaderVisibilityToggle refreshTrigger={2} />,
    )
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    act(() => mocks.editors[0].search(2))
    act(() => mocks.editors[0].search(null))
    act(() => useEditorHeaderVisibility.setState({ hidden: { request: false, response: true } }))
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('only exposes the opt-in control', () => {
    render(<NewHTTPPacketEditor {...props} />)
    expect(screen.queryByRole('button', { name: 'NewHTTPPacketEditor.hideResponseHeaders' })).toBeNull()
  })

  it('toggles request and response independently without changing the original packets', () => {
    const request = 'GET / HTTP/1.1\nAccept: */*\nHost: example.com\n\n'
    const response = 'HTTP/1.1 200 OK\nServer: example\nContent-Length: 0\n\n'
    const onChange = vi.fn()
    render(
      <>
        <RequestEditor
          originValue={request}
          isShowBeautifyRender={false}
          showDefaultExtra={false}
          onChange={onChange}
        />
        <NewHTTPPacketEditor {...props} originValue={response} showHeaderVisibilityToggle />
      </>,
    )
    onChange.mockClear()
    expect(screen.queryByRole('button', { name: 'HTTPHeaderVisibilitySettings.title' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' }))
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    fireEvent.click(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' }))
    expect(screen.getAllByTestId('packet').map((packet) => packet.textContent)).toEqual([request, response])
    expect(onChange).not.toHaveBeenCalled()
  })

  it('retains the toggle across HEX and render views and disables it outside the text editor', async () => {
    const view = render(<NewHTTPPacketEditor {...props} showHeaderVisibilityToggle />)
    fireEvent.click(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideResponseHeaders' }))
    const button = () => screen.getByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })
    view.rerender(<NewHTTPPacketEditor {...props} showHeaderVisibilityToggle noShowHex={false} />)
    expect(button()).toBeDisabled()
    view.rerender(<NewHTTPPacketEditor {...props} showHeaderVisibilityToggle />)
    expect(button()).toBeEnabled()
    expect(button()).toHaveAttribute('aria-pressed', 'true')
    clickRender()
    await advance(300)
    expect(button()).toBeDisabled()
    clickRender()
    expect(button()).toBeEnabled()
    expect(button()).toHaveAttribute('aria-pressed', 'true')
  })

  it('saves toggles and synchronizes existing and newly mounted editors of the same role', async () => {
    const view = render(
      <>
        <NewHTTPPacketEditor {...props} showHeaderVisibilityToggle />
        <NewHTTPPacketEditor {...props} showHeaderVisibilityToggle />
      </>,
    )
    fireEvent.click(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.hideResponseHeaders' })[0])
    await advance(0)
    expect(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveLength(2)
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith(RemoteHistoryGV.HTTPHeaderVisibility, expect.any(String))
    expect(JSON.parse(mocks.save.mock.calls[0][1]).response.hidden).toBe(true)
    view.unmount()
    render(<NewHTTPPacketEditor {...props} showHeaderVisibilityToggle />)
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(mocks.save).toHaveBeenCalledTimes(1)
  })

  it('manages response visibility per tab without touching the shared preference', () => {
    useEditorHeaderVisibility.setState({ hidden: { request: false, response: false } })
    render(<ResponseEditor {...props} originValue={response} />)
    fireEvent.click(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideResponseHeaders' }))
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(useEditorHeaderVisibility.getState().hidden.response).toBe(false)
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('editing a response in a tab reveals its headers without writing the shared preference', () => {
    useEditorHeaderVisibility.setState({ hidden: { request: false, response: true } })
    render(<ResponseEditor {...props} readOnly={false} originValue={response} initialHidden />)
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.change(screen.getByRole('textbox', { name: 'packet input' }), {
      target: { value: response + ' changed' },
    })
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.hideResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(useEditorHeaderVisibility.getState().hidden.response).toBe(true)
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('shares request visibility between editors without a tab state', async () => {
    useEditorHeaderVisibility.setState({ hidden: { request: false, response: false } })
    render(
      <>
        <NewHTTPPacketEditor originValue={request} showHeaderVisibilityToggle />
        <NewHTTPPacketEditor originValue={request} showHeaderVisibilityToggle />
      </>,
    )
    fireEvent.click(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })[0])
    await advance(0)
    expect(screen.getAllByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveLength(2)
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith(RemoteHistoryGV.HTTPHeaderVisibility, expect.any(String))
    expect(JSON.parse(mocks.save.mock.calls[0][1]).request.hidden).toBe(true)
  })

  it('editing a shared request keeps using the saved hidden state without writing preferences', () => {
    useEditorHeaderVisibility.setState({ hidden: { request: true, response: false } })
    render(
      <NewHTTPPacketEditor
        originValue={request}
        showHeaderVisibilityToggle
        isShowBeautifyRender={false}
        showDefaultExtra={false}
      />,
    )
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    fireEvent.change(screen.getByRole('textbox', { name: 'packet input' }), {
      target: { value: request + ' changed' },
    })
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showRequestHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(useEditorHeaderVisibility.getState().hidden.request).toBe(true)
    expect(mocks.save).not.toHaveBeenCalled()
  })

  it('只在 originValue 对应当前原始包时改用二进制展示', () => {
    const raw = new TextEncoder().encode('GET /raw HTTP/1.1\r\n\r\n')
    const current = new TextDecoder().decode(raw)
    const bare = 'GET /bare HTTP/1.1\r\n\r\n'
    const encoded = 'GET /raw HTTP/1.1\r\n\r\n编码正文'
    const view = render(
      <NewHTTPPacketEditor {...props} readOnly foldBinaryFuzztag originValue={current} originalPackage={raw} />,
    )
    expect(screen.getByTestId('packet')).toHaveTextContent('GET /raw')
    view.rerender(
      <NewHTTPPacketEditor {...props} readOnly foldBinaryFuzztag originValue={bare} originalPackage={raw} />,
    )
    expect(screen.getByTestId('packet')).toHaveTextContent('GET /bare')
    expect(screen.getByTestId('packet')).not.toHaveTextContent('GET /raw')
    view.rerender(
      <NewHTTPPacketEditor {...props} readOnly foldBinaryFuzztag originValue={encoded} originalPackage={raw} />,
    )
    expect(screen.getByTestId('packet')).toHaveTextContent('编码正文')
  })

  it('只读二进制包在视图匹配时改用 unquote 展示，bare 视图不被重写', () => {
    const header = new TextEncoder().encode('HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\n\r\n')
    const raw = new Uint8Array(header.length + 3)
    raw.set(header, 0)
    raw.set([0x00, 0xff, 0x41], header.length)
    const current = new TextDecoder().decode(raw)
    const view = render(
      <NewHTTPPacketEditor {...props} readOnly foldBinaryFuzztag originValue={current} originalPackage={raw} />,
    )
    expect(screen.getByTestId('packet')).toHaveTextContent('{{unquote(')
    view.rerender(
      <NewHTTPPacketEditor
        {...props}
        readOnly
        foldBinaryFuzztag
        originValue="GET /bare HTTP/1.1\r\n\r\n"
        originalPackage={raw}
      />,
    )
    expect(screen.getByTestId('packet')).toHaveTextContent('GET /bare')
    expect(screen.getByTestId('packet')).not.toHaveTextContent('{{unquote(')

    // 兼容仅通过 extraEditorProps.foldBinaryFuzztag 透传的调用方
    view.rerender(
      <NewHTTPPacketEditor
        {...props}
        readOnly
        originValue={current}
        originalPackage={raw}
        extraEditorProps={{ foldBinaryFuzztag: true }}
      />,
    )
    expect(screen.getByTestId('packet')).toHaveTextContent('{{unquote(')

    // false 仍然渲染内联预览，只是不折叠；undefined 才回到原始文本。
    view.rerender(
      <NewHTTPPacketEditor {...props} readOnly foldBinaryFuzztag={false} originValue={current} originalPackage={raw} />,
    )
    expect(screen.getByTestId('packet')).toHaveTextContent('{{unquote(')
    view.rerender(<NewHTTPPacketEditor {...props} readOnly originValue={current} originalPackage={raw} />)
    expect(screen.getByTestId('packet')).not.toHaveTextContent('{{unquote(')
  })

  it('keeps the opt-in control visible when the editor header is suppressed', () => {
    useEditorHeaderVisibility.setState({ hidden: { request: false, response: true } })
    render(<NewHTTPPacketEditor {...props} noHeader showHeaderVisibilityToggle />)
    expect(screen.getByRole('button', { name: 'NewHTTPPacketEditor.showResponseHeaders' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })
})
