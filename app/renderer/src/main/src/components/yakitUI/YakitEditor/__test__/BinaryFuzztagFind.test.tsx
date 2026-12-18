import { describe, expect, it, vi } from 'vitest'
import type { monaco } from 'react-monaco-editor'
import { installBinaryFuzztagFind } from '../BinaryFuzztagFind'
import * as binaryFuzztag from '../binaryFuzztag'

const range = (start: number, end: number) => ({
  startColumn: start + 1,
  endColumn: end + 1,
  isEmpty: () => start === end,
  getStartPosition: () => ({ column: start + 1 }),
  containsRange: (other: { startColumn: number; endColumn: number }) =>
    start + 1 <= other.startColumn && end + 1 >= other.endColumn,
})
type Range = ReturnType<typeof range>
type Match = { range: Range; matches: null }

vi.mock('react-monaco-editor', () => ({
  monaco: {
    editor: { TrackedRangeStickiness: { NeverGrowsWhenTypingAtEdges: 1 } },
    Range: {
      fromPositions: ({ column: start }: { column: number }, { column: end }: { column: number }) =>
        range(start - 1, end - 1),
      compareRangesUsingStarts: (left: Range, right: Range) => left.startColumn - right.startColumn,
      containsRange: (container: Range, other: Range) => container.containsRange(other),
    },
  },
}))

const base64Start = 6
const base64 = `{{base64d(${btoa('A'.repeat(72) + 'Hello')})}}`
const hexStart = base64Start + base64.length + 1
const request = `Hello ${base64} {{hexd(48656c6c6f)}} {{hexd(a10b)}}`
const placeholder = '搜索明文 / 编码 / 折叠内解码文本或 HEX'

const setupFind = async (options?: { trackDecorations?: boolean; text?: string }) => {
  const text = options?.text ?? request
  const onHighlights = vi.fn()
  const listeners = new Set<() => void>()
  const state = {
    isRevealed: true,
    isReplaceRevealed: false,
    searchString: '',
    isRegex: false,
    matchCase: false,
    wholeWord: false,
    currentMatch: undefined as Range | undefined,
    onFindReplaceStateChange: (listener: () => void) => {
      listeners.add(listener)
      return { dispose: () => listeners.delete(listener) }
    },
  }
  const notify = () => listeners.forEach((listener) => listener())
  const input = {
    placeholder: 'Find',
    setPlaceHolder(value: string) {
      this.placeholder = value
    },
  }
  const source = {
    isDisposed: () => false,
    getVersionId: vi.fn(() => 1),
    getValue: vi.fn(() => text),
    getPositionAt: (offset: number) => ({ column: offset + 1 }),
    getOffsetAt: ({ column }: { column: number }) => column - 1,
    getDecorationRange: (id: string) => rangesById.get(id) ?? null,
  }
  let hits: Match[] = []
  const rangesById = new Map<string, Range>()
  const deltaDecorations = vi.fn(
    (ids: string[], next: { options: { showIfCollapsed?: boolean; className?: string } }[]) =>
      next.map((_, index) => `hidden-${ids[index]}`),
  )
  const decorations = {
    _decorations: [] as string[],
    setCurrentFindMatch: vi.fn((_match: Range | null) => 1),
  }
  const rawFind = vi.fn((scopes: Range[] | null, _capture: boolean, _limit: number) => {
    if (!state.searchString) return []
    const pattern = state.isRegex ? state.searchString : state.searchString.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return Array.from(text.matchAll(new RegExp(pattern, state.matchCase ? 'g' : 'gi')), (match) => ({
      range: range(match.index!, match.index! + match[0].length),
      matches: null,
    })).filter((match) => !scopes || scopes.some((scope) => scope.containsRange(match.range)))
  })
  const model = {
    research(_moveCursor: boolean) {
      hits = this._findMatches(scopes, false, 19999)
      if (options?.trackDecorations) {
        rangesById.clear()
        decorations._decorations = hits.map((hit, index) => {
          const id = `d${index}`
          rangesById.set(id, hit.range)
          return id
        })
      }
      notify()
    },
    _findMatches: rawFind as (...args: Parameters<typeof rawFind>) => Match[],
    selectAllMatches: vi.fn((): Match[] => model._findMatches(scopes, false, 2147483647)),
    ...(options?.trackDecorations ? { _decorations: decorations } : {}),
  }
  let scopes: Range[] | null = null
  const controller = {
    getState: () => state,
    _model: undefined as typeof model | undefined,
    _widget: { _findInput: { inputBox: input } },
    async _start() {
      this._model = model
    },
  }
  const editor = {
    getContribution: () => controller,
    getModel: () => source,
    deltaDecorations,
  }
  const teardown = installBinaryFuzztagFind(
    editor as unknown as monaco.editor.IStandaloneCodeEditor,
    placeholder,
    onHighlights,
  )
  await controller._start()

  return {
    model,
    source,
    rawFind,
    input,
    decorations,
    deltaDecorations,
    teardown,
    onHighlights,
    search(term: string, options?: Partial<typeof state>, scope?: Range) {
      Object.assign(state, { searchString: term }, options)
      scopes = scope ? [scope] : null
      model.research(false)
      return hits.map(({ range }) => range.startColumn - 1)
    },
    reveal(index: number) {
      state.currentMatch = hits[index]?.range
      notify()
      return state.currentMatch
    },
    close() {
      state.isRevealed = false
      notify()
    },
  }
}

describe('使用 Monaco 原生查找搜索请求', () => {
  it('同版本复用扫描和解码结果，编辑后重建缓存', async () => {
    const find = await setupFind({ text: '{{hexd(4142)}}' })
    const decode = vi.spyOn(binaryFuzztag, 'packetTextToRawBytes')
    try {
      expect(find.search('A')).toEqual([0])
      expect(find.search('AB')).toEqual([0])
      expect(find.source.getValue).toHaveBeenCalledOnce()
      expect(decode).toHaveBeenCalledOnce()
      find.source.getVersionId.mockReturnValue(2)
      find.source.getValue.mockReturnValue('{{hexd(4344)}}')
      expect(find.search('CD')).toEqual([0])
      expect(find.source.getValue).toHaveBeenCalledTimes(2)
      expect(decode).toHaveBeenCalledTimes(2)
    } finally {
      decode.mockRestore()
      find.teardown?.()
    }
  })

  it('原生结果列表同时计入明文和标签，标签只跳转到起点', async () => {
    const find = await setupFind()
    expect(find.input.placeholder).toBe(placeholder)
    expect(find.search('hello')).toEqual([0, base64Start, hexStart])
    expect(find.onHighlights).toHaveBeenLastCalledWith({
      version: 1,
      starts: new Set([base64Start, hexStart]),
    })
    expect(find.reveal(2)).toMatchObject({ startColumn: hexStart + 1, endColumn: hexStart + 1 })
    expect(find.search('SGVsbG8=')).toEqual([base64Start])
    expect(find.onHighlights).toHaveBeenLastCalledWith({
      version: 1,
      starts: new Set([base64Start]),
    })
    find.close()
    expect(find.onHighlights).toHaveBeenLastCalledWith(undefined)
    find.teardown?.()
    expect(find.input.placeholder).toBe('Find')
    expect(find.model._findMatches).toBe(find.rawFind)
  })

  it('支持 HEX 和原生大小写、正则、选区搜索', async () => {
    const find = await setupFind()
    expect(find.search('0x48 65 6c 6c 6f')).toEqual([base64Start, hexStart])
    expect(find.onHighlights).toHaveBeenLastCalledWith({
      version: 1,
      starts: new Set([base64Start, hexStart]),
    })
    expect(find.search('0x10')).toEqual([])
    expect(find.onHighlights).toHaveBeenLastCalledWith(undefined)
    expect(find.search('h.llo', { isRegex: true, matchCase: true })).toEqual([])
    expect(find.search('h.llo', { matchCase: false }, range(base64Start, hexStart))).toEqual([base64Start])
    expect(find.onHighlights).toHaveBeenLastCalledWith({
      version: 1,
      starts: new Set([base64Start]),
    })
  })

  it('替换和全选只针对真实源码，解码命中不会写回请求', async () => {
    const find = await setupFind()
    expect(find.search('0x48 65')).toEqual([base64Start, hexStart])
    expect(find.onHighlights).toHaveBeenLastCalledWith({
      version: 1,
      starts: new Set([base64Start, hexStart]),
    })
    find.model.selectAllMatches()
    expect(find.rawFind).toHaveBeenCalledTimes(1)
    expect(find.search('hello')).toEqual([0, base64Start, hexStart])
    find.model.selectAllMatches()
    expect(find.rawFind.mock.results.at(-1)?.value).toEqual([
      { range: expect.objectContaining({ startColumn: 1 }), matches: null },
    ])
    expect(find.search('hello', { isReplaceRevealed: true })).toEqual([0])
    expect(find.onHighlights).toHaveBeenLastCalledWith(undefined)
  })

  it('第 501 个标签的解码命中保留原生选区', async () => {
    const prefix = '{{hexd(41)}}'.repeat(500)
    const text = prefix + '{{hexd(4869)}}'
    const find = await setupFind({ text })
    expect(find.search('Hi')).toEqual([prefix.length])
    expect(find.reveal(0)?.endColumn).toBe(text.length + 1)
    find.teardown?.()
  })

  it('零宽标签匹配不绘制查找色条', async () => {
    const find = await setupFind({ trackDecorations: true })
    expect(find.search('hello')).toEqual([0, base64Start, hexStart])
    expect(find.deltaDecorations).toHaveBeenCalledTimes(1)
    const [, created] = find.deltaDecorations.mock.calls[0]
    expect(created).toEqual([
      expect.objectContaining({ options: expect.objectContaining({ showIfCollapsed: false }) }),
      expect.objectContaining({ options: expect.objectContaining({ showIfCollapsed: false }) }),
    ])
    expect(created.every((item) => item.options.className === undefined)).toBe(true)

    find.decorations.setCurrentFindMatch(range(base64Start, base64Start))
    expect(find.deltaDecorations).toHaveBeenCalledTimes(1)
    find.teardown?.()
  })
})
