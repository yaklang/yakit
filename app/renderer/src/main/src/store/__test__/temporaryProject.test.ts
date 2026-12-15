const { ipcRendererMock } = vi.hoisted(() => {
  const ipcRendererMock = {
    invoke: vi.fn(),
  }
  ;(window as unknown as { require: (id: string) => unknown }).require = (id: string) => {
    if (id === 'electron') return { ipcRenderer: ipcRendererMock }
    return {}
  }
  return { ipcRendererMock }
})

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/utils/notification', () => ({ yakitFailed: vi.fn() }))
vi.mock('@/utils/kv', () => ({ setRemoteValue: vi.fn() }))
vi.mock('@/pages/softwareSettings/projectUtils', () => ({
  getEnvTypeByProjects: () => 'project',
}))

import { yakitFailed } from '@/utils/notification'
import { useTemporaryProjectStore } from '../temporaryProject'

describe('delTemporaryProject', () => {
  beforeEach(() => {
    useTemporaryProjectStore.setState({ temporaryProjectId: '' })
    ipcRendererMock.invoke.mockReset()
    vi.mocked(yakitFailed).mockClear()
  })

  it('没有临时项目时直接成功，不调用删除', async () => {
    await expect(useTemporaryProjectStore.getState().delTemporaryProject()).resolves.toBe(true)
    expect(ipcRendererMock.invoke).not.toHaveBeenCalled()
    expect(yakitFailed).not.toHaveBeenCalled()
  })

  it('删除成功后清空临时项目 id', async () => {
    useTemporaryProjectStore.setState({ temporaryProjectId: '7' })
    ipcRendererMock.invoke.mockResolvedValue(undefined)

    await expect(useTemporaryProjectStore.getState().delTemporaryProject()).resolves.toBe(true)

    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('DeleteProject', {
      Id: 7,
      IsDeleteLocal: true,
      Type: 'project',
    })
    expect(useTemporaryProjectStore.getState().temporaryProjectId).toBe('')
    expect(yakitFailed).not.toHaveBeenCalled()
  })

  it('临时项目已变更时拒绝旧请求的删除操作', async () => {
    useTemporaryProjectStore.setState({ temporaryProjectId: '8' })
    await expect(useTemporaryProjectStore.getState().delTemporaryProject({ expectedId: '7' })).resolves.toBe(false)
    expect(ipcRendererMock.invoke).not.toHaveBeenCalled()
    expect(useTemporaryProjectStore.getState().temporaryProjectId).toBe('8')
  })

  it('删除完成时保留期间创建的新临时项目 id', async () => {
    useTemporaryProjectStore.setState({ temporaryProjectId: '7' })
    ipcRendererMock.invoke.mockResolvedValue(undefined)
    const deleting = useTemporaryProjectStore.getState().delTemporaryProject({ expectedId: '7' })
    useTemporaryProjectStore.setState({ temporaryProjectId: '8' })
    await expect(deleting).resolves.toBe(true)
    expect(ipcRendererMock.invoke).toHaveBeenCalledWith('DeleteProject', expect.objectContaining({ Id: 7 }))
    expect(useTemporaryProjectStore.getState().temporaryProjectId).toBe('8')
  })

  it('删除失败时返回 false，保留临时项目 id，并提示错误', async () => {
    useTemporaryProjectStore.setState({ temporaryProjectId: '7' })
    ipcRendererMock.invoke.mockRejectedValue('gone')

    await expect(useTemporaryProjectStore.getState().delTemporaryProject()).resolves.toBe(false)

    expect(useTemporaryProjectStore.getState().temporaryProjectId).toBe('7')
    expect(yakitFailed).toHaveBeenCalledWith('gone')
  })

  it('silent 删除失败时不提示原始错误', async () => {
    useTemporaryProjectStore.setState({ temporaryProjectId: '7' })
    ipcRendererMock.invoke.mockRejectedValue('gone')

    await expect(useTemporaryProjectStore.getState().delTemporaryProject({ silent: true })).resolves.toBe(false)

    expect(useTemporaryProjectStore.getState().temporaryProjectId).toBe('7')
    expect(yakitFailed).not.toHaveBeenCalled()
  })
})
