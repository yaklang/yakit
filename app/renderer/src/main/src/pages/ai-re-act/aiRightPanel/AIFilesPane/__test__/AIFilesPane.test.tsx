import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import { compileReactModule } from '@/utils/__test__/helpers/compileReactModule'
import type * as AIFilesPaneModule from '../AIFilesPane'
import type { FileTreeSystemListWrapperProps } from '@/pages/ai-agent/components/aiFileSystemList/type'
import type { FileNodeProps } from '@/pages/yakRunner/FileTree/FileTreeType'

const { lastProps, openPreview, emit } = vi.hoisted(() => ({
  lastProps: { current: undefined as FileTreeSystemListWrapperProps | undefined },
  openPreview: vi.fn(),
  emit: vi.fn(),
}))

const store = createStore(() => ({
  grpcFolders: [
    { path: 'artifacts', isFolder: true },
    { path: 'report.txt', isFolder: false },
  ],
  draftMaterialsUpdate: 0,
}))
const rawData = { draftMaterials: { files: [{ path: 'report.txt' }] } }

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string) => (key === 'FileTreeSystem.aiArtifacts' ? 'AI Artifacts' : key),
  }),
}))
vi.mock('../../../hooks/useCurrentDataBySession', () => ({
  useCurrentStore: () => store,
  useCurrentRawData: () => rawData,
}))
vi.mock('../../../hooks/useCurrentSessionId', () => ({
  default: () => 'session-1',
}))
vi.mock('@/utils/eventBus/eventBus', () => ({
  default: { emit, on: vi.fn(), off: vi.fn() },
}))
vi.mock('@/pages/ai-agent/aiChatWelcome/FileTreeList/sidebarFilePreview', () => ({
  openSidebarFilePreview: (...args: unknown[]) => openPreview(...args),
}))
vi.mock('@/pages/ai-agent/components/aiFileSystemList/FileTreeSystemListWrapper/FileTreeSystemListWrapper', () => ({
  default: (props: FileTreeSystemListWrapperProps) => {
    lastProps.current = props
    return (
      <div>
        <span>{props.title}</span>
        <button
          type="button"
          onClick={() =>
            props.setSelected({
              parent: null,
              name: 'report.txt',
              path: 'report.txt',
              isFolder: false,
              icon: '',
              depth: 0,
            } as FileNodeProps)
          }
        >
          select-file
        </button>
        <button
          type="button"
          onClick={() =>
            props.setSelected({
              parent: null,
              name: 'artifacts',
              path: 'artifacts',
              isFolder: true,
              icon: '',
              depth: 0,
            } as FileNodeProps)
          }
        >
          select-folder
        </button>
        <button type="button" onClick={() => props.onRemoveAddedFile?.('report.txt')}>
          remove-file
        </button>
      </div>
    )
  },
}))
vi.mock('../AIFilesPane.module.scss', () => ({
  default: { pane: 'pane' },
}))

const { AIFilesPane } = await compileReactModule<typeof AIFilesPaneModule>(import.meta.url, '../AIFilesPane.tsx')

describe('AIFilesPane', () => {
  it('按旧 AI Artifacts 用法渲染会话产物树', () => {
    render(<AIFilesPane />)
    expect(screen.getByTestId('ai-files-pane')).toBeInTheDocument()
    expect(screen.getByText('AI Artifacts')).toBeInTheDocument()
    expect(lastProps.current).toMatchObject({
      variant: 'sidebar',
      isOpen: false,
      showTitleActions: false,
      fillHeight: false,
      addedFilePaths: ['report.txt'],
      path: [
        { path: 'artifacts', isFolder: true },
        { path: 'report.txt', isFolder: false },
      ],
    })
  })

  it('选中文件时打开预览，选中目录不打开，并可移除已添加文件', () => {
    render(<AIFilesPane />)
    fireEvent.click(screen.getByText('select-file'))
    expect(openPreview).toHaveBeenCalledWith('report.txt')
    openPreview.mockClear()
    fireEvent.click(screen.getByText('select-folder'))
    expect(openPreview).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('remove-file'))
    expect(emit).toHaveBeenCalledWith(
      'removeAIFileMaterial',
      JSON.stringify({ sessionId: 'session-1', path: 'report.txt' }),
    )
  })
})
