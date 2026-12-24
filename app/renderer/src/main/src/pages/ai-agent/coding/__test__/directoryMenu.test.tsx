import { ipcRendererMock } from '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { AISession } from '../../type/aiChat'
import { codingDirectories } from '../directories'
import { useDirectoryMenu, useSessionDirectoryMenu } from '../directoryMenu'

vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn() }))
const targets = [
  { id: 'idea', name: 'IntelliJ IDEA' },
  { id: 'files', name: 'Finder' },
]
const setting = {
  AgentMode: 'coding',
  CodingWorkspaceID: '11',
  CodingWorktreeID: 'uuid',
  CodingSourceRoots: ['/src/yaklang', '/src/yakit'],
  CodingWorkspaceRoots: ['/trees/uuid', '/src/yakit'],
}
afterEach(() => {
  cleanup()
  ipcRendererMock.invoke.mockReset()
})

it('展示工作树和原目录，保留附加目录，不改变会话执行根路径', () => {
  expect(codingDirectories(setting)).toEqual([
    { path: '/trees/uuid', name: 'yaklang', kind: 'worktree' },
    { path: '/src/yaklang', name: 'yaklang', kind: 'source' },
    { path: '/src/yakit', name: 'yakit' },
  ])
  expect(setting.CodingWorkspaceRoots).toEqual(['/trees/uuid', '/src/yakit'])
  const roots = ['C:\\My Projects\\main', 'D:\\back']
  expect(codingDirectories({ CodingWorkspaceRoots: roots, CodingSourceRoots: roots }).map((x) => x.name)).toEqual([
    'main',
    'back',
  ])
})

it('从菜单选择源目录或工作树时只传递对应的真实路径和应用 ID', async () => {
  ipcRendererMock.invoke.mockResolvedValue(targets)
  const { result } = renderHook(() => useDirectoryMenu(setting, true))
  await waitFor(() => expect(result.current.item()?.children).toHaveLength(3))
  expect(result.current.item('/src/yaklang/child')?.children?.map((x) => 'label' in x && x.label)).toEqual([
    'IntelliJ IDEA',
    'Finder',
  ])
  result.current.open('open-directory:1:idea')
  expect(ipcRendererMock.invoke).toHaveBeenLastCalledWith('open-coding-directory', 'idea', '/src/yaklang')
  result.current.open('open-directory:0:files')
  expect(ipcRendererMock.invoke).toHaveBeenLastCalledWith('open-coding-directory', 'files', '/trees/uuid')
  result.current.open('open-directory:0:files', '/src/yaklang/child')
  expect(ipcRendererMock.invoke).toHaveBeenLastCalledWith('open-coding-directory', 'files', '/src/yaklang/child')
})

it('按所点历史会话找工作树，切换到安全会话后不挂载迟到的目录', async () => {
  let respond!: (value: unknown) => void
  const pending = new Promise((resolve) => {
    respond = resolve
  })
  ipcRendererMock.invoke.mockImplementation(async (channel) => (channel === 'ListAICodingSessions' ? pending : targets))
  const history = { SessionID: 'old', StartParams: { AgentMode: 'coding', CodingWorkspaceID: '11' } } as AISession
  const { result, rerender } = renderHook((item: AISession) => useSessionDirectoryMenu(item), { initialProps: history })
  expect(ipcRendererMock.invoke).toHaveBeenCalledWith('ListAICodingSessions', { WorkspaceID: '11' })
  rerender({ SessionID: 'security', StartParams: { AgentMode: 'security' } } as AISession)
  await act(async () =>
    respond({
      Data: [
        {
          SessionID: 'old',
          WorkspaceID: '11',
          WorktreeID: 'uuid',
          SourceRoots: setting.CodingSourceRoots,
          WorkspaceRoots: setting.CodingWorkspaceRoots,
        },
      ],
    }),
  )
  expect(result.current.item()).toBeUndefined()
  rerender(history)
  await waitFor(() => expect(result.current.paths).toEqual(['/trees/uuid', '/src/yaklang', '/src/yakit']))
})
