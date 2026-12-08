import { describe, expect, it, vi } from 'vitest'
import { attachDiffTextHighlight, getDiffLineHeight } from '../diffTextHighlight'

interface CharChange {
  originalStartLineNumber: number
  originalStartColumn: number
  originalEndLineNumber: number
  originalEndColumn: number
  modifiedStartLineNumber: number
  modifiedStartColumn: number
  modifiedEndLineNumber: number
  modifiedEndColumn: number
}

interface LineChange {
  originalStartLineNumber: number
  originalEndLineNumber: number
  modifiedStartLineNumber: number
  modifiedEndLineNumber: number
  charChanges?: CharChange[]
}

const createLineChange = (patch: Partial<LineChange>): LineChange => ({
  originalStartLineNumber: 0,
  originalEndLineNumber: 0,
  modifiedStartLineNumber: 0,
  modifiedEndLineNumber: 0,
  ...patch,
})

const createFakeEditor = (lineMaxColumn = 10) => {
  const model = { getLineMaxColumn: vi.fn(() => lineMaxColumn) }
  return {
    getModel: vi.fn(() => model),
    deltaDecorations: vi.fn((_oldIds: string[], decos: unknown[]) => decos.map((_, idx) => `d${idx}`)),
  }
}

const createFakeDiffEditor = (changes: LineChange[] | null) => {
  const originalEditor = createFakeEditor()
  const modifiedEditor = createFakeEditor()
  let update: (() => void) | undefined
  const diffEditor = {
    getOriginalEditor: () => originalEditor,
    getModifiedEditor: () => modifiedEditor,
    getLineChanges: vi.fn(() => changes),
    onDidUpdateDiff: vi.fn((listener: () => void) => {
      update = listener
      return { dispose: vi.fn() }
    }),
  }
  return {
    diffEditor: diffEditor as any,
    originalEditor,
    modifiedEditor,
    triggerUpdate: () => update?.(),
  }
}

describe('getDiffLineHeight', () => {
  it('按设计稿 12px 字号对应 22px 行高等比缩放', () => {
    expect(getDiffLineHeight(12)).toBe(22)
    expect(getDiffLineHeight(16)).toBe(29)
    expect(getDiffLineHeight(20)).toBe(37)
  })
})

describe('attachDiffTextHighlight', () => {
  it('整块删除时在原始编辑器整行标注删除字色', () => {
    const { diffEditor, originalEditor, modifiedEditor } = createFakeDiffEditor([
      createLineChange({ originalStartLineNumber: 2, originalEndLineNumber: 4 }),
    ])

    attachDiffTextHighlight(diffEditor)

    expect(originalEditor.deltaDecorations).toHaveBeenLastCalledWith(
      [],
      [
        {
          range: { startLineNumber: 2, startColumn: 1, endLineNumber: 4, endColumn: 10 },
          options: { inlineClassName: 'compare-text-delete' },
        },
      ],
    )
    expect(modifiedEditor.deltaDecorations).toHaveBeenLastCalledWith([], [])
  })

  it('整块新增时在修改编辑器整行标注新增字色', () => {
    const { diffEditor, originalEditor, modifiedEditor } = createFakeDiffEditor([
      createLineChange({ modifiedStartLineNumber: 3, modifiedEndLineNumber: 5 }),
    ])

    attachDiffTextHighlight(diffEditor)

    expect(originalEditor.deltaDecorations).toHaveBeenLastCalledWith([], [])
    expect(modifiedEditor.deltaDecorations).toHaveBeenLastCalledWith(
      [],
      [
        {
          range: { startLineNumber: 3, startColumn: 1, endLineNumber: 5, endColumn: 10 },
          options: { inlineClassName: 'compare-text-insert' },
        },
      ],
    )
  })

  it('行内差异按字符范围分别标注删除与新增字色', () => {
    const { diffEditor, originalEditor, modifiedEditor } = createFakeDiffEditor([
      createLineChange({
        originalStartLineNumber: 1,
        originalEndLineNumber: 1,
        modifiedStartLineNumber: 1,
        modifiedEndLineNumber: 1,
        charChanges: [
          {
            originalStartLineNumber: 1,
            originalStartColumn: 3,
            originalEndLineNumber: 1,
            originalEndColumn: 5,
            modifiedStartLineNumber: 1,
            modifiedStartColumn: 3,
            modifiedEndLineNumber: 1,
            modifiedEndColumn: 7,
          },
        ],
      }),
    ])

    attachDiffTextHighlight(diffEditor)

    expect(originalEditor.deltaDecorations).toHaveBeenLastCalledWith(
      [],
      [
        {
          range: { startLineNumber: 1, startColumn: 3, endLineNumber: 1, endColumn: 5 },
          options: { inlineClassName: 'compare-text-delete' },
        },
      ],
    )
    expect(modifiedEditor.deltaDecorations).toHaveBeenLastCalledWith(
      [],
      [
        {
          range: { startLineNumber: 1, startColumn: 3, endLineNumber: 1, endColumn: 7 },
          options: { inlineClassName: 'compare-text-insert' },
        },
      ],
    )
  })

  it('字符区间为空的一侧不产生装饰', () => {
    const { diffEditor, originalEditor, modifiedEditor } = createFakeDiffEditor([
      createLineChange({
        originalStartLineNumber: 1,
        originalEndLineNumber: 1,
        modifiedStartLineNumber: 1,
        modifiedEndLineNumber: 1,
        charChanges: [
          {
            originalStartLineNumber: 1,
            originalStartColumn: 3,
            originalEndLineNumber: 1,
            originalEndColumn: 3,
            modifiedStartLineNumber: 1,
            modifiedStartColumn: 3,
            modifiedEndLineNumber: 1,
            modifiedEndColumn: 6,
          },
        ],
      }),
    ])

    attachDiffTextHighlight(diffEditor)

    expect(originalEditor.deltaDecorations).toHaveBeenLastCalledWith([], [])
    expect(modifiedEditor.deltaDecorations).toHaveBeenLastCalledWith(
      [],
      [
        {
          range: { startLineNumber: 1, startColumn: 3, endLineNumber: 1, endColumn: 6 },
          options: { inlineClassName: 'compare-text-insert' },
        },
      ],
    )
  })

  it('差异清空后以上一次的装饰 id 移除高亮', () => {
    const changes: LineChange[] = [createLineChange({ originalStartLineNumber: 2, originalEndLineNumber: 2 })]
    const { diffEditor, originalEditor, modifiedEditor, triggerUpdate } = createFakeDiffEditor(changes)

    attachDiffTextHighlight(diffEditor)
    expect(originalEditor.deltaDecorations).toHaveBeenLastCalledWith([], [expect.anything()])

    changes.length = 0
    triggerUpdate()

    expect(originalEditor.deltaDecorations).toHaveBeenLastCalledWith(['d0'], [])
    expect(modifiedEditor.deltaDecorations).toHaveBeenLastCalledWith([], [])
  })

  it('无差异结果时按空数组处理', () => {
    const { diffEditor, originalEditor } = createFakeDiffEditor(null)

    expect(() => attachDiffTextHighlight(diffEditor)).not.toThrow()

    expect(originalEditor.deltaDecorations).toHaveBeenCalledWith([], [])
  })
})
