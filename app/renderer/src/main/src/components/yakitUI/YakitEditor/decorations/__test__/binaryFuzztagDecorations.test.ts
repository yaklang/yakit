import { describe, expect, it, vi } from 'vitest'

vi.mock('react-monaco-editor', () => {
  class Range {
    startLineNumber: number
    startColumn: number
    endLineNumber: number
    endColumn: number
    constructor(startLineNumber: number, startColumn: number, endLineNumber: number, endColumn: number) {
      this.startLineNumber = startLineNumber
      this.startColumn = startColumn
      this.endLineNumber = endLineNumber
      this.endColumn = endColumn
    }
    equalsRange(range?: { startColumn: number; endColumn: number }) {
      return this.startColumn === range?.startColumn && this.endColumn === range?.endColumn
    }
    collapseToStart() {
      return new Range(this.startLineNumber, this.startColumn, this.startLineNumber, this.startColumn)
    }
    collapseToEnd() {
      return new Range(this.endLineNumber, this.endColumn, this.endLineNumber, this.endColumn)
    }
    static fromPositions(start: { lineNumber?: number; column: number }, end: { lineNumber?: number; column: number }) {
      return new Range(start.lineNumber ?? 1, start.column, end.lineNumber ?? 1, end.column)
    }
  }
  return {
    monaco: {
      Range,
      KeyCode: { Delete: 20, Backspace: 1 },
      SelectionDirection: { LTR: 0 },
      Selection: { fromRange: (range: Range) => range, fromPositions: (_: unknown, end: unknown) => end },
      editor: {
        EditorOption: { fontInfo: 1 },
        InjectedTextCursorStops: { None: 3 },
        MouseTargetType: { CONTENT_TEXT: 6, CONTENT_EMPTY: 7 },
        TrackedRangeStickiness: { NeverGrowsWhenTypingAtEdges: 1 },
      },
    },
  }
})

import en from '@/locales/en/yakitUi.json'
import zh from '@/locales/zh/yakitUi.json'
import zhTW from '@/locales/zh-TW/yakitUi.json'
import {
  alignBinaryInlineHints,
  binaryFuzztagDecorations as decorate,
  clearBinaryInlineHints,
  getBinaryFuzztagHit,
  installBinaryWrapping,
  keepTypingOutsideBinaryTag,
} from '../binaryFuzztagDecorations'

const binaryFuzztagDecorations = (
  model: Parameters<typeof decorate>[0],
  threshold: number,
  expanded: Parameters<typeof decorate>[2],
  options: Partial<Parameters<typeof decorate>[3]> = {},
) => decorate(model, threshold, expanded, { emptyLabel: zh.YakitEditor.binaryChipEmpty, ...options })

const short = '{{hexd(00)}}'
const long = `{{base64d(${btoa('g'.repeat(64))})}}`
const source = `${short}${long}${short}`
const createModel = (value: string) =>
  ({
    getValue: () => value,
    getVersionId: () => 3,
    getPositionAt: (offset: number) => ({ lineNumber: 1, column: offset + 1 }),
  }) as Parameters<typeof binaryFuzztagDecorations>[0]

describe('Web Fuzzer 二进制标签装饰', () => {
  it.each([false, true])('按可见宽度折行，并把换行点映射到完整标签两端（折叠 %s）', (foldLongTags) => {
    const text = 'a=' + long + '&b'
    const [tag] = binaryFuzztagDecorations(createModel(text), 0, undefined, { foldLongTags })
    const injected = (tag.options.before ?? tag.options.after)!
    const lines = {
      wrappingColumn: 12,
      createLineBreaksComputer: () => {
        const result: { breakOffsets: number[]; wrappedTextIndentLength: number }[] = []
        return {
          addRequest(value: string, items: unknown[] | null, _previous: null) {
            result.push({
              breakOffsets: items ? [value.length + injected.content.length] : [3, value.length - 2, value.length],
              wrappedTextIndentLength: 0,
            })
          },
          finalize: () => result,
        }
      },
    }
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: (value: string) => ({ width: value.length * 8 }),
    } as CanvasRenderingContext2D)
    const restore = installBinaryWrapping({
      _getViewModel: () => ({ _lines: lines }),
      getOption: () => ({ fontSize: 14, fontFamily: 'monospace', typicalHalfwidthCharacterWidth: 8 }),
    } as unknown as Parameters<typeof installBinaryWrapping>[0])
    try {
      const computer = lines.createLineBreaksComputer()
      computer.addRequest(text, [{ options: injected }], null)
      const end = 2 + long.length + injected.content.length
      expect(computer.finalize()[0].breakOffsets).toEqual([2, end, end + 2])
      if (!foldLongTags) {
        expect(injected.attachedData).toMatchObject({ sourceLabel: '{{base64d(…)}}', compactHint: '' })

        const hex = '{{hexd(deadbeef)}}'
        const [item] = binaryFuzztagDecorations(createModel(hex), 32, undefined)
        const hint = item.options.after!
        expect(hint.content).toBe('0xdeadbeef·4\u00a0✎')
        const layout = (width: number) => {
          lines.wrappingColumn = width
          lines.createLineBreaksComputer().addRequest(hex, [{ options: hint }], null)
          return hint.attachedData
        }
        // 先压缩黑框预览直到消失，再压缩左侧转义参数，最小可压缩到 {{hexd(…)}}，拉宽后恢复。
        expect(layout(34)).toMatchObject({ sourceLabel: hex, compactHint: '0xdeadbeef·4' })
        expect(layout(32)).toMatchObject({ sourceLabel: hex, compactHint: '0xdeadbeef' })
        expect(layout(27)).toMatchObject({ sourceLabel: hex, compactHint: '0x…ef' })
        expect(layout(24)).toMatchObject({ sourceLabel: hex, compactHint: '…ef' })
        expect(layout(23)).toMatchObject({ sourceLabel: hex, compactHint: 'ef' })
        expect(layout(22)).toMatchObject({ sourceLabel: hex, compactHint: '', slotColumns: 20 })
        expect(layout(18)).toMatchObject({
          sourceLabel: '{{hexd(deadb…)}}',
          compactHint: '',
          slotColumns: 18,
          bodyCharsLimit: 6,
        })
        expect(layout(15)).toMatchObject({
          sourceLabel: '{{hexd(de…)}}',
          compactHint: '',
          slotColumns: 15,
          bodyCharsLimit: 3,
        })
        expect(layout(13)).toMatchObject({
          sourceLabel: '{{hexd(…)}}',
          compactHint: '',
          slotColumns: 13,
          minBodyWidth: 8,
          bodyCharsLimit: 1,
        })
        expect(layout(10)).toMatchObject({ sourceLabel: '{{hexd(…)}}', compactHint: '', slotColumns: 13 })
        expect(layout(48)).toMatchObject({ sourceLabel: hex, compactHint: undefined, bodyCharsLimit: undefined })

        // unquote 保留双引号外壳，只压缩引号内参数到 …。
        const unq = '{{unquote("\\x31\\x31\\x31\\x31")}}'
        const [unqItem] = binaryFuzztagDecorations(createModel(unq), 32, undefined)
        const unqHint = unqItem.options.after!
        lines.wrappingColumn = 10
        lines.createLineBreaksComputer().addRequest(unq, [{ options: unqHint }], null)
        expect(unqHint.attachedData).toMatchObject({
          sourceLabel: '{{unquote("…")}}',
          compactHint: '',
          minBodyWidth: 8,
          bodyCharsLimit: 1,
        })

        // 空标签 {{hexd()}} 不可压缩，黑框先消失但外壳完整保留。
        const emptyHex = '{{hexd()}}'
        const [emptyItem] = binaryFuzztagDecorations(createModel(emptyHex), 32, undefined)
        const emptyHint = emptyItem.options.after!
        lines.wrappingColumn = 10
        lines.createLineBreaksComputer().addRequest(emptyHex, [{ options: emptyHint }], null)
        expect(emptyHint.attachedData).toMatchObject({
          sourceLabel: emptyHex,
          compactHint: '',
          slotColumns: 12,
          minBodyWidth: undefined,
        })

        // 空 unquote 没有末字节，窄宽度下不能把 0 当成 00 预览。
        const emptyUnquote = '{{unquote("")}}'
        const [emptyUnquoteItem] = binaryFuzztagDecorations(createModel(emptyUnquote), 32, undefined)
        const emptyUnquoteHint = emptyUnquoteItem.options.after!
        const emptyUnquoteData = emptyUnquoteHint.attachedData as { compactHint?: string }
        for (let width = 40; width >= 2; width--) {
          lines.wrappingColumn = width
          lines.createLineBreaksComputer().addRequest(emptyUnquote, [{ options: emptyUnquoteHint }], null)
          expect(emptyUnquoteData.compactHint ?? '').not.toContain('00')
        }

        // 带「改」徽标时，徽标与最小转义宽度均不可压缩。
        const [modItem] = binaryFuzztagDecorations(createModel(hex), 32, undefined, {
          modified: { originals: new Map([[0, short]]), label: '改' },
        })
        const modHint = modItem.options.after!
        lines.wrappingColumn = 10
        lines.createLineBreaksComputer().addRequest(hex, [{ options: modHint }], null)
        expect(modHint.attachedData).toMatchObject({
          sourceLabel: '{{hexd(…)}}',
          compactHint: '',
          badge: '改',
          slotColumns: 15,
        })

        // 文本预览 ="asdf" 先去掉编辑图标，再退到短文本与空预览，最后压缩源码。
        const textHex = '{{hexd(61736466)}}'
        const [textItem] = binaryFuzztagDecorations(createModel(textHex), 32, undefined)
        const textHint = textItem.options.after!
        const layoutText = (width: number) => {
          lines.wrappingColumn = width
          lines.createLineBreaksComputer().addRequest(textHex, [{ options: textHint }], null)
          return textHint.attachedData
        }
        expect(layoutText(30)).toMatchObject({ sourceLabel: textHex, compactHint: undefined })
        expect(layoutText(28)).toMatchObject({ sourceLabel: textHex, compactHint: '="asdf"', slotColumns: 28 })
        expect(layoutText(26)).toMatchObject({ sourceLabel: textHex, compactHint: 'asdf', slotColumns: 25 })
        expect(layoutText(24)).toMatchObject({ sourceLabel: textHex, compactHint: 'asdf', slotColumns: 24 })
        expect(layoutText(23)).toMatchObject({ sourceLabel: textHex, compactHint: '', slotColumns: 20 })
        expect(layoutText(19)).toMatchObject({
          sourceLabel: '{{hexd(617364…)}}',
          compactHint: '',
          slotColumns: 19,
          bodyCharsLimit: 7,
        })

        // 单字符 body 与空标签一样不可压缩，外壳完整保留。
        const single = '{{unquote("a")}}'
        const [singleItem] = binaryFuzztagDecorations(createModel(single), 32, undefined)
        const singleHint = singleItem.options.after!
        lines.wrappingColumn = 10
        lines.createLineBreaksComputer().addRequest(single, [{ options: singleHint }], null)
        expect(singleHint.attachedData).toMatchObject({
          sourceLabel: single,
          compactHint: '',
          slotColumns: 18,
          minBodyWidth: undefined,
          bodyCharsLimit: undefined,
        })

        // 两个相邻标签必须共同压缩，不能由前一个占满整行。
        const pair = hex + hex
        const hints = binaryFuzztagDecorations(createModel(pair), 32, undefined).map(({ options }) => options.after!)
        lines.wrappingColumn = 48
        lines.createLineBreaksComputer().addRequest(
          pair,
          hints.map((options) => ({ options })),
          null,
        )
        for (const item of hints) expect(item.attachedData).toMatchObject({ slotColumns: 24, sourceLabel: hex })

        lines.wrappingColumn = 25
        lines.createLineBreaksComputer().addRequest(
          pair,
          hints.map((options) => ({ options })),
          null,
        )
        for (const item of hints) expect(item.attachedData).toMatchObject({ slotColumns: 24, sourceLabel: hex })

        const folded = '{{base64d(SGVsbG8=)}}' + hex
        const pills = binaryFuzztagDecorations(createModel(folded), 0, undefined).map(({ options }) => options.before!)
        lines.wrappingColumn = 30
        lines.createLineBreaksComputer().addRequest(
          folded,
          pills.map((options) => ({ options })),
          null,
        )
        expect(pills[0].attachedData).toMatchObject({ slotColumns: 14, pillWidth: undefined })
        expect(pills[1].attachedData).toMatchObject({ slotColumns: 16, pillWidth: 124 })
        lines.wrappingColumn = 60
        lines.createLineBreaksComputer().addRequest(
          folded,
          pills.map((options) => ({ options })),
          null,
        )
        for (const pill of pills) expect(pill.attachedData).toMatchObject({ pillWidth: undefined })

        lines.wrappingColumn = 40
        const prefixed = 'a'.repeat(40) + hex
        const [tail] = binaryFuzztagDecorations(createModel(prefixed), 32, undefined)
        lines.createLineBreaksComputer().addRequest(prefixed, [{ options: tail.options.after! }], null)
        expect(tail.options.after!.attachedData).toMatchObject({ slotColumns: 35, compactHint: undefined })
      }
    } finally {
      restore?.()
      context.mockRestore()
    }
  })

  it.each(['你好', '你好你好你好'])('宽字符参数 %s 按实际宽度压缩，首字符放不下时只保留省略号', (body) => {
    const wide = `{{unquote("${body}")}}`
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: (value: string) => ({
        width: Array.from(value).reduce((sum, ch) => sum + (/[\u4e00-\u9fff]/.test(ch) ? 16 : 8), 0),
      }),
    } as unknown as CanvasRenderingContext2D)
    const lines = {
      wrappingColumn: 20,
      createLineBreaksComputer: () => {
        const result: { breakOffsets: number[]; wrappedTextIndentLength: number }[] = []
        return {
          addRequest(value: string, _items?: unknown[] | null, _previous?: null) {
            result.push({ breakOffsets: [value.length], wrappedTextIndentLength: 0 })
          },
          finalize: () => result,
        }
      },
    }
    const restore = installBinaryWrapping({
      _getViewModel: () => ({ _lines: lines }),
      getOption: () => ({ fontSize: 14, fontFamily: 'monospace', typicalHalfwidthCharacterWidth: 8 }),
    } as unknown as Parameters<typeof installBinaryWrapping>[0])
    try {
      const [item] = binaryFuzztagDecorations(createModel(wide), 32, undefined)
      const hint = item.options.after!
      const layoutWide = (width: number) => {
        lines.wrappingColumn = width
        lines.createLineBreaksComputer().addRequest(wide, [{ options: hint }], null)
        return hint.attachedData
      }
      expect(layoutWide(20)).toMatchObject({
        sourceLabel: '{{unquote("你…")}}',
        compactHint: '',
        slotColumns: 20,
        bodyCharsLimit: 3,
      })
      expect(layoutWide(19)).toMatchObject({
        sourceLabel: '{{unquote("…")}}',
        compactHint: '',
        slotColumns: 19,
        bodyCharsLimit: 1,
        minBodyWidth: 8,
      })
    } finally {
      restore?.()
      context.mockRestore()
    }
  })

  it('超大文件胶囊整段占一行，折行点不会落在标签中间', () => {
    const marker = '[[yakit: multipart file spilled, part=0, file=Captray.exe, size=12]]'
    const pill = 'FILE\u00a0·\u00a0Captray_0.1.33_windows_amd64_setup.exe\u00a0点击替换文件'
    const injected = {
      content: pill,
      inlineClassName: 'binary-fuzz-large-file',
      attachedData: {
        kind: 'multipart' as const,
        lineNumber: 1,
        lineLength: marker.length,
      },
    }
    const wrappingColumn = 24
    const lines = {
      wrappingColumn,
      createLineBreaksComputer: () => {
        const result: { breakOffsets: number[]; wrappedTextIndentLength: number }[] = []
        return {
          addRequest(value: string, _items?: unknown[] | null, _previous?: null) {
            const breakOffsets: number[] = []
            for (let offset = wrappingColumn; offset < value.length; offset += wrappingColumn) breakOffsets.push(offset)
            breakOffsets.push(value.length)
            result.push({ breakOffsets, wrappedTextIndentLength: 0 })
          },
          finalize: () => result,
        }
      },
    }
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: (value: string) => ({ width: value.length * 8 }),
    } as CanvasRenderingContext2D)
    const restore = installBinaryWrapping({
      _getViewModel: () => ({ _lines: lines }),
      getOption: () => ({ fontSize: 14, fontFamily: 'monospace', typicalHalfwidthCharacterWidth: 8 }),
    } as unknown as Parameters<typeof installBinaryWrapping>[0])
    try {
      const computer = lines.createLineBreaksComputer()
      computer.addRequest(marker, [{ options: injected }], null)
      const offsets = computer.finalize()[0].breakOffsets
      const pillStart = marker.length
      const pillEnd = marker.length + pill.length
      expect(offsets.some((offset) => offset > pillStart && offset < pillEnd)).toBe(false)
      expect(offsets.at(-1)).toBe(pillEnd)
    } finally {
      restore?.()
      context.mockRestore()
    }
  })

  it('标签后的 &参数 在行尾放不下时整段换到下一行', () => {
    const prefix = 'x'.repeat(6)
    const text = `${prefix}{{hexd(41)}}&raw=zzzz`
    const [tag] = binaryFuzztagDecorations(createModel(text), 32, undefined)
    const injected = tag.options.after!
    const wrappingColumn = 30
    const lines = {
      wrappingColumn,
      createLineBreaksComputer: () => {
        const result: { breakOffsets: number[]; wrappedTextIndentLength: number }[] = []
        return {
          addRequest(value: string, _items?: unknown[] | null, _previous?: null) {
            const breakOffsets: number[] = []
            for (let offset = wrappingColumn; offset < value.length; offset += wrappingColumn) breakOffsets.push(offset)
            breakOffsets.push(value.length)
            result.push({ breakOffsets, wrappedTextIndentLength: 0 })
          },
          finalize: () => result,
        }
      },
    }
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: (value: string) => ({ width: value.length * 8 }),
    } as CanvasRenderingContext2D)
    const restore = installBinaryWrapping({
      _getViewModel: () => ({ _lines: lines }),
      getOption: () => ({ fontSize: 14, fontFamily: 'monospace', typicalHalfwidthCharacterWidth: 8 }),
    } as unknown as Parameters<typeof installBinaryWrapping>[0])
    try {
      const computer = lines.createLineBreaksComputer()
      computer.addRequest(text, [{ options: injected }], null)
      const amp = text.indexOf('&') + injected.content.length
      const offsets = computer.finalize()[0].breakOffsets
      expect(offsets).toContain(amp)
      expect(offsets).not.toContain(amp + 1)
    } finally {
      restore?.()
      context.mockRestore()
    }
  })

  it('方向键跨过整个标签，删除时选中完整源码', () => {
    const onDidChangeCursorSelection = vi.fn((_handler: (event: unknown) => void) => ({ dispose: vi.fn() }))
    const onKeyDown = vi.fn((_handler: (event: unknown) => void) => ({ dispose: vi.fn() }))
    const setSelections = vi.fn()
    const range = { startColumn: 1, endColumn: 13, getEndPosition: () => ({ column: 13 }) }
    const selection = {
      isEmpty: () => true,
      getPosition: () => ({ column: 2, delta: () => ({ column: 2 }) }),
    }
    const dispose = keepTypingOutsideBinaryTag({
      onDidChangeCursorSelection,
      onKeyDown,
      setSelections,
      getSelections: () => [selection],
      getModel: () => ({ getLineDecorations: () => [{ options: { inlineClassName: 'binary-fuzz-hidden' }, range }] }),
    } as unknown as Parameters<typeof keepTypingOutsideBinaryTag>[0])
    const [move] = onDidChangeCursorSelection.mock.calls[0]
    const [key] = onKeyDown.mock.calls[0]
    move({ selection, secondarySelections: [] })
    expect(setSelections).toHaveBeenCalledWith([{ column: 13 }])
    key({ keyCode: 20 })
    expect(setSelections).toHaveBeenLastCalledWith([range])
    dispose()
  })

  it('短标签渲染源码样式与微预览，点击源码本体或微预览都能精确命中', () => {
    const model = createModel(source)
    const [first, center, last] = binaryFuzztagDecorations(model, 32, undefined)
    expect(first.options.inlineClassName).toContain('binary-fuzz-inline')
    expect(first.options.after?.content).toBe('0x00·1\u00a0✎')
    expect(center.options.before).toBeDefined()
    expect(last.options.after).toBeDefined()

    const readChipHit = (chip: boolean) => {
      const element = document.createElement('span')
      if (chip) element.className = 'binary-fuzz-chip-source binary-fuzz-inline-hint'
      return getBinaryFuzztagHit({
        type: 6,
        element,
        detail: { injectedText: { options: last.options.after } },
      } as unknown as Parameters<typeof getBinaryFuzztagHit>[0])
    }

    expect(readChipHit(true)).toMatchObject({
      range: { startColumn: short.length + long.length + 1 },
      version: 3,
    })
    expect(readChipHit(false)).toBeUndefined()

    const modelWithDecorations = {
      ...model,
      getDecorationsInRange: () => [last],
    } as unknown as Parameters<typeof getBinaryFuzztagHit>[1]
    const inline = document.createElement('span')
    inline.className = 'binary-fuzz-inline'
    const inlineHit = getBinaryFuzztagHit(
      {
        type: 6,
        position: { lineNumber: 1, column: short.length + long.length + 2 },
        element: inline,
      } as unknown as Parameters<typeof getBinaryFuzztagHit>[0],
      modelWithDecorations,
    )
    expect(inlineHit).toMatchObject({
      range: { startColumn: short.length + long.length + 1 },
      version: 3,
    })
  })

  it('折叠标签的已改徽标挂在起始列，命中徽标仍能定位整段标签', () => {
    const model = createModel(long)
    const [, badge] = binaryFuzztagDecorations(model, 0, undefined, {
      modified: { originals: new Map([[0, short]]), label: '已改' },
    })
    expect(badge.range).toMatchObject({ startColumn: 1, endColumn: 1 })
    const element = document.createElement('span')
    element.className = 'binary-fuzz-chip-source binary-fuzz-changed-badge'
    const hit = getBinaryFuzztagHit(
      {
        type: 6,
        position: { lineNumber: 1, column: 1 },
        element,
      } as unknown as Parameters<typeof getBinaryFuzztagHit>[0],
      { ...model, getDecorationsInRange: () => [badge] } as unknown as Parameters<typeof getBinaryFuzztagHit>[1],
    )
    expect(hit).toMatchObject({ range: { startColumn: 1, endColumn: long.length + 1 } })
  })

  it('可打印短标签展示 ="text" ✎', () => {
    const [textTag] = binaryFuzztagDecorations(createModel('{{hexd(61736466)}}'), 32, undefined)
    expect(textTag.options.after?.content).toBe('="asdf"\u00a0✎')
  })

  it.each([en, zh, zhTW])('空标签在内联和折叠时使用同一语言', ({ YakitEditor }) => {
    const model = createModel('{{hexd()}}')
    const { binaryChipEmpty: emptyLabel } = YakitEditor
    const [inline] = decorate(model, 32, undefined, { emptyLabel })
    const [folded] = decorate(model, 0, undefined, { emptyLabel })
    expect(inline.options.after?.content).toBe(`${emptyLabel}·0\u00a0✎`)
    expect(folded.options.before?.content).toBe(`HEX·${emptyLabel}·0B`)
  })

  it('点击行尾微预览时，Monaco 报告空白也能命中标签', () => {
    const model = createModel(short)
    const [tag] = binaryFuzztagDecorations(model, 32, undefined)
    const position = model.getPositionAt(short.length)
    const mouseTarget = { type: 7, position } as Parameters<typeof getBinaryFuzztagHit>[0]
    const modelWithDecorations = {
      ...model,
      getDecorationsInRange: () => [tag],
    } as unknown as Parameters<typeof getBinaryFuzztagHit>[1]
    const hint = document.createElement('span')
    hint.className = 'binary-fuzz-chip-source binary-fuzz-inline-hint'
    expect(getBinaryFuzztagHit(mouseTarget, modelWithDecorations, hint)?.range).toEqual(tag.range)
    expect(getBinaryFuzztagHit(mouseTarget, modelWithDecorations)).toBeUndefined()
  })

  it('全部折叠时只展开指定块，读写的原文完全一致', () => {
    const model = createModel(source)
    const folded = binaryFuzztagDecorations(model, 0, undefined)
    expect(folded.every(({ options }) => !!options.before)).toBe(true)

    const shown = binaryFuzztagDecorations(model, 0, folded[2].range)
    expect(shown.map(({ options }) => !!options.before)).toEqual([true, true, false])
    expect(shown[2].options.inlineClassName).toBe('binary-fuzz-expanded')
    expect(shown[2].options.after?.content).toBe('')
    expect(model.getValue()).toBe(source)
  })

  it('关闭自动折叠后，长短标签都保留源码和预览', () => {
    const model = createModel(source)
    const [first, center, last] = binaryFuzztagDecorations(model, 0, undefined, { foldLongTags: false })
    expect(first.options.before).toBeUndefined()
    expect(first.options.after?.content).toContain('·1')
    expect(center.options.before).toBeUndefined()
    expect(center.options.inlineClassName).toContain('binary-fuzz-inline')
    expect(center.options.after?.content).toContain('✎')
    expect(last.options.before).toBeUndefined()
    expect(model.getValue()).toBe(source)
  })

  it.each([32, 0])('阈值 %d 下只在改过的标签末尾显示徽标，恢复原文后去掉徽标', (threshold) => {
    const edited = '{{hexd(41)}}'
    const packet = `prefix ${edited}${edited}`
    const modified = { originals: new Map([[7, short]]), label: '已改' }
    const decorations = binaryFuzztagDecorations(createModel(packet), threshold, undefined, { modified })
    const badges = decorations.filter(({ options }) =>
      options.after?.inlineClassName?.includes('binary-fuzz-changed-badge'),
    )
    expect(badges).toHaveLength(1)
    expect(badges[0].options.after?.content).toBe('已改')
    expect(decorations[0].options.before?.inlineClassName?.includes('binary-fuzz-with-badge') ?? false).toBe(
      threshold === 0,
    )
    expect(badges[0].options.showIfCollapsed).toBe(true)
    const column = threshold === 0 ? 8 : 8 + edited.length
    expect(badges[0].range).toMatchObject({ startColumn: column, endColumn: column })

    const reverted = binaryFuzztagDecorations(createModel(`prefix ${short}${edited}`), threshold, undefined, {
      modified,
    })
    expect(reverted).toHaveLength(2)
  })

  it('只给命中的折叠块描边', () => {
    const [first, center, last] = binaryFuzztagDecorations(createModel(source), 0, undefined, {
      highlights: { version: 3, starts: new Set([0, short.length + long.length]) },
    })
    expect(first.options.before?.inlineClassName).toContain('binary-fuzz-search-hit')
    expect(center.options.before?.inlineClassName).not.toContain('binary-fuzz-search-hit')
    expect(last.options.before?.inlineClassName).toContain('binary-fuzz-search-hit')
  })

  it('已改的折叠块只在外框两端描边，徽标仍属于同一个标签', () => {
    const [tag, badge] = binaryFuzztagDecorations(createModel(long), 0, undefined, {
      highlights: { version: 3, starts: new Set([0]) },
      modified: { originals: new Map([[0, short]]), label: '已改' },
    })
    const pill = tag.options.before
    const badgeText = badge.options.after
    expect(pill?.inlineClassName).toContain('binary-fuzz-with-badge')
    expect(pill?.inlineClassName).toContain('binary-fuzz-search-hit')
    expect(badgeText?.inlineClassName).toContain('binary-fuzz-folded-badge')
    expect(badgeText?.inlineClassName).toContain('binary-fuzz-search-hit')
    expect(badgeText?.attachedData).toBe(pill?.attachedData)
  })

  it('搜索命中内联标签时，用预览和徽标共享的数据为外框描边', () => {
    const [tag, badge] = binaryFuzztagDecorations(createModel(long), 32, undefined, {
      foldLongTags: false,
      highlights: { version: 3, starts: new Set([0]) },
      modified: { originals: new Map([[0, short]]), label: '已改' },
    })
    expect(tag.options.className).toBeUndefined()
    expect(tag.options.before).toBeUndefined()
    expect(tag.options.after?.attachedData).toMatchObject({ searchHit: true, badge: '已改' })
    expect(badge.options.after?.attachedData).toBe(tag.options.after?.attachedData)
  })

  it('内联框：空内容不建层，单个标签定位，滚动后重定位，清理时拆掉', () => {
    const root = document.createElement('div')
    const linesContent = document.createElement('div')
    linesContent.className = 'lines-content'
    root.append(linesContent)
    document.body.append(root)
    const editor = {
      getDomNode: () => root,
      getModel: () => ({ getPositionAt: () => ({ lineNumber: 1, column: 1 }), getLineDecorations: () => [] }),
      getId: () => 'ed-layout',
      applyFontInfo: () => undefined,
      getLayoutInfo: () => ({ contentLeft: 0, contentWidth: 220, verticalScrollbarWidth: 0 }),
      getOption: (id: number) =>
        id === 1 ? { fontSize: 14, fontFamily: 'monospace', typicalHalfwidthCharacterWidth: 8 } : 18,
    } as unknown as Parameters<typeof alignBinaryInlineHints>[0]

    alignBinaryInlineHints(editor)
    expect(root.querySelector('.binary-fuzz-frames')).toBeNull()

    const viewLines = document.createElement('div')
    viewLines.className = 'view-lines'
    const viewLine = document.createElement('div')
    viewLine.className = 'view-line'
    const sourceNode = document.createElement('span')
    sourceNode.className = 'binary-fuzz-inline binary-fuzz-inline-hex binary-fuzz-at-0'
    sourceNode.textContent = '{{hexd(111111111111)}}'
    viewLine.append(sourceNode)
    viewLines.append(viewLine)
    linesContent.append(viewLines)
    const box = (left: number, top: number, width: number, height: number) => ({
      left,
      top,
      right: left + width,
      bottom: top + height,
      width,
      height,
      x: left,
      y: top,
      toJSON() {
        return this
      },
    })
    let scrollTop = 0
    root.getBoundingClientRect = () => box(0, 0, 220, 40)
    linesContent.getBoundingClientRect = () => box(0, 0, 220, 40)
    viewLine.getBoundingClientRect = () => box(0, scrollTop, 220, 18)
    sourceNode.getBoundingClientRect = () => box(0, scrollTop, 80, 18)
    const hit = {
      entry: { kind: 'hex', originalTagText: sourceNode.textContent },
      range: { startLineNumber: 1, endLineNumber: 1, startColumn: 1, endColumn: 20 },
      label: '0x11111111·8\u00a0✎',
      badge: '',
      sourceLabel: sourceNode.textContent,
      slotColumns: 10,
      searchHit: false,
      folded: false,
    }
    const model = {
      getPositionAt: () => ({ lineNumber: 1, column: 1 }),
      getLineDecorations: () => [
        { options: { inlineClassName: 'binary-fuzz-inline binary-fuzz-at-0', after: { attachedData: hit } } },
      ],
    }
    ;(editor as { getModel: () => unknown }).getModel = () => model
    try {
      alignBinaryInlineHints(editor)
      const frame = root.querySelector('.binary-fuzz-frame') as HTMLElement
      const src = frame.querySelector('.binary-fuzz-frame-src') as HTMLElement
      const hint = frame.querySelector('.binary-fuzz-inline-hint') as HTMLElement
      expect(hint.parentElement).toBe(frame)
      expect(src).not.toHaveAttribute('title')
      expect(src.querySelector('.binary-fuzz-frame-head')?.textContent).toBe('{{hexd(')
      expect(src.querySelector('.binary-fuzz-frame-body')?.textContent).toBe('111111111111')
      expect(src.querySelector('.binary-fuzz-frame-tail')?.textContent).toBe(')}}')
      expect(src.style.flexShrink).toBe('0')
      expect(getBinaryFuzztagHit(null, null, hint)).toBe(hit)
      expect(hint.textContent).toBe('0x11111111·8 ✎')
      expect(frame.style.maxWidth).toBe('80px')
      expect(frame.style.top).toBe('0px')

      scrollTop = 48
      alignBinaryInlineHints(editor)
      expect(frame.style.top).toBe('48px')
      ;(hit as { bodyCharsLimit?: number; compactHint?: string }).bodyCharsLimit = 1
      ;(hit as { bodyCharsLimit?: number; compactHint?: string }).compactHint = ''
      alignBinaryInlineHints(editor)
      expect(src.querySelector('.binary-fuzz-frame-body')?.textContent).toBe('…')
      expect((src.querySelector('.binary-fuzz-frame-body') as HTMLElement).style.maxWidth).toBe('')
      expect(src.style.flexShrink).toBe('')
      ;(hit as { bodyCharsLimit?: number }).bodyCharsLimit = 3
      alignBinaryInlineHints(editor)
      expect(src.querySelector('.binary-fuzz-frame-body')?.textContent).toBe('111111111111')
      expect((src.querySelector('.binary-fuzz-frame-body') as HTMLElement).style.maxWidth).toBe('calc(3ch + 1px)')

      clearBinaryInlineHints(editor)
      expect(root.querySelector('.binary-fuzz-frames')).toBeNull()
      expect(root.querySelector('.binary-fuzz-slot-styles')).toBeNull()
    } finally {
      document.body.removeChild(root)
    }
  })

  it('折叠块按类型徽章显示可识别的文件头和字节数', () => {
    const png = createModel('{{hexd(89504e470d0a1a0a)}}')
    const [decoration] = binaryFuzztagDecorations(png, 0, undefined)
    expect(decoration.options.before?.content).toBe('HEX·PNG·8B·89504e47')
  })

  it('同行存在 unicode-decode-after 等其他 injectedText 时仍正常计算槽位宽度与折行位置', () => {
    const text = '{"a":"\\u4e2d","b":"{{hexd(41)}}"}tail-text'
    const [tag] = binaryFuzztagDecorations(createModel(text), 32, undefined)
    const tagInjected = tag.options.after!
    const unicodeEndCol = text.indexOf('\\u4e2d') + 6 + 1
    const wrappingColumn = 40
    const lines = {
      wrappingColumn,
      createLineBreaksComputer: () => {
        const result: { breakOffsets: number[]; wrappedTextIndentLength: number }[] = []
        return {
          addRequest(
            value: string,
            items?: { column?: number; options: { content: string; inlineClassName?: string | null } }[] | null,
            _previous?: unknown,
          ) {
            const extraLen = (items ?? []).reduce((sum, item) => sum + item.options.content.length, 0)
            const total = value.length + extraLen
            const breakOffsets: number[] = []
            for (let offset = wrappingColumn; offset < total; offset += wrappingColumn) breakOffsets.push(offset)
            breakOffsets.push(total)
            result.push({ breakOffsets, wrappedTextIndentLength: 0 })
          },
          finalize: () => result,
        }
      },
    }
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      measureText: (value: string) => ({ width: value.length * 8 }),
    } as CanvasRenderingContext2D)
    const restore = installBinaryWrapping({
      _getViewModel: () => ({ _lines: lines }),
      getOption: () => ({ fontSize: 14, fontFamily: 'monospace', typicalHalfwidthCharacterWidth: 8 }),
    } as unknown as Parameters<typeof installBinaryWrapping>[0])
    try {
      const computer = lines.createLineBreaksComputer()
      computer.addRequest(
        text,
        [
          { column: unicodeEndCol, options: { content: '中', inlineClassName: 'unicode-decode-after' } },
          { column: tag.range.endColumn, options: tagInjected },
        ],
        null,
      )
      const hit = tagInjected.attachedData as { slotColumns?: number }
      expect(hit.slotColumns).toBeGreaterThan(0)
      const offsets = computer.finalize()[0].breakOffsets
      expect(offsets.at(-1)).toBe(text.length + 1 + tagInjected.content.length)
    } finally {
      restore?.()
      context.mockRestore()
    }
  })
})
