import fs from 'node:fs'
import ts from 'typescript'
import { describe, expect, it, vi } from 'vitest'

const source = ts.createSourceFile(
  'WebFuzzerPage.tsx',
  fs.readFileSync('app/renderer/src/main/src/pages/fuzzer/WebFuzzerPage/WebFuzzerPage.tsx', 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
)
let initializer = ''
const visit = (node: ts.Node) => {
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'onSetSequence') {
    initializer = node.initializer!.getText(source)
  }
  ts.forEachChild(node, visit)
}
visit(source)

const setup = (pageGroupId: string, selectGroupId: string) => {
  const bindings = {
    useMemoizedFn: (fn: unknown) => fn,
    props: { id: 'current-tab' },
    YakitRoute: { HTTPFuzzer: 'wf' },
    queryPagesDataById: () => ({ pageGroupId }),
    selectGroupId,
    setSelectGroupId: vi.fn(),
    getPagesDataByGroupId: vi.fn((route: string, id: string) =>
      id === pageGroupId ? [{ pageId: 'current-tab' }] : [],
    ),
    onAddGroup: vi.fn(),
    fuzzerSequenceList: [],
    addFuzzerSequenceList: vi.fn(),
    emiter: { emit: vi.fn() },
  }
  const js = ts.transpileModule(`return ${initializer}`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText
  return { ...bindings, enter: new Function(...Object.keys(bindings), js)(...Object.values(bindings)) }
}

describe('Web Fuzzer sequence entry after switching tabs', () => {
  it.each(['sequence', 'concurrency'])(
    'uses the current member group before idle selection catches up (%s)',
    (type) => {
      const ctx = setup('actual-group', 'previous-group')
      ctx.enter(type)
      expect(ctx.onAddGroup).not.toHaveBeenCalled()
      expect(ctx.setSelectGroupId).toHaveBeenCalledExactlyOnceWith('wf', 'actual-group')
      expect(ctx.addFuzzerSequenceList).toHaveBeenCalledExactlyOnceWith({ groupId: 'actual-group' })
      expect(ctx.emiter.emit).toHaveBeenCalledExactlyOnceWith(
        'sendSwitchSequenceToMainOperatorContent',
        JSON.stringify({ type }),
      )
    },
  )

  it('creates a group for a root tab even while another group is still globally selected', () => {
    const ctx = setup('0', 'previous-group')
    ctx.enter('sequence')
    expect(ctx.onAddGroup).toHaveBeenCalledExactlyOnceWith({ pageId: 'current-tab', type: 'sequence' })
    expect(ctx.setSelectGroupId).not.toHaveBeenCalled()
    expect(ctx.addFuzzerSequenceList).not.toHaveBeenCalled()
  })
})
