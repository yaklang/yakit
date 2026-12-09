import type * as monacoEditor from 'monaco-editor/esm/vs/editor/editor.api'

/** 设计稿 12px 字号对应 22px 行高，行高按此比例随字号缩放，避免大字号下行距被压缩 */
const DESIGN_FONT_SIZE = 12
const DESIGN_LINE_HEIGHT = 22

export const getDiffLineHeight = (fontSize: number) => Math.round((fontSize * DESIGN_LINE_HEIGHT) / DESIGN_FONT_SIZE)

/** 同步差异字符与整块增删行的强调字色（对齐设计稿 red/100、green/100） */
export const attachDiffTextHighlight = (diffEditor: monacoEditor.editor.IStandaloneDiffEditor) => {
  const sides = [
    [diffEditor.getOriginalEditor(), 'original', 'modified', 'compare-text-delete'],
    [diffEditor.getModifiedEditor(), 'modified', 'original', 'compare-text-insert'],
  ] as const
  let ids: string[][] = [[], []]
  const update = () => {
    const changes = diffEditor.getLineChanges() ?? []
    ids = sides.map(([editor, cur, other, inlineClassName], idx) => {
      const decos: monacoEditor.editor.IModelDeltaDecoration[] = []
      const push = (sL: number, sC: number, eL: number, eC: number) => {
        if (sL > 0 && (sL < eL || sC < eC)) {
          decos.push({
            range: { startLineNumber: sL, startColumn: sC, endLineNumber: eL, endColumn: eC },
            options: { inlineClassName },
          })
        }
      }
      for (const c of changes) {
        if (c[`${other}EndLineNumber`] === 0) {
          const eL = c[`${cur}EndLineNumber`]
          push(c[`${cur}StartLineNumber`], 1, eL, editor.getModel()?.getLineMaxColumn(eL) ?? 1)
        } else {
          for (const ch of c.charChanges ?? []) {
            push(ch[`${cur}StartLineNumber`], ch[`${cur}StartColumn`], ch[`${cur}EndLineNumber`], ch[`${cur}EndColumn`])
          }
        }
      }
      return editor.deltaDecorations(ids[idx], decos)
    })
  }
  diffEditor.onDidUpdateDiff(update)
  update()
}
