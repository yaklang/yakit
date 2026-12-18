import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { monaco } from 'react-monaco-editor'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n/i18n'
import { failed } from '@/utils/notification'
import { setClipboardText } from '@/utils/clipboard'
import { showByRightContext } from '../../YakitMenu/showByRightContext'
import { showYakitModal } from '../../YakitModal/YakitModalConfirm'
import type { BinaryFuzztagWorkspace as BinaryFuzztagWorkspaceComponent } from '../BinaryFuzztagWorkspace'

vi.mock('lottie-web', () => ({ default: { loadAnimation: vi.fn(() => ({ destroy: vi.fn() })) } }))
vi.mock('@xterm/xterm', () => ({ Terminal: class Terminal {} }))
vi.mock('react-resize-detector', () => ({
  default: () => null,
}))
vi.mock('ahooks', async (importOriginal) => ({
  // vi.mock 工厂提权，模块类型无法用 import type 描述，显式豁免。
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  ...(await importOriginal<typeof import('ahooks')>()),
  useInViewport: () => [true],
}))
vi.mock('../../YakitMenu/showByRightContext', () => ({ showByRightContext: vi.fn() }))
vi.mock('../../YakitModal/YakitModalConfirm', async (importOriginal) => ({
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  ...(await importOriginal<typeof import('../../YakitModal/YakitModalConfirm')>()),
  showYakitModal: vi.fn(() => ({ destroy: vi.fn() })),
}))
type BinaryFuzztagWorkspaceProps = React.ComponentProps<typeof BinaryFuzztagWorkspaceComponent>
vi.mock('../BinaryFuzztagWorkspace', () => ({
  BinaryFuzztagWorkspace: ({ initialData, onSubmit }: BinaryFuzztagWorkspaceProps) => (
    <button onClick={() => onSubmit(initialData, 'hex')}>保存草稿 {initialData[0]}</button>
  ),
}))
vi.mock('@/utils/clipboard', async (importOriginal) => ({
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  ...(await importOriginal<typeof import('@/utils/clipboard')>()),
  setClipboardText: vi.fn(),
}))
vi.mock('@/utils/notification', async (importOriginal) => ({
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  ...(await importOriginal<typeof import('@/utils/notification')>()),
  failed: vi.fn(),
}))
vi.mock('../../YakitPopover/YakitPopover', () => ({
  YakitPopover: ({ content }: { content: React.ReactNode }) => content,
}))
vi.mock('@/utils/globalShortcutKey/shortcutKeyFocusHook/ShortcutKeyFocusHook', () => {
  const React = require('react')
  return {
    default: ({ children }: { children?: unknown }) => React.createElement('div', null, children),
  }
})

const { deltaDecorations, model, editor, collection, onChangeRef } = vi.hoisted(() => {
  const deltaDecorations = vi.fn((_: string[], next: (monaco.editor.IModelDeltaDecoration & { id?: string })[]) =>
    next.map((item, index) => item.id || `decoration-${index}`),
  )
  const disposable = { dispose: vi.fn() }
  const onChangeRef: { current: ((value: string) => void) | undefined } = { current: undefined }
  const collection = { getRange: vi.fn(), clear: vi.fn() }
  const model = {
    deltaDecorations,
    isDisposed: () => false,
    getVersionId: vi.fn(() => 1),
    getPositionAt: (offset: number): monaco.IPosition => {
      const prefix = model.getValue().slice(0, offset)
      return { lineNumber: prefix.split('\n').length, column: offset - prefix.lastIndexOf('\n') }
    },
    getOffsetAt: ({ lineNumber, column }: monaco.IPosition): number => {
      const lines = model.getValue().split('\n')
      return lines.slice(0, lineNumber - 1).reduce((offset, line) => offset + line.length + 1, column - 1)
    },
    getDecorationRange: () => null,
    getValueInRange: () => '',
    getValue: vi.fn(() => 'NEEDLE'),
    getLineContent: () => 'NEEDLE',
    dispose: vi.fn(),
    onDidChangeContent: () => disposable,
  }
  const editor = {
    getModel: vi.fn(() => model),
    createContextKey: () => ({ set: vi.fn() }),
    addCommand: vi.fn(),
    addAction: vi.fn(),
    getAction: vi.fn(() => ({ run: vi.fn() })),
    onDidChangeModelContent: () => disposable,
    onDidChangeCursorPosition: () => disposable,
    onDidChangeCursorSelection: () => disposable,
    getContribution: () => undefined,
    onMouseDown: vi.fn((_handler: (event: monaco.editor.IEditorMouseEvent) => void) => disposable),
    onKeyDown: () => disposable,
    onDidScrollChange: () => disposable,
    onDidLayoutChange: () => disposable,
    getScrolledVisiblePosition: () => ({ left: 0, top: 0, height: 19 }),
    getTargetAtClientPoint: vi.fn(),
    getOption: vi.fn(),
    executeEdits: vi.fn((_source: string, _edits: { range: monaco.Range; text: string }[]) => true),
    pushUndoStop: vi.fn(),
    createDecorationsCollection: vi.fn((decorations: monaco.editor.IModelDeltaDecoration[]) => {
      collection.getRange.mockReturnValue(decorations[0]?.range)
      return collection
    }),
    getDomNode: () => document.createElement('div'),
    dispose: vi.fn(),
    setSelection: vi.fn(),
    layout: vi.fn(),
    focus: vi.fn(),
    getPosition: () => null,
    getSelection: () => null,
    trigger: vi.fn(),
  }
  return { deltaDecorations, model, editor, collection, onChangeRef }
})

vi.mock('react-monaco-editor', () => {
  const React = require('react')
  const MonacoEditorStub = (props: {
    value?: string
    editorDidMount?: (editor: unknown, monaco: unknown) => void
    onChange?: (value: string) => void
    options?: { wordWrap?: string; stopRenderingLineAfter?: number }
  }) => {
    React.useEffect(() => {
      props.editorDidMount?.(editor, {})
    }, [])
    onChangeRef.current = props.onChange
    return React.createElement('div', {
      'data-testid': 'monaco-editor',
      'data-value': props.value,
      'data-word-wrap': props.options?.wordWrap,
      'data-line-limit': props.options?.stopRenderingLineAfter,
    })
  }
  return {
    default: MonacoEditorStub,
    monaco: {
      KeyMod: { CtrlCmd: 2048 },
      KeyCode: { KeyV: 52, KeyF: 36 },
      Range: class Range {
        constructor(
          public startLineNumber: number,
          public startColumn: number,
          public endLineNumber: number,
          public endColumn: number,
        ) {}
        static fromPositions(start: monaco.IPosition, end: monaco.IPosition) {
          return new this(start.lineNumber, start.column, end.lineNumber, end.column)
        }
        static areIntersecting(a: monaco.IRange, b: monaco.IRange) {
          const startsBeforeEnd = (left: monaco.IRange, right: monaco.IRange) =>
            left.startLineNumber < right.endLineNumber ||
            (left.startLineNumber === right.endLineNumber && left.startColumn < right.endColumn)
          return startsBeforeEnd(a, b) && startsBeforeEnd(b, a)
        }
        getStartPosition() {
          return { lineNumber: this.startLineNumber, column: this.startColumn }
        }
        equalsRange(other?: monaco.IRange) {
          return (
            this.startLineNumber === other?.startLineNumber &&
            this.startColumn === other.startColumn &&
            this.endLineNumber === other.endLineNumber &&
            this.endColumn === other.endColumn
          )
        }
      },
      editor: {
        registerLinkOpener: vi.fn(),
        setModelMarkers: vi.fn(),
        EditorOption: { lineHeight: 19, readOnly: 91 },
        MouseTargetType: { CONTENT_TEXT: 6 },
        InjectedTextCursorStops: { None: 3 },
        TrackedRangeStickiness: { NeverGrowsWhenTypingAtEdges: 1 },
      },
    },
  }
})

vi.mock('@/utils/monacoSpec/theme', () => ({ applyYakitMonacoTheme: vi.fn() }))
vi.mock('@/utils/monacoSpec/fuzzHTTPMonacoSpec', () => ({}))
vi.mock('@/utils/monacoSpec/yakEditor', () => ({ setEditorContext: vi.fn(), YaklangMonacoSpec: 'yak' }))
vi.mock('@/utils/monacoSpec/html', () => ({}))
vi.mock('@/utils/monacoSpec/syntaxflowEditor', () => ({ SyntaxFlowMonacoSpec: 'syntaxflow' }))

import { YakitEditor } from '../YakitEditor'

const hit = { startLineNumber: 2, startColumn: 1, endLineNumber: 2, endColumn: 7 }

const flushDecorations = async () => {
  await act(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve())
    })
  })
}

const classNameOf = (prefix: string) => {
  const last = deltaDecorations.mock.calls.at(-1)?.[1] as
    | { id?: string; options?: { className?: string } }[]
    | undefined
  return last?.find((item) => String(item.id).startsWith(prefix))?.options?.className
}

beforeEach(() => {
  vi.clearAllMocks()
  onChangeRef.current = undefined
  model.getValue.mockReturnValue('NEEDLE')
  model.getVersionId.mockReturnValue(1)
  editor.getModel.mockReturnValue(model)
  editor.executeEdits.mockImplementation(() => true)
  window.require = (() => ({ ipcRenderer: { invoke: vi.fn(), on: vi.fn(), removeListener: vi.fn() } })) as never
})

const binaryTag = '{{hexd(41)}}'
const binaryProps = { value: binaryTag, type: 'http' as const, binaryFoldThreshold: 32, foldBinaryFuzztag: true }
const sourceDecorations = () =>
  deltaDecorations.mock.calls
    .at(-1)?.[1]
    .filter(({ options }) => (options.before ?? options.after)?.inlineClassName?.includes('binary-fuzz-chip-source')) ??
  []

const mountBinaryEditor = async (threshold = 32) => {
  model.getValue.mockReturnValue(binaryTag)
  const view = render(<YakitEditor {...binaryProps} binaryFoldThreshold={threshold} />)
  await flushDecorations()
  return view
}

const binaryMouseTarget = (index = 0) => {
  const { range, options } = sourceDecorations()[index]
  const injectedText = options.before ?? options.after
  const element = document.createElement('span')
  element.className = injectedText?.inlineClassName ?? ''
  screen.getByTestId('monaco-editor').append(element)
  return { range, element, type: 6, detail: { injectedText: { options: injectedText } } }
}

const clickTag = async (target: ReturnType<typeof binaryMouseTarget>, position?: monaco.IPosition) => {
  await act(async () => {
    for (const [handler] of editor.onMouseDown.mock.calls) {
      handler({
        target: { ...target, position },
        event: { target: target.element, browserEvent: { target: target.element }, leftButton: true },
      } as unknown as monaco.editor.IEditorMouseEvent)
    }
  })
}

const openQuickEdit = async () => {
  const target = binaryMouseTarget()
  await clickTag(target)
  const field = await screen.findByRole('textbox', { name: 'HEX' })
  expect(field).toHaveValue('41')
  return { field, range: target.range }
}

const openBinaryContextMenu = (target = binaryMouseTarget(), position?: monaco.IPosition) => {
  editor.getTargetAtClientPoint.mockReturnValue({ ...target, position })
  fireEvent.contextMenu(target.element)
  const [menu] = vi.mocked(showByRightContext).mock.lastCall ?? []
  if (!menu || typeof menu !== 'object' || !('onClick' in menu) || !menu.onClick) {
    throw new Error('Expected a binary tag context menu')
  }
  const onClick = menu.onClick
  return {
    data: menu.data,
    click: (key: string) => onClick({ key, keyPath: [key] } as Parameters<typeof onClick>[0]),
    range: target.range,
  }
}

describe('YakitEditor 二进制标签与编辑器接线', () => {
  it('阈值模式保持原始标签，不写入折叠占位', async () => {
    model.getValue.mockReturnValue(binaryTag)
    render(<YakitEditor {...binaryProps} />)
    await flushDecorations()
    const node = screen.getByTestId('monaco-editor')
    expect(node).toHaveAttribute('data-value', binaryTag)
    expect(node.getAttribute('data-value')).not.toContain('#YBIN_')
  })

  it('悬停折叠标签时展示原文和摘要，移出时关闭', async () => {
    await mountBinaryEditor(0)
    const target = binaryMouseTarget()
    editor.getTargetAtClientPoint.mockReturnValue(target)
    fireEvent.mouseOver(target.element)
    const tooltip = await screen.findByRole('tooltip')
    expect(tooltip).toHaveTextContent(binaryTag)
    expect(tooltip).toHaveTextContent('HEX·A·1B')
    fireEvent.mouseOut(target.element)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('切换隐私模式只遮挡 Host，保留二进制预览、折叠和编辑', async () => {
    const packet = `POST /?q=${binaryTag} HTTP/1.1\r\nHost: example.invalid\r\n\r\n{{hexd(${'41'.repeat(48)})}}`
    const props = { ...binaryProps, value: packet, showHostHint: true }
    model.getValue.mockReturnValue(packet)
    const view = render(<YakitEditor {...props} />)
    await flushDecorations()
    const hasMask = () => deltaDecorations.mock.calls.at(-1)?.[1].some((d) => d.id?.startsWith('host-privacy-'))
    expect(hasMask()).toBe(false)
    view.rerender(<YakitEditor {...props} privacy />)
    await flushDecorations()
    expect(hasMask()).toBe(true)
    expect(sourceDecorations()[0]?.options.after?.inlineClassName).toContain('binary-fuzz-inline-hint')
    expect(sourceDecorations()[1]?.options.before?.inlineClassName).toContain('binary-fuzz-pill')
    await openQuickEdit()
    view.rerender(<YakitEditor {...props} />)
    await flushDecorations()
    expect(hasMask()).toBe(false)
    expect(sourceDecorations()).toHaveLength(2)
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-value', packet)
  })

  it('隐私模式下不通过二进制预览重新显示被遮挡的 Host', async () => {
    const packet = `GET / HTTP/1.1\r\nHost: test.local\r\n\r\n{{unquote("test.local")}}{{base64d(dGVzdC5sb2NhbA==)}}${binaryTag}`
    model.getValue.mockReturnValue(packet)
    render(<YakitEditor type="http" value={packet} showHostHint privacy foldBinaryFuzztag />)
    await flushDecorations()
    expect(sourceDecorations()).toHaveLength(1)
    expect(sourceDecorations()[0].options.after?.content).toContain('"A"')
  })

  it('关闭二进制展示（foldBinaryFuzztag 为 undefined）时不生成装饰，直接展示原文', async () => {
    const longTag = `{{hexd(${'41'.repeat(48)})}}`
    model.getValue.mockReturnValue(longTag)
    const setValue = vi.fn()
    const props = { ...binaryProps, value: longTag, setValue, binarySettings: <button>FuzzTag</button> }
    const view = render(<YakitEditor {...props} />)
    await flushDecorations()
    expect(sourceDecorations()).toHaveLength(1)
    fireEvent.contextMenu(screen.getByTestId('monaco-editor'))
    expect(JSON.stringify(vi.mocked(showByRightContext).mock.lastCall)).not.toContain('toggle-fold-binary')

    view.rerender(<YakitEditor {...props} foldBinaryFuzztag={undefined} />)
    await flushDecorations()

    // 没有折叠 pill / 内联芯片，Monaco 里就是原始标签文本
    expect(sourceDecorations()).toHaveLength(0)
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-value', longTag)

    // 右键不再出现二进制组件菜单
    fireEvent.contextMenu(screen.getByTestId('monaco-editor'))
    const [menu] = vi.mocked(showByRightContext).mock.lastCall ?? []
    expect(JSON.stringify(menu)).not.toContain('toggle-fold-binary')

    // 向上回写/发送的仍是原文
    act(() => onChangeRef.current?.(longTag))
    expect(setValue).toHaveBeenLastCalledWith(longTag)
  })

  it('折叠只影响显示，写回与发送的仍是完整标签源码', async () => {
    const longTag = `{{hexd(${'41'.repeat(6000)})}}`
    const packet = `POST / HTTP/1.1\r\nHost: a\r\n\r\n${longTag}&tail=OK`
    const setValue = vi.fn()
    model.getValue.mockReturnValue(packet)
    render(<YakitEditor {...binaryProps} value={packet} setValue={setValue} />)
    await flushDecorations()

    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-line-limit', '-1')
    // 显示层：长标签折叠成 pill；发送层：Monaco 的 value 就是完整源码
    expect(sourceDecorations()[0].options.before?.inlineClassName).toContain('binary-fuzz-pill')
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-value', packet)

    // 内容变化后向上回写的文本仍是完整标签，不含折叠文案或内部占位
    const edited = `${packet}\r\nX-Test: 1`
    act(() => onChangeRef.current?.(edited))
    expect(setValue).toHaveBeenLastCalledWith(edited)
    expect(setValue.mock.lastCall?.[0]).toContain(longTag)
    expect(setValue.mock.lastCall?.[0]).not.toContain('#YBIN_')
  })

  it('撤销后按当前文件路径显示替换名，不沿用上一次替换的文件名', async () => {
    const value = '{{file(/tmp/fuzztag-upload-A)}}'
    model.getValue.mockReturnValue(value)
    const hints = { '/tmp/fuzztag-upload-A': { Filename: 'A.bin' }, '/tmp/fuzztag-upload-B': { Filename: 'B.bin' } }
    render(<YakitEditor {...binaryProps} value={value} largeBinaryFileHints={hints} />)
    await flushDecorations()
    expect(
      deltaDecorations.mock.calls.at(-1)?.[1].some(({ options }) => options.after?.content.includes('A.bin')),
    ).toBe(true)
  })

  it('超大文件胶囊带上 marker，可编辑时点击回调，只读时只展示不提示', async () => {
    const markerLine = '[[request too large(1.2MB), truncated]]'
    model.getValue.mockReturnValue(markerLine)
    const onReplace = vi.fn()
    const view = render(
      <YakitEditor
        value={markerLine}
        type="http"
        foldBinaryFuzztag
        binaryFoldThreshold={32}
        onReplaceLargeBinaryFile={onReplace}
        largeBinaryFileHints={{ body: { Filename: 'temp.bin', DisplayName: 'dump.bin' } }}
      />,
    )
    await flushDecorations()
    const pill = deltaDecorations.mock.calls
      .at(-1)?.[1]
      .find(({ options }) => options.after?.inlineClassName?.includes('binary-fuzz-large-file'))
    expect(pill?.options.after?.attachedData).toMatchObject({ kind: 'body', sizeVerbose: '1.2MB' })
    expect(pill?.options.after?.content).toContain('dump.bin')
    expect(pill?.options.after?.content).toContain(i18n.t('YakitEditor.binaryLargeFileReplace', { ns: 'yakitUi' }))

    const element = document.createElement('span')
    element.className = 'binary-fuzz-large-file'
    const target = {
      type: 6,
      element,
      range: pill?.range,
      detail: { injectedText: { options: pill?.options.after } },
    }
    await clickTag(target as ReturnType<typeof binaryMouseTarget>)
    expect(onReplace).toHaveBeenCalledWith(expect.objectContaining({ kind: 'body', sizeVerbose: '1.2MB' }))

    const nextReplace = vi.fn()
    view.rerender(<YakitEditor {...binaryProps} value={markerLine} onReplaceLargeBinaryFile={nextReplace} />)
    await clickTag(target as ReturnType<typeof binaryMouseTarget>)
    expect(nextReplace).toHaveBeenCalledOnce()

    view.rerender(<YakitEditor {...binaryProps} value={markerLine} readOnly onReplaceLargeBinaryFile={nextReplace} />)
    await flushDecorations()
    const readonlyPill = deltaDecorations.mock.calls
      .at(-1)?.[1]
      .find(({ options }) => options.after?.inlineClassName?.includes('binary-fuzz-large-file'))
    expect(readonlyPill?.options.after?.content).toBe('BODY\u00a0·\u00a01.2MB')
    expect(readonlyPill?.options.after?.inlineClassName).toContain('binary-fuzz-large-file-static')
    await clickTag({
      ...(target as ReturnType<typeof binaryMouseTarget>),
      detail: { injectedText: { options: readonlyPill?.options.after } },
    })
    expect(onReplace).toHaveBeenCalledOnce()
    expect(nextReplace).toHaveBeenCalledOnce()
    expect(failed).not.toHaveBeenCalled()
  })

  it('长二进制标签在编辑器宽度不足时仍允许自动折行', async () => {
    const longTag = `{{hexd(${'41'.repeat(48)})}}`
    model.getValue.mockReturnValue(longTag)
    const view = render(<YakitEditor {...binaryProps} value={longTag} />)

    await waitFor(() => expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-word-wrap', 'on'))

    view.rerender(<YakitEditor {...binaryProps} value={longTag} noWordWrap />)
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-word-wrap', 'off')
  })

  it('超长模板行保留渲染保护，只有二进制标签才解除限制', () => {
    const text = 'x'.repeat(12000)
    const view = render(<YakitEditor {...binaryProps} value={text + '{{foo}}'} />)
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-line-limit', '10000')
    view.rerender(<YakitEditor {...binaryProps} value={text + '{{hexd(00)}}'} />)
    expect(screen.getByTestId('monaco-editor')).toHaveAttribute('data-line-limit', '-1')
  })

  it('同一批更新关闭再打开另一个标签时不复用快编草稿', async () => {
    const value = '{{hexd(41)}} {{hexd(42)}}'
    model.getValue.mockReturnValue(value)
    render(<YakitEditor {...binaryProps} value={value} />)
    await flushDecorations()
    const { field } = await openQuickEdit()
    fireEvent.change(field, { target: { value: 'ff' } })
    const target = binaryMouseTarget(1)
    await act(async () => {
      screen.getByRole('button', { name: /关闭|Close/ }).click()
      await clickTag(target)
    })
    expect(screen.getByRole('textbox', { name: 'HEX' })).toHaveValue('42')
  })

  it('点击短标签打开快编，确认后只替换命中范围', async () => {
    await mountBinaryEditor()
    const { field, range } = await openQuickEdit()
    fireEvent.change(field, { target: { value: '42' } })
    fireEvent.submit(field.closest('form')!)
    await waitFor(() =>
      expect(editor.executeEdits).toHaveBeenCalledExactlyOnceWith('binary-fuzz-fold', [
        { range, text: '{{hexd(42)}}', forceMoveMarkers: false },
      ]),
    )
  })

  it('隐藏二进制组件时关闭快编，恢复显示后可再次打开', async () => {
    const view = await mountBinaryEditor()
    const { field } = await openQuickEdit()
    view.rerender(<YakitEditor {...binaryProps} foldBinaryFuzztag={undefined} />)
    expect(field).not.toBeInTheDocument()
    expect(editor.executeEdits).not.toHaveBeenCalled()
    view.rerender(<YakitEditor {...binaryProps} />)
    await flushDecorations()
    await openQuickEdit()
  })

  it('快编开启后请求版本变化，拒绝写回并保留草稿', async () => {
    await mountBinaryEditor()
    const { field } = await openQuickEdit()
    fireEvent.change(field, { target: { value: '42' } })
    model.getVersionId.mockReturnValue(2)
    fireEvent.submit(field.closest('form')!)
    await waitFor(() => expect(failed).toHaveBeenCalledOnce())
    expect(editor.executeEdits).not.toHaveBeenCalled()
    expect(field).toHaveValue('42')
  })

  it('转入完整编辑器保留未提交草稿，确认后才写回', async () => {
    await mountBinaryEditor()
    const { field, range } = await openQuickEdit()
    fireEvent.change(field, { target: { value: '42' } })
    fireEvent.click(screen.getByRole('button', { name: /打开 HEX 编辑器|Open HEX editor|binaryQuickAdvanced/ }))
    expect(editor.executeEdits).not.toHaveBeenCalled()
    const modal = vi.mocked(showYakitModal).mock.lastCall![0]
    render(<>{modal.content}</>)
    fireEvent.click(await screen.findByRole('button', { name: '保存草稿 66' }))
    await waitFor(() =>
      expect(editor.executeEdits).toHaveBeenCalledExactlyOnceWith('binary-fuzz-fold', [
        { range, text: '{{hexd(42)}}', forceMoveMarkers: false },
      ]),
    )
  })

  it('只读编辑器使用新版查看器且不能修改', async () => {
    model.getValue.mockReturnValue(binaryTag)
    render(<YakitEditor value={binaryTag} type="http" foldBinaryFuzztag readOnly />)
    await flushDecorations()
    await clickTag(binaryMouseTarget())
    const content = vi.mocked(showYakitModal).mock.lastCall![0].content as {
      props?: { children?: { props?: { readOnly?: boolean } } }
    }
    expect(content.props?.children?.props?.readOnly).toBe(true)
  })

  it('阈值变化会重绘，右键可以展开、重新折叠、复制和删除当前标签', async () => {
    const view = await mountBinaryEditor()
    expect(sourceDecorations()[0].options.after).toBeDefined()
    view.rerender(<YakitEditor {...binaryProps} binaryFoldThreshold={0} />)
    await flushDecorations()
    expect(sourceDecorations()[0].options.before).toBeDefined()

    const { click, range } = openBinaryContextMenu()
    act(() => click('binary-toggle-source'))
    await flushDecorations()
    expect(sourceDecorations()[0].options.after).toBeDefined()
    const expanded = openBinaryContextMenu()
    act(() => expanded.click('binary-toggle-source'))
    await flushDecorations()
    expect(collection.clear).toHaveBeenCalled()
    expect(sourceDecorations()[0].options.before).toBeDefined()

    const folded = openBinaryContextMenu()
    folded.click('binary-copy-source')
    expect(setClipboardText).toHaveBeenCalledExactlyOnceWith(binaryTag)
    model.getVersionId.mockReturnValue(2)
    folded.click('binary-delete')
    model.getVersionId.mockReturnValue(1)
    editor.getModel.mockReturnValue({ ...model })
    folded.click('binary-delete')
    expect(editor.executeEdits).not.toHaveBeenCalled()
    editor.getModel.mockReturnValue(model)
    folded.click('binary-delete')
    expect(editor.executeEdits).toHaveBeenCalledExactlyOnceWith('binary-fuzz-delete', [{ range, text: '' }])
  })

  it('关闭折叠只将长标签换成省略预览，仍可快编并复制完整源码', async () => {
    const longTag = `{{hexd(${'41'.repeat(48)})}}`
    model.getValue.mockReturnValue(longTag)
    const view = render(<YakitEditor {...binaryProps} value={longTag} />)
    await flushDecorations()
    expect(sourceDecorations()[0].options.before?.inlineClassName).toContain('binary-fuzz-pill')

    view.rerender(<YakitEditor {...binaryProps} value={longTag} foldBinaryFuzztag={false} />)
    await flushDecorations()
    const { before, after } = sourceDecorations()[0].options
    expect(before).toBeUndefined()
    expect(after?.attachedData).toMatchObject({ sourceLabel: `${longTag.slice(0, 70)}…)}}` })
    expect(after?.inlineClassName).toContain('binary-fuzz-inline-hint')
    openBinaryContextMenu().click('binary-copy-source')
    expect(setClipboardText).toHaveBeenCalledExactlyOnceWith(longTag)

    await clickTag(binaryMouseTarget())
    expect(await screen.findByRole('textbox', { name: 'HEX' })).toBeVisible()
    expect(editor.executeEdits).not.toHaveBeenCalled()
  })

  it('快编「打开 HEX 编辑器」双击或在关闭后重入不会叠开多个弹窗', async () => {
    await mountBinaryEditor()
    await openQuickEdit()
    const advancedBtn = screen.getByRole('button', { name: /打开 HEX 编辑器|Open HEX editor|binaryQuickAdvanced/ })
    act(() => {
      advancedBtn.click()
      advancedBtn.click()
    })
    expect(showYakitModal).toHaveBeenCalledTimes(1)

    // 关闭弹窗释放锁后，重新打开快编；若先点关闭再在同一批点击 onAdvanced，不会误开弹窗
    const modal = vi.mocked(showYakitModal).mock.lastCall![0] as { modalAfterClose?: () => void }
    act(() => modal.modalAfterClose?.())
    await openQuickEdit()
    const closeBtn = screen.getByRole('button', { name: /关闭|Close/ })
    const advancedBtn2 = screen.getByRole('button', { name: /打开 HEX 编辑器|Open HEX editor|binaryQuickAdvanced/ })
    act(() => {
      closeBtn.click()
      advancedBtn2.click()
    })
    expect(showYakitModal).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['跨行', '\n'],
    ['同行', ' '],
    ['紧邻', ''],
  ])('删除首个重复标签后，旧浮层的左键和右键都不能命中%s的另一个标签', async (_, separator) => {
    const value = binaryTag + separator + binaryTag
    model.getValue.mockReturnValue(value)
    render(<YakitEditor {...binaryProps} value={value} />)
    await flushDecorations()
    const stale = binaryMouseTarget()
    const position = { lineNumber: 1, column: 2 }
    editor.executeEdits.mockImplementationOnce(() => {
      model.getValue.mockReturnValue(separator + binaryTag)
      model.getVersionId.mockReturnValue(2)
      return true
    })
    act(() => openBinaryContextMenu(stale, position).click('binary-delete'))
    expect(editor.executeEdits).toHaveBeenCalledOnce()
    expect(sourceDecorations()).toHaveLength(1)

    for (const pos of [position, undefined]) {
      const { data } = openBinaryContextMenu(stale, pos)
      expect(data).not.toContainEqual(expect.objectContaining({ key: 'binary-delete' }))
      expect(data).not.toContainEqual(expect.objectContaining({ key: 'binary-copy-source' }))
      await clickTag(stale, pos)
      expect(screen.queryByRole('textbox', { name: 'HEX' })).toBeNull()
      expect(showYakitModal).not.toHaveBeenCalled()
    }
    expect(model.getValue()).toBe(separator + binaryTag)
    expect(editor.executeEdits).toHaveBeenCalledOnce()
  })

  it('连同换行符删除首行时，旧浮层不能操作顶到原位置的重复标签', async () => {
    const value = binaryTag + '\n' + binaryTag
    model.getValue.mockReturnValue(value)
    render(<YakitEditor {...binaryProps} value={value} />)
    await flushDecorations()
    const stale = binaryMouseTarget()
    model.getValue.mockReturnValue(binaryTag)
    model.getVersionId.mockReturnValue(2)
    const position = { lineNumber: 1, column: 2 }
    await clickTag(stale, position)
    expect(screen.queryByRole('textbox', { name: 'HEX' })).toBeNull()
    expect(openBinaryContextMenu(stale, position).data).not.toContainEqual(
      expect.objectContaining({ key: 'binary-delete' }),
    )
  })

  it('旧位置已空时不跳到同行远处的同名标签', async () => {
    await mountBinaryEditor()
    const stale = binaryMouseTarget()
    model.getValue.mockReturnValue(' '.repeat(50) + binaryTag)
    model.getVersionId.mockReturnValue(2)
    await clickTag(stale, { lineNumber: 1, column: 2 })
    expect(screen.queryByRole('textbox', { name: 'HEX' })).toBeNull()
    expect(openBinaryContextMenu(stale).data).not.toContainEqual(expect.objectContaining({ key: 'binary-delete' }))
  })

  it.each(['', '\n' + binaryTag])('标签改值后在原位置点击和右键均命中新内容，后缀 %j', async (suffix) => {
    const value = binaryTag + suffix
    model.getValue.mockReturnValue(value)
    render(<YakitEditor {...binaryProps} value={value} />)
    await flushDecorations()
    const stale = binaryMouseTarget()
    const position = { lineNumber: 1, column: 2 }
    model.getValue.mockReturnValue('{{hexd(42)}}' + suffix)
    model.getVersionId.mockReturnValue(2)
    openBinaryContextMenu(stale, position).click('binary-copy-source')
    expect(setClipboardText).toHaveBeenCalledWith('{{hexd(42)}}')
    await clickTag(stale, position)
    expect(screen.getByRole('textbox', { name: 'HEX' })).toHaveValue('42')
  })

  it('编辑标签 1 后在下一动画帧前立刻左键或右键操作标签 2，自动重解析最新位置并执行', async () => {
    const tag1 = '{{hexd(41)}}'
    const tag2 = '{{hexd(42)}}'
    let doc = `${tag1} ${tag2}`
    let version = 1
    model.getValue.mockImplementation(() => doc)
    model.getVersionId.mockImplementation(() => version)
    editor.executeEdits.mockImplementation((_source: string, edits: { range: monaco.Range; text: string }[]) => {
      for (const edit of edits) {
        const start = edit.range.startColumn - 1
        const end = edit.range.endColumn - 1
        doc = doc.slice(0, start) + edit.text + doc.slice(end)
      }
      version += 1
      return true
    })

    render(<YakitEditor {...binaryProps} value={doc} />)
    await flushDecorations()
    const decs = sourceDecorations()
    expect(decs).toHaveLength(2)

    const makeTarget = (dec: (typeof decs)[number]) => {
      const injectedText = dec.options.before ?? dec.options.after
      const element = document.createElement('span')
      element.className = injectedText?.inlineClassName ?? ''
      screen.getByTestId('monaco-editor').append(element)
      return { range: dec.range, element, type: 6, detail: { injectedText: { options: injectedText } } }
    }

    // 先缓存两处旧版（version=1）点击目标，模拟第 2 帧对齐尚未刷新 DOM/frameHits
    const staleTarget1 = makeTarget(decs[0])
    const staleTarget2 = makeTarget(decs[1])

    // 编辑标签 1：41 -> 4141（长度 +2，version 1 -> 2），不等待 flushDecorations
    await clickTag(staleTarget1)
    const field1 = await screen.findByRole('textbox', { name: 'HEX' })
    fireEvent.change(field1, { target: { value: '4141' } })
    fireEvent.submit(field1.closest('form')!)
    await waitFor(() => expect(doc).toBe('{{hexd(4141)}} {{hexd(42)}}'))

    // 不等下一帧，直接点击旧目标 2（仍带 version=1 和旧 range），应自动重解析到最新标签 2 并正确修改
    await clickTag(staleTarget2)
    const field2 = await screen.findByRole('textbox', { name: 'HEX' })
    expect(field2).toHaveValue('42')
    fireEvent.change(field2, { target: { value: '43' } })
    fireEvent.submit(field2.closest('form')!)
    await waitFor(() => expect(doc).toBe('{{hexd(4141)}} {{hexd(43)}}'))

    // 不等下一帧，再对旧目标（tag1 仍携带过时 version）右键删除最新的 {{hexd(4141)}} 或直接右键最新装饰
    const staleAfterEdit = makeTarget(sourceDecorations()[1])
    // 手动递增版本模拟另一处刚完成编辑、浮层还停留在上一版
    doc = `X${doc}`
    version += 1
    editor.getTargetAtClientPoint.mockReturnValue(staleAfterEdit)
    fireEvent.contextMenu(staleAfterEdit.element)
    const [menu] = vi.mocked(showByRightContext).mock.lastCall ?? []
    const onClick = (menu as { onClick: (arg: { key: string; keyPath: string[] }) => void }).onClick
    act(() => onClick({ key: 'binary-delete', keyPath: ['binary-delete'] }))
    expect(doc).toBe('X{{hexd(4141)}} ')
  })
})

describe('YakitEditor 高亮类名切换', () => {
  it('同一编辑器、同一坐标只切换类名时，会再次绘制并使用新类名', async () => {
    const props = {
      value: 'NEEDLE',
      type: 'plaintext' as const,
      highLightText: [{ ...hit, hoverVal: '' }],
      highLightFind: [hit],
      highLightClass: 'hight-light-default-bg-color',
      highLightFindClass: 'hight-light-file-search-hit',
    }
    const view = render(<YakitEditor {...props} />)
    await flushDecorations()

    const callsAfterMount = deltaDecorations.mock.calls.length
    expect(callsAfterMount).toBeGreaterThan(0)
    expect(classNameOf('hight-light-find_')).toBe('hight-light-file-search-hit')
    expect(classNameOf('hight-light-text_')).toBe('hight-light-default-bg-color')

    view.rerender(
      <YakitEditor
        {...props}
        highLightClass="hight-light-yak-runner-color"
        highLightFindClass="hight-light-yak-runner-color"
      />,
    )
    await flushDecorations()

    expect(deltaDecorations.mock.calls.length).toBeGreaterThan(callsAfterMount)
    expect(classNameOf('hight-light-find_')).toBe('hight-light-yak-runner-color')
    expect(classNameOf('hight-light-text_')).toBe('hight-light-yak-runner-color')
  })
})

/** 取出 Ctrl+V 粘贴命令的注册参数：[keybinding, handler, when] */
const findPasteCommand = () => {
  const call = editor.addCommand.mock.calls.find(
    ([, , when]) => typeof when === 'string' && when.includes('editorTextFocus'),
  )
  expect(call, '未注册带 editorTextFocus 条件的 Ctrl+V 命令').toBeDefined()
  return call as [number, () => void, string]
}

describe('YakitEditor 粘贴命令上下文条件', () => {
  it('Ctrl+V 命令的 when 条件叠加 editorTextFocus，查找框聚焦时不再拦截粘贴', () => {
    render(<YakitEditor value="NEEDLE" type="plaintext" />)

    const [, , when] = findPasteCommand()
    const parts = when.split('&&').map((part) => part.trim())
    expect(parts).toHaveLength(2)
    // 前缀是 createContextKey 注册的随机上下文 key，需保留
    expect(parts[0]).not.toBe('')
    // 修复前 when 只有该随机 key，查找框（find widget）内按 Ctrl+V 也会命中并吞掉粘贴
    expect(parts[1]).toBe('editorTextFocus')
  })

  it('命令回调仍会触发 clipboardPasteAction 粘贴', () => {
    render(<YakitEditor value="NEEDLE" type="plaintext" />)

    const [, handler] = findPasteCommand()
    handler()

    expect(editor.trigger).toHaveBeenCalledWith('keyboard', 'editor.action.clipboardPasteAction', {})
  })
})
