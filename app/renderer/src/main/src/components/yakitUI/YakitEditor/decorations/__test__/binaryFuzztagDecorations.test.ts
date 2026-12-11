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

  it('光标在 HEX 标签内部时，输入前挪到标签末尾', () => {
    let listener: () => void = () => {}
    const position = { lineNumber: 1, column: 8 }
    const setPosition = vi.fn()
    const dispose = keepTypingOutsideBinaryTag({
      onWillType: (fn: () => void) => {
        listener = fn
        return { dispose() {} }
      },
      getPosition: () => position,
      getSelection: () => ({ isEmpty: () => true }),
      getModel: () => ({
        getLineDecorations: () => [
          {
            options: { inlineClassName: 'binary-fuzz-inline binary-fuzz-at-0' },
            range: { startLineNumber: 1, endLineNumber: 1, startColumn: 1, endColumn: 13 },
          },
        ],
      }),
      setPosition,
    } as unknown as Parameters<typeof keepTypingOutsideBinaryTag>[0])
    listener()
    expect(setPosition).toHaveBeenCalledWith({ lineNumber: 1, column: 13 })
    position.column = 13
    setPosition.mockClear()
    listener()
    expect(setPosition).not.toHaveBeenCalled()
    dispose?.dispose()
  })

  it('短标签渲染源码样式与微预览，点击源码本体或微预览都能精确命中', () => {
    const model = createModel(source)
    const [first, center, last] = binaryFuzztagDecorations(model, 32, undefined)
    expect(first.options.inlineClassName).toContain('binary-fuzz-inline')
    expect(first.options.after?.content).toBe('1B\u00a0·\u00a00x00\u00a0✎')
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

  it('可打印短标签展示 ="text" ✎', () => {
    const [textTag] = binaryFuzztagDecorations(createModel('{{hexd(61736466)}}'), 32, undefined)
    expect(textTag.options.after?.content).toBe('="asdf"\u00a0✎')
  })

  it.each([en, zh, zhTW])('空标签在内联和折叠时使用同一语言', ({ YakitEditor }) => {
    const model = createModel('{{hexd()}}')
    const { binaryChipEmpty: emptyLabel } = YakitEditor
    const [inline] = decorate(model, 32, undefined, { emptyLabel })
    const [folded] = decorate(model, 0, undefined, { emptyLabel })
    expect(inline.options.after?.content).toBe(`${emptyLabel}\u00a00B\u00a0✎`)
    expect(folded.options.before?.content).toBe(`HEX\u00a0·\u00a0${emptyLabel}\u00a0·\u00a00B`)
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

    const shown = binaryFuzztagDecorations(model, 0, { text: short, range: folded[2].range })
    expect(shown.map(({ options }) => !!options.before)).toEqual([true, true, false])
    expect(model.getValue()).toBe(source)
  })

  it('关闭自动折叠后，长短标签都保留源码并换行', () => {
    const model = createModel(source)
    const [first, center, last] = binaryFuzztagDecorations(model, 0, undefined, { foldLongTags: false })
    expect(first.options.before).toBeUndefined()
    expect(first.options.after?.content).toContain('1B')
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
    expect(badges[0].range).toMatchObject({ startColumn: 8 + edited.length, endColumn: 8 + edited.length })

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
    const removed: string[] = []
    const editor = {
      getDomNode: () => root,
      getModel: () => ({ getPositionAt: () => ({ lineNumber: 1, column: 1 }), getLineDecorations: () => [] }),
      getId: () => 'ed-layout',
      applyFontInfo: () => undefined,
      getLayoutInfo: () => ({ contentLeft: 0, contentWidth: 220, verticalScrollbarWidth: 0 }),
      getOption: (id: number) =>
        id === 1 ? { fontSize: 14, fontFamily: 'monospace', typicalHalfwidthCharacterWidth: 8 } : 18,
      changeViewZones: (fn: (accessor: { addZone: () => string; removeZone: (id: string) => void }) => void) =>
        fn({
          addZone: () => 'zone-1',
          removeZone: (id: string) => removed.push(id),
        }),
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
      label: '8B\u00a0·\u00a00x11111111\u00a0✎',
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
    const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => 40 })
    try {
      alignBinaryInlineHints(editor)
      const frame = root.querySelector('.binary-fuzz-frame') as HTMLElement
      const hint = frame.querySelector('.binary-fuzz-inline-hint') as HTMLElement
      expect(hint.parentElement).toBe(frame)
      expect(hint.textContent).toContain('8B')
      expect(frame.style.width).toBe('max-content')
      expect(frame.style.maxWidth).toBe('80px')
      expect(frame.style.top).toBe('0px')

      scrollTop = 48
      alignBinaryInlineHints(editor)
      expect(frame.style.top).toBe('48px')

      clearBinaryInlineHints(editor)
      expect(root.querySelector('.binary-fuzz-frames')).toBeNull()
      expect(root.querySelector('.binary-fuzz-slot-styles')).toBeNull()
      expect(removed).toContain('zone-1')
    } finally {
      if (height) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', height)
      document.body.removeChild(root)
    }
  })

  it('折叠块按类型徽章显示可识别的文件头和字节数', () => {
    const png = createModel('{{hexd(89504e470d0a1a0a)}}')
    const [decoration] = binaryFuzztagDecorations(png, 0, undefined)
    expect(decoration.options.before?.content).toBe('HEX\u00a0·\u00a0PNG\u00a0·\u00a08B\u00a0·\u00a089504e47')
  })
})
