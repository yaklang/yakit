import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import AIWorkspace from '../AIWorkspace'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('../../aiChatWelcome/AIChatWelcomeSideSetting', () => ({
  SideSettingButton: () => <button type="button">pin</button>,
}))
vi.mock('@/pages/yakRunner/SplitView/SplitView', () => ({
  SplitView: ({
    elements,
    defaultSizes,
  }: {
    elements: { element: ReactNode }[]
    defaultSizes?: (number | undefined)[]
  }) => (
    <div data-testid="workspace-split" data-default-sizes={JSON.stringify(defaultSizes)}>
      {elements.map((item, index) => (
        <div key={index}>{item.element}</div>
      ))}
    </div>
  ),
}))
vi.mock('../../aiChatWelcome/FileTreeDrop/FileTreeDrop', () => ({
  default: ({ children }: { children: (value: { setDragSource: () => void }) => ReactNode }) =>
    children({ setDragSource: vi.fn() }),
}))
vi.mock('../../components/aiFileSystemList/FileTreeSystemListWrapper/FileTreeSystemListWrapper', () => ({
  default: ({ title }: { title: string }) => <div>{title}</div>,
}))
vi.mock('../../components/aiFileSystemList/store/useCustomFolder', () => ({
  useCustomFolder: () => [],
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => ({}),
  useCurrentRawData: () => ({ draftMaterials: { files: [] } }),
}))
vi.mock('@/pages/ai-re-act/hooks/useCurrentSessionId', () => ({ default: () => 'session-1' }))
vi.mock('zustand', async (importOriginal) => {
  // zustand 导出庞大且此处整体 spread，模块类型无法用 import type 描述，显式豁免。
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  const actual = await importOriginal<typeof import('zustand')>()
  return { ...actual, useStore: () => 0 }
})
vi.mock('../SessionSpace/SessionSpace', () => ({
  default: () => <div>Session</div>,
}))

describe('AIWorkspace', () => {
  it('上半区直接渲染用户打开的文件夹，下半区为会话', () => {
    render(<AIWorkspace />)
    expect(screen.getByRole('button', { name: 'AIWorkspace.selectPlaceholder' })).toBeInTheDocument()
    expect(screen.getByText('FileTreeSystem.myOpenedFiles')).toBeInTheDocument()
    expect(screen.getByText('Session')).toBeInTheDocument()
    expect(screen.getByTestId('workspace-split')).toHaveAttribute('data-default-sizes', JSON.stringify([1, 3]))
  })
})
