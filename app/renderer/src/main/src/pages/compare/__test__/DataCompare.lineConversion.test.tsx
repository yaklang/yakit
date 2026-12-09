import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// 先注册 electron stub，DataCompare 模块顶层会 window.require('electron')
import '../../ai-re-act/hooks/__test__/setupElectron'

const mocks = vi.hoisted(() => {
  const fontSizeState = { fontSize: 12, listeners: new Set<() => void>() }
  return {
    fontSizeState,
    setFontSize: (fontSize: number) => {
      fontSizeState.fontSize = fontSize
      fontSizeState.listeners.forEach((listener) => listener())
    },
    createDiffEditor: vi.fn(),
    createModel: vi.fn(),
    updateOptions: vi.fn(),
  }
})

// 只测字号 → 换行的接线，用可控的外部 store 替换全局字号
vi.mock('@/store/editorFontSize', async () => {
  const React = await import('react')
  return {
    fontSizeOptions: [12, 13, 14, 15, 16, 17, 18, 19, 20],
    useEditorFontSize: () => ({
      fontSize: React.useSyncExternalStore(
        (onStoreChange) => {
          mocks.fontSizeState.listeners.add(onStoreChange)
          return () => mocks.fontSizeState.listeners.delete(onStoreChange)
        },
        () => mocks.fontSizeState.fontSize,
      ),
      initFontSize: async () => undefined,
      setFontSize: mocks.setFontSize,
    }),
  }
})

vi.mock('monaco-editor/esm/vs/editor/editor.api', () => ({
  editor: {
    createDiffEditor: mocks.createDiffEditor,
    createModel: mocks.createModel,
  },
}))
// 对比页只为注册语言副作用引入，测试里无需真正加载
vi.mock('@/utils/monacoSpec/yakEditor', () => ({}))
vi.mock('@/utils/monacoSpec/theme', () => ({ applyYakitMonacoTheme: vi.fn() }))
vi.mock('@/utils/randomUtil', () => ({ randomString: () => 'compare-token' }))
vi.mock('@/hook/useTheme', () => ({ useTheme: () => ({ theme: 'light' }) }))
vi.mock('@/store/httpFlow', () => ({
  useHttpFlowStore: () => ({ token: undefined, dataMap: new Map() }),
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: 'zh' }, i18nRefresh: vi.fn() }),
}))
vi.mock('@/components/yakitUI/YakitMenu/showByRightContext', () => ({ showByRightContext: vi.fn() }))
vi.mock('@yakit-libs/yakit-ui-icons/oldicon/LineConversionIcon', () => ({ LineConversionIcon: () => null }))
vi.mock('@yakit-libs/yakit-ui-icons/solid', () => ({ XSolid: () => null }))
vi.mock('@/components/AutoCard', () => ({
  AutoCard: ({ title, extra, children }: { title?: ReactNode; extra?: ReactNode; children?: ReactNode }) => (
    <div>
      {title}
      {extra}
      {children}
    </div>
  ),
}))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({ icon, children, onClick }: { icon?: ReactNode; children?: ReactNode; onClick?: () => void }) => (
    <button data-testid="line-conversion-toggle" onClick={onClick}>
      {icon}
      {children}
    </button>
  ),
}))

import { DataCompare } from '../DataCompare'

const createFakeCodeEditor = () => ({
  getModel: () => null,
  deltaDecorations: () => [],
  onContextMenu: () => ({ dispose: vi.fn() }),
})

const createFakeDiffEditor = () => ({
  getOriginalEditor: createFakeCodeEditor,
  getModifiedEditor: createFakeCodeEditor,
  getLineChanges: () => [],
  onDidUpdateDiff: () => ({ dispose: vi.fn() }),
  setModel: vi.fn(),
  updateOptions: mocks.updateOptions,
  dispose: vi.fn(),
})

describe('DataCompare 换行切换', () => {
  beforeEach(() => {
    mocks.fontSizeState.fontSize = 12
    mocks.fontSizeState.listeners.clear()
    mocks.createDiffEditor.mockReset()
    mocks.createDiffEditor.mockImplementation(() => createFakeDiffEditor())
    mocks.createModel.mockReset()
    mocks.createModel.mockImplementation(() => ({ onDidChangeContent: vi.fn(), getValue: () => '' }))
    mocks.updateOptions.mockReset()
  })

  afterEach(cleanup)

  it('调整字号后点击换行，仍按最新字号重建编辑器', () => {
    render(<DataCompare leftData={'a = 1'} rightData={'a = 2'} />)

    expect(mocks.createDiffEditor).toHaveBeenCalledTimes(1)
    expect(mocks.createDiffEditor.mock.calls[0][1]).toMatchObject({ fontSize: 12, lineHeight: 22 })

    act(() => mocks.setFontSize(20))
    expect(mocks.updateOptions).toHaveBeenLastCalledWith({ fontSize: 20, lineHeight: 37 })

    fireEvent.click(screen.getByTestId('line-conversion-toggle'))

    expect(mocks.createDiffEditor).toHaveBeenCalledTimes(2)
    expect(mocks.createDiffEditor.mock.calls[1][1]).toMatchObject({ fontSize: 20, lineHeight: 37, wordWrap: 'off' })
  })
})
