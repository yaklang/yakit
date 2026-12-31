import { readFileSync } from 'node:fs'
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import ts from 'typescript'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as YakitPopoverModule from '../../../components/yakitUI/YakitPopover/YakitPopover'
import { consumeMcpWebFuzzerExecution, queueMcpWebFuzzerExecution } from '../../../utils/eventBus/events/webFuzzer'
import { createMcpWebFuzzerExecutionSlot } from '../mcpWebFuzzerExecutionSlot'
import {
  canTriggerSendShortcut,
  collapseFuzzerRequestOptions,
  FuzzerBinarySwitches,
  FuzzerRequestMore,
  FuzzerRequestToolbar,
  newWebFuzzerTab,
  SecondNodeExtra,
  type FuzzerResponse,
} from '../HTTPFuzzerPage'
import { useFuzzerBinaryFold } from '../fuzzerBinaryFold'
import { binaryDisplayEnabledStore, useBinaryDisplayEnabled } from '@/store/binaryDisplayEnabled'
import { RemoteHistoryGV } from '@/enums/history'
import * as kv from '@/utils/kv'
import { useEditorHeaderVisibility } from '@/store/editorHeaderVisibility'
import { onSendToTab } from '@/components/HTTPFlowTable/HTTPFlowTable.actions'
import type { HTTPFlow } from '@/components/HTTPFlowTable/HTTPFlowTable.constants'

// 依赖链会拉到 lottie-web / xterm，模块加载期探测 canvas，jsdom 不支持
vi.mock('lottie-web', () => ({ default: { loadAnimation: vi.fn(), destroy: vi.fn() } }))
vi.mock('@xterm/xterm', () => ({ Terminal: vi.fn() }))

// HTTPFuzzerPage 模块顶层会 window.require('electron')
vi.hoisted(() => {
  const ipcRenderer = {
    on: () => undefined,
    off: () => undefined,
    once: () => undefined,
    removeListener: () => undefined,
    removeAllListeners: () => undefined,
    send: () => undefined,
    invoke: () => Promise.resolve(undefined),
  }
  ;(window as unknown as { require: (id: string) => unknown }).require = (id: string) => {
    if (id === 'electron') return { ipcRenderer }
    return {}
  }
})

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string) => key,
    i18n: { language: 'zh' },
  }),
}))

// 受控替身：关闭请求走组件自己的 onOpenChange，才能断言组合期间被丢弃
vi.mock('../../../components/yakitUI/YakitPopover/YakitPopover', async (importOriginal) => {
  const { YakitPopover } = await importOriginal<typeof YakitPopoverModule>()
  return {
    YakitPopover: (props: React.ComponentProps<typeof YakitPopover>) => {
      const { open, onOpenChange, content, children } = props
      if (open === undefined) return <YakitPopover {...props} />
      return (
        <div>
          <button type="button" data-testid="search-popover-request-open" onClick={() => onOpenChange?.(true)}>
            open
          </button>
          <button type="button" data-testid="search-popover-request-close" onClick={() => onOpenChange?.(false)}>
            close
          </button>
          {children}
          {open ? (
            <div data-testid="search-popover-panel">{typeof content === 'function' ? content() : content}</div>
          ) : null}
        </div>
      )
    },
  }
})

/**
 * HTTPFuzzerPage MCP 生命周期接线（start / end / cancel）防回归。
 * 页面把状态收敛到 createMcpWebFuzzerExecutionSlot，此处覆盖状态转换本身。
 */
const pageId = 'http-fuzzer-page-mcp-lifecycle'

afterEach(() => {
  cleanup()
  while (consumeMcpWebFuzzerExecution(pageId)) {
    // drain module-local queue
  }
})

describe('send to Web Fuzzer', () => {
  const request = 'GET / HTTP/1.1\r\nAccept: */*\r\n\r\n'
  const original = useEditorHeaderVisibility.getState().hidden

  afterEach(() => {
    useEditorHeaderVisibility.setState({ hidden: original })
    vi.restoreAllMocks()
  })

  it.each([true, false])('uses shared visibility (%s) unless the editor overrides it', async (hidden) => {
    const invoke = vi.spyOn(window.require('electron').ipcRenderer, 'invoke')
    useEditorHeaderVisibility.setState({ hidden: { request: hidden, response: !hidden } })
    await onSendToTab({ SafeHTTPRequest: request } as HTTPFlow, true)
    expect(invoke).toHaveBeenCalledWith('send-to-tab', {
      type: 'fuzzer',
      data: expect.objectContaining({ request, requestHeadersHidden: hidden, openFlag: true }),
    })
    await newWebFuzzerTab({ request, requestHeadersHidden: !hidden, openFlag: false })
    expect(invoke).toHaveBeenCalledWith('send-to-tab', {
      type: 'fuzzer',
      data: expect.objectContaining({ request, requestHeadersHidden: !hidden, openFlag: false }),
    })
    expect(useEditorHeaderVisibility.getState().hidden.request).toBe(hidden)
  })
})

describe('HTTPFuzzerPage MCP execution lifecycle', () => {
  it('after end/release, can start the next queued command', () => {
    const slot = createMcpWebFuzzerExecutionSlot()
    const expiresAt = Date.now() + 10_000
    queueMcpWebFuzzerExecution({ executionId: 'first', pageId, expiresAt })
    queueMcpWebFuzzerExecution({ executionId: 'second', pageId, expiresAt })

    expect(slot.tryStart(pageId, false)).toBe('first')
    expect(slot.isInFlight()).toBe(true)
    // in-flight 时即使 busy=false 也不能抢占
    expect(slot.tryStart(pageId, false)).toBeUndefined()

    // 模拟 endToken：释放后可续消费
    expect(slot.release()).toBe(true)
    expect(slot.getFuzzerIndex()).toBeUndefined()
    expect(slot.tryStart(pageId, false)).toBe('second')
    expect(slot.getFuzzerIndex()).toBe('second')
  })

  it('after cancel/release, clears FuzzerIndex so manual send is not attributed to MCP', () => {
    const slot = createMcpWebFuzzerExecutionSlot()
    queueMcpWebFuzzerExecution({
      executionId: 'mcp-cancelled',
      pageId,
      expiresAt: Date.now() + 10_000,
    })

    expect(slot.tryStart(pageId, false)).toBe('mcp-cancelled')
    // 模拟 cancelCurrentHTTPFuzzer：释放槽位
    expect(slot.release()).toBe(true)
    expect(slot.isInFlight()).toBe(false)
    expect(slot.getFuzzerIndex()).toBeUndefined()

    // 手动发送走 getFuzzerRequestParams → FuzzerIndex 必须为空
    expect(slot.getFuzzerIndex()).toBeUndefined()
    // busy（loading）时不应从队列再起一条
    queueMcpWebFuzzerExecution({
      executionId: 'queued-while-manual',
      pageId,
      expiresAt: Date.now() + 10_000,
    })
    expect(slot.tryStart(pageId, true)).toBeUndefined()
    expect(consumeMcpWebFuzzerExecution(pageId)?.executionId).toBe('queued-while-manual')
  })

  it('does not start while busy (loading)', () => {
    const slot = createMcpWebFuzzerExecutionSlot()
    queueMcpWebFuzzerExecution({
      executionId: 'blocked-by-loading',
      pageId,
      expiresAt: Date.now() + 10_000,
    })
    expect(slot.tryStart(pageId, true)).toBeUndefined()
    expect(slot.isInFlight()).toBe(false)
    expect(consumeMcpWebFuzzerExecution(pageId)?.executionId).toBe('blocked-by-loading')
  })

  it('manual send must pass busy=true so duplex cannot interleave the same token', () => {
    // 对应页面：submitToHTTPFuzzer 同步写 loadingRef.current=true，再 setLoading(true)
    // 若只依赖 effect 同步 loadingRef，duplex 会在窗口内 tryStart(busy=false) 抢占同 token
    const slot = createMcpWebFuzzerExecutionSlot()
    const expiresAt = Date.now() + 10_000
    queueMcpWebFuzzerExecution({ executionId: 'race-mcp', pageId, expiresAt })

    let busy = false
    // 手动发送入口：先占 busy
    busy = true
    expect(slot.tryStart(pageId, busy)).toBeUndefined()
    expect(slot.isInFlight()).toBe(false)
    expect(consumeMcpWebFuzzerExecution(pageId)?.executionId).toBe('race-mcp')
  })
})

it('History 关闭后可在 Web Fuzzer 重新开启显示，文字不触发开关，折叠不写回共享设置', ({ onTestFinished }) => {
  const Options = () => {
    const showBinary = useBinaryDisplayEnabled()
    const { foldBinaryFuzztag, setFoldBinaryFuzztag } = useFuzzerBinaryFold()
    return (
      <FuzzerBinarySwitches
        showBinary={showBinary}
        foldBinaryFuzztag={foldBinaryFuzztag}
        setFoldBinaryFuzztag={setFoldBinaryFuzztag}
      />
    )
  }
  const original = binaryDisplayEnabledStore.getSnapshot()
  const save = vi.spyOn(kv, 'setRemoteValue').mockResolvedValue(undefined)
  onTestFinished(() => {
    binaryDisplayEnabledStore.setEnabled(original)
    save.mockRestore()
  })

  const show = 'HttpQueryAdvancedConfig.showFuzzTagComponent'
  const fold = 'YakitEditor.binaryFold'
  binaryDisplayEnabledStore.setEnabled(false)
  render(<Options />)
  const displaySwitch = screen.getByRole('switch', { name: show })
  expect(displaySwitch).not.toBeChecked()
  expect(screen.queryByRole('switch', { name: fold })).toBeNull()

  fireEvent.click(screen.getByText(show))
  expect(displaySwitch).not.toBeChecked()
  fireEvent.click(displaySwitch)
  expect(binaryDisplayEnabledStore.getSnapshot()).toBe(true)
  expect(save).toHaveBeenLastCalledWith(RemoteHistoryGV.BinaryDisplayEnabled, 'true')
  save.mockClear()

  const foldSwitch = screen.getByRole('switch', { name: fold })
  fireEvent.click(screen.getByText(fold))
  expect(foldSwitch).toBeChecked()
  fireEvent.click(foldSwitch)
  expect(foldSwitch).not.toBeChecked()
  expect(save).not.toHaveBeenCalled()

  act(() => binaryDisplayEnabledStore.setEnabled(false))
  expect(displaySwitch).not.toBeChecked()
  fireEvent.click(displaySwitch)
  expect(screen.getByRole('switch', { name: fold })).not.toBeChecked()
})

it('collapses request options below 400px and disables header hiding only while HEX is active', async () => {
  const Options = ({ width }: { width: number }) => {
    const [hex, setHex] = useState(false)
    const [privacy, setPrivacy] = useState(false)
    const [hidden, setHidden] = useState(false)
    return collapseFuzzerRequestOptions(width) ? (
      <FuzzerRequestMore
        hex={hex}
        privacy={privacy}
        requestHeadersHidden={hidden}
        setHex={setHex}
        setPrivacy={setPrivacy}
        setRequestHeadersHidden={setHidden}
      />
    ) : null
  }
  const view = render(<Options width={400} />)
  expect(screen.queryByRole('button', { name: 'YakitButton.more' })).toBeNull()
  view.rerender(<Options width={399} />)
  fireEvent.click(screen.getByRole('button', { name: 'YakitButton.more' }))
  const headers = await screen.findByRole('switch', { name: 'NewHTTPPacketEditor.hideRequestHeaders' })
  const privacy = screen.getByRole('switch', { name: 'YakitButton.privacy_mode' })
  const hex = screen.getByRole('switch', { name: 'HEX' })
  fireEvent.click(headers)
  fireEvent.click(privacy)
  fireEvent.click(hex)
  expect(headers).toBeDisabled()
  expect(headers).toBeChecked()
  expect(privacy).toBeChecked()
  fireEvent.click(hex)
  expect(headers).toBeEnabled()
  fireEvent.click(headers)
  expect(headers).not.toBeChecked()
})

it('wires the collapsed request menu into firstNodeExtra only below 400px', () => {
  const source = ts.createSourceFile(
    'HTTPFuzzerPage.tsx',
    readFileSync('app/renderer/src/main/src/pages/fuzzer/HTTPFuzzerPage.tsx', 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const collect = (root: ts.Node, predicate: (node: ts.Node) => boolean) => {
    const nodes: ts.Node[] = []
    const visit = (node: ts.Node) => {
      if (predicate(node)) nodes.push(node)
      ts.forEachChild(node, visit)
    }
    visit(root)
    return nodes
  }
  const findVariable = (name: string) => {
    const found = collect(
      source,
      (node) =>
        ts.isVariableStatement(node) &&
        node.declarationList.declarations.some((declaration) => declaration.name.getText(source) === name),
    )
    expect(found).toHaveLength(1)
    return found[0]
  }
  expect(findVariable('requestWidth').getText(source)).toContain('firstNodeSize?.width')
  expect(findVariable('collapseRequestOptions').getText(source)).toContain('collapseFuzzerRequestOptions(requestWidth)')
  const firstNodeExtra = findVariable('firstNodeExtra')
  const branches = (condition: string) =>
    collect(
      firstNodeExtra,
      (node) =>
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
        node.left.getText(source) === condition,
    )
  const collapsed = branches('collapseRequestOptions')
  expect(collapsed).toHaveLength(1)
  const collapsedText = collapsed[0].getText(source)
  expect(collapsedText).toContain('<FuzzerRequestMore')
  for (const attr of [
    'hex={hex}',
    'privacy={privacy}',
    'requestHeadersHidden={requestHeadersHidden}',
    'setHex={setHex}',
    'setPrivacy={setPrivacy}',
    'setRequestHeadersHidden={setRequestHeadersHidden}',
  ]) {
    expect(collapsedText).toContain(attr)
  }

  const inline = branches('!collapseRequestOptions')
  expect(inline).toHaveLength(2)
  const inlineText = inline.map((node) => node.getText(source)).join('\n')
  expect(inlineText).toContain('checked={hex}')
  expect(inlineText).toContain('checked={privacy}')
  expect(inlineText).toContain('headerVisibilityToggle')
})

describe('FuzzerRequestToolbar while loading history', () => {
  const renderToolbar = (props: Partial<React.ComponentProps<typeof FuzzerRequestToolbar>> = {}) =>
    render(
      <FuzzerRequestToolbar
        loading={false}
        loadingHistory={false}
        isPause
        cachedTotal={0}
        sendShortcut="Ctrl+Enter"
        onSend={() => {}}
        onResumeAndPause={() => {}}
        onCancel={() => {}}
        {...props}
      />,
    )

  it('disables send and hides pause/stop while history is loading', () => {
    const onSend = vi.fn()
    renderToolbar({ loading: true, loadingHistory: true, onSend })
    const send = screen.getByRole('button', { name: /YakitButton.sendRequest/ })
    expect(send).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'YakitButton.pause' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'YakitButton.stop' })).toBeNull()
    fireEvent.click(send)
    expect(onSend).not.toHaveBeenCalled()
  })

  it('allows cancelling history loading without enabling send or pause', () => {
    const onCancel = vi.fn()
    renderToolbar({ loading: true, loadingHistory: true, onCancel })
    fireEvent.click(screen.getByRole('button', { name: 'HTTPFuzzerPage.cancelLoading' }))
    expect(onCancel).toHaveBeenCalledOnce()
    expect(screen.getByRole('button', { name: /YakitButton.sendRequest/ })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'YakitButton.pause' })).toBeNull()
  })

  it('shows pause and stop while a request is in flight', () => {
    renderToolbar({ loading: true, loadingHistory: false, cachedTotal: 2 })
    expect(screen.getByRole('button', { name: 'YakitButton.pause' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'YakitButton.stop' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /YakitButton.sendRequest/ })).toBeNull()
  })

  it('shows continue instead of send when the task is paused', () => {
    renderToolbar({ loading: false, loadingHistory: false, isPause: false })
    expect(screen.getByRole('button', { name: 'YakitButton.continue' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'YakitButton.pause' })).toBeNull()
    expect(screen.queryByRole('button', { name: /YakitButton.sendRequest/ })).toBeNull()
  })

  it('blocks the send shortcut while history is loading and allows it when idle', () => {
    expect(canTriggerSendShortcut(true, true, true)).toBe(false)
    expect(canTriggerSendShortcut(true, true, false)).toBe(true)
    expect(canTriggerSendShortcut(false, true, false)).toBe(false)
    expect(canTriggerSendShortcut(true, false, false)).toBe(false)
  })
})

const singleResponse = {
  IsTooLargeResponse: false,
  ExtractedResults: [],
  Payloads: [],
} as unknown as FuzzerResponse

const searchPlaceholder = 'SecondNodeExtra.enterTargetResponse'

/**
 * 窄宽度把搜索收进 Popover。输入法组合会触发 onOpenChange(false)，
 * 组合期间必须忽略关闭，组合结束后下一次关闭才生效。
 */
describe('SecondNodeExtra search popover', () => {
  const buildSecondNodeExtra = (width: number) => (
    <SecondNodeExtra
      rsp={singleResponse}
      onlyOneResponse
      cachedTotal={1}
      failedCount={0}
      secondNodeSize={{ width, height: 200 }}
      setQuery={() => {}}
      sendPayloadsType="config"
      setShowExtra={() => {}}
      showResponseInfoSecondEditor={false}
      setShowResponseInfoSecondEditor={() => {}}
    />
  )
  const renderSecondNodeExtra = (width: number) => render(buildSecondNodeExtra(width))

  it('keeps the search popover open while composing and closes after composition ends', () => {
    renderSecondNodeExtra(400)
    expect(screen.queryByPlaceholderText(searchPlaceholder)).toBeNull()

    fireEvent.click(screen.getByTestId('search-popover-request-open'))
    const input = screen.getByPlaceholderText(searchPlaceholder)
    expect(screen.queryByTestId('search-popover-panel')).not.toBeNull()

    fireEvent.compositionStart(input)
    fireEvent.click(screen.getByTestId('search-popover-request-close'))
    expect(screen.queryByPlaceholderText(searchPlaceholder)).not.toBeNull()
    expect(screen.queryByTestId('search-popover-panel')).not.toBeNull()

    fireEvent.compositionEnd(input)
    expect(screen.queryByPlaceholderText(searchPlaceholder)).not.toBeNull()

    fireEvent.click(screen.getByTestId('search-popover-request-close'))
    expect(screen.queryByPlaceholderText(searchPlaceholder)).toBeNull()
    expect(screen.queryByTestId('search-popover-panel')).toBeNull()
  })

  /**
   * 页面级快捷键（Alt+Enter 发包、Ctrl/Cmd+Shift+S 保存历史）监听在 document 上，
   * 搜索框不得拦截 keydown 冒泡。回归：曾用 onKeyDown stopPropagation 修输入法误关闭，连带挡掉快捷键。
   */
  const expectShortcutsBubbleToDocument = (input: HTMLElement) => {
    const onDocKeyDown = vi.fn()
    document.addEventListener('keydown', onDocKeyDown)
    fireEvent.keyDown(input, { key: 'Enter', altKey: true })
    fireEvent.keyDown(input, { key: 's', ctrlKey: true, shiftKey: true })
    document.removeEventListener('keydown', onDocKeyDown)

    expect(onDocKeyDown).toHaveBeenCalledTimes(2)
    expect(onDocKeyDown).toHaveBeenNthCalledWith(1, expect.objectContaining({ key: 'Enter', altKey: true }))
    expect(onDocKeyDown).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ key: 's', ctrlKey: true, shiftKey: true }),
    )
  }

  it('lets page shortcuts bubble to document from the wide-layout search input', () => {
    renderSecondNodeExtra(800)
    expectShortcutsBubbleToDocument(screen.getByPlaceholderText(searchPlaceholder))
  })

  it('lets page shortcuts bubble to document from the narrow-popover search input', () => {
    renderSecondNodeExtra(400)
    fireEvent.click(screen.getByTestId('search-popover-request-open'))
    expectShortcutsBubbleToDocument(screen.getByPlaceholderText(searchPlaceholder))
  })

  /**
   * 窄布局打开弹窗后拉宽：Popover 卸载但组件还在，open 不得残留 true，
   * 否则缩窄重新挂载时弹窗自动重现。
   */
  it('keeps the popover closed after widening and re-narrowing', () => {
    const { rerender } = renderSecondNodeExtra(400)
    fireEvent.click(screen.getByTestId('search-popover-request-open'))
    expect(screen.queryByTestId('search-popover-panel')).not.toBeNull()

    // 宽布局直出输入框，Popover 分支卸载
    rerender(buildSecondNodeExtra(800))
    expect(screen.getByPlaceholderText(searchPlaceholder)).not.toBeNull()

    // 缩窄后重新挂载，不得沿用残留的 open=true
    rerender(buildSecondNodeExtra(400))
    expect(screen.queryByTestId('search-popover-panel')).toBeNull()
    expect(screen.queryByPlaceholderText(searchPlaceholder)).toBeNull()
  })

  /** 组合中途拉宽时输入框卸载、不会触发 compositionEnd，组合态必须随布局切换重置，否则之后弹窗关不掉 */
  it('clears stale composition state after widening so the popover can close again', () => {
    const { rerender } = renderSecondNodeExtra(400)
    fireEvent.click(screen.getByTestId('search-popover-request-open'))
    fireEvent.compositionStart(screen.getByPlaceholderText(searchPlaceholder))

    rerender(buildSecondNodeExtra(800))
    rerender(buildSecondNodeExtra(400))

    fireEvent.click(screen.getByTestId('search-popover-request-open'))
    expect(screen.queryByTestId('search-popover-panel')).not.toBeNull()

    // 组合态已重置，关闭请求不再被守卫吞掉
    fireEvent.click(screen.getByTestId('search-popover-request-close'))
    expect(screen.queryByTestId('search-popover-panel')).toBeNull()
  })
})
