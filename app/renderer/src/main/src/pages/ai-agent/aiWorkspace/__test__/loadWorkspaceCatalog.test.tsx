import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RemoteAIAgentGV } from '@/enums/aiAgent'
import { alignCurrentWorkspace } from '../alignCurrentWorkspace'
import { getCurrentWorkspace, getWorkspaceNames, setCurrentWorkspace, setWorkspaceNames } from '../currentWorkspace'
import { resetWorkspaceCatalogLoadState, useEnsureWorkspaceCatalog } from '../loadWorkspaceCatalog'

const kv = vi.hoisted(() => ({
  getRemoteValue: vi.fn(async (_key: string) => ''),
  setRemoteValue: vi.fn(),
}))
const queryAIWorkSpace = vi.hoisted(() => vi.fn())

vi.mock('@/utils/kv', () => ({
  getRemoteValue: (key: string) => kv.getRemoteValue(key),
  setRemoteValue: (key: string, value: string) => kv.setRemoteValue(key, value),
}))
vi.mock('@/pages/ai-agent/grpc', () => ({
  grpcQueryAIWorkSpace: (...args: unknown[]) => queryAIWorkSpace(...args),
}))

const catalogResponse = {
  Total: 2,
  Data: [
    { Id: 1, Name: 'default', Directories: ['/a'] },
    { Id: 2, Name: 'space-b', Directories: ['/b'] },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  resetWorkspaceCatalogLoadState()
  setWorkspaceNames([])
  setCurrentWorkspace(undefined)
  alignCurrentWorkspace(undefined)
  setCurrentWorkspace(undefined)
  kv.getRemoteValue.mockResolvedValue('')
  kv.setRemoteValue.mockClear()
  queryAIWorkSpace.mockResolvedValue(catalogResponse)
})

describe('useEnsureWorkspaceCatalog', () => {
  it('没有当前空间时恢复上次保存的工作空间', async () => {
    kv.getRemoteValue.mockResolvedValue('2')
    renderHook(() => useEnsureWorkspaceCatalog())
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/b'] }))
    expect(getWorkspaceNames()).toEqual({ '0': '', '1': 'default', '2': 'space-b' })
    expect(kv.getRemoteValue).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentSelectedWorkSpace)
    expect(kv.setRemoteValue).not.toHaveBeenCalled()
    expect(queryAIWorkSpace).toHaveBeenCalled()
  })

  it('目录已发布仍在等偏好时，打开会话后不再切回保存的空间', async () => {
    let resolvePreferred: (value: string) => void = () => {}
    kv.getRemoteValue.mockReturnValue(
      new Promise((resolve) => {
        resolvePreferred = resolve
      }),
    )
    renderHook(() => useEnsureWorkspaceCatalog())
    await waitFor(() => expect(getWorkspaceNames()).toEqual({ '0': '', '1': 'default', '2': 'space-b' }))
    expect(getCurrentWorkspace()).toBeUndefined()
    alignCurrentWorkspace(2)
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/b'] })
    resolvePreferred('1')
    await waitFor(() => expect(kv.getRemoteValue).toHaveBeenCalled())
    expect(getCurrentWorkspace()).toMatchObject({ id: '2', directories: ['/b'] })
  })

  it('偏好读取失败时显示未绑定入口但不写回保存值', async () => {
    kv.getRemoteValue.mockRejectedValue(new Error('kv down'))
    renderHook(() => useEnsureWorkspaceCatalog())
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '0', name: '' }))
    expect(kv.setRemoteValue).not.toHaveBeenCalled()
  })

  it('偏好读取失败后重新打开聊天页会重试并恢复保存值', async () => {
    queryAIWorkSpace.mockResolvedValue({
      Total: 2,
      Data: [
        { Id: 1, Name: 'default', Directories: ['/a'] },
        { Id: 9, Name: '新空间', Directories: ['/c'] },
      ],
    })
    kv.getRemoteValue.mockRejectedValueOnce(new Error('kv down'))
    const first = renderHook(() => useEnsureWorkspaceCatalog())
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '0', name: '' }))
    expect(kv.setRemoteValue).not.toHaveBeenCalled()
    kv.getRemoteValue.mockResolvedValue('9')
    first.unmount()
    renderHook(() => useEnsureWorkspaceCatalog())
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '9', directories: ['/c'] }))
    expect(queryAIWorkSpace).toHaveBeenCalledTimes(2)
    expect(kv.getRemoteValue).toHaveBeenCalledTimes(2)
    expect(kv.setRemoteValue).not.toHaveBeenCalled()
  })

  it('没有保存值时选中未绑定入口', async () => {
    renderHook(() => useEnsureWorkspaceCatalog())
    await waitFor(() => expect(getCurrentWorkspace()).toMatchObject({ id: '0', name: '', directories: [] }))
    expect(getWorkspaceNames()).toEqual({ '0': '', '1': 'default', '2': 'space-b' })
    expect(kv.setRemoteValue).toHaveBeenCalledWith(RemoteAIAgentGV.AIAgentSelectedWorkSpace, '0')
  })
})
