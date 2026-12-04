import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileSearchFileItem } from '../../type'

const { mockSearch, mockCancel, mockNotify } = vi.hoisted(() => ({
  mockSearch: vi.fn(),
  mockCancel: vi.fn(),
  mockNotify: vi.fn(),
}))

vi.mock('@/utils/notification', () => ({ yakitNotify: mockNotify }))
vi.mock('@/i18n/i18n', () => ({
  default: { getFixedT: () => (key: string) => key, on: vi.fn(), off: vi.fn() },
}))
vi.mock('../../utils', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return {
    ...actual,
    grpcSearchFileContent: (...args: unknown[]) => mockSearch(...args),
    cancelGrpcSearchFileContent: (...args: unknown[]) => mockCancel(...args),
  }
})

import { useFileContentSearch } from '../useFileContentSearch'

const sampleItem = (name: string): FileSearchFileItem => ({
  path: `ai-output/${name}`,
  name,
  searchResult: {
    match_count: 1,
    results: [{ line: 1, text: 'hello', matches: [{ start_column: 1, end_column: 6 }] }],
  },
})

beforeEach(() => {
  mockSearch.mockReset()
  mockCancel.mockReset()
  mockNotify.mockReset()
})

describe('useFileContentSearch 竞态', () => {
  it.each(['shared-root', 'new-root'])('切换页签到 %s 时清空旧结果，按已提交的关键词只重搜一次', async (path) => {
    const tab = { routeKey: 'ai-agent', pageId: 'page', sessionId: 'first' }
    let finishSearch!: (items: FileSearchFileItem[]) => void
    mockSearch.mockResolvedValueOnce([sampleItem('first.txt')]).mockReturnValueOnce(
      new Promise<FileSearchFileItem[]>((resolve) => {
        finishSearch = resolve
      }),
    )
    const { result, rerender } = renderHook(({ currentTab, roots }) => useFileContentSearch({ roots, currentTab }), {
      initialProps: { currentTab: tab, roots: [{ path: 'shared-root' }] },
    })
    await act(async () => result.current.onSearch('Report'))
    expect(result.current.results[0]?.name).toBe('first.txt')

    act(() => result.current.setKeyword('Draft'))
    rerender({ currentTab: { ...tab, sessionId: 'second' }, roots: [{ path }] })
    expect(result.current.results).toEqual([])
    expect(result.current.loading).toBe(true)
    expect(mockSearch).toHaveBeenCalledTimes(2)
    expect(mockSearch).toHaveBeenLastCalledWith(expect.objectContaining({ path, keyword: 'Report' }))
    await act(async () => finishSearch([sampleItem('second.txt')]))
    expect(result.current.results[0]?.name).toBe('second.txt')
  })

  it('切换会话时旧路径仍在解析，解析完成后只向新会话发起搜索', async () => {
    let finishOldRoots!: (roots: { path: string }[]) => void
    const oldRoots = new Promise<{ path: string }[]>((resolve) => {
      finishOldRoots = resolve
    })
    const resolveRoots = vi
      .fn()
      .mockReturnValueOnce(oldRoots)
      .mockResolvedValue([{ path: 'new-root' }])
    mockSearch.mockResolvedValue([sampleItem('new.txt')])
    const { result, rerender } = renderHook(
      (currentTab) => useFileContentSearch({ roots: [], resolveRoots, currentTab }),
      { initialProps: { routeKey: 'ai-agent', pageId: 'page', sessionId: 'first' } },
    )
    act(() => result.current.onSearch('Report'))
    rerender({ routeKey: 'ai-agent', pageId: 'page', sessionId: 'second' })
    await waitFor(() => expect(result.current.results[0]?.name).toBe('new.txt'))
    await act(async () => finishOldRoots([{ path: 'old-root' }]))
    expect(mockSearch).toHaveBeenCalledTimes(1)
    expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ path: 'new-root', keyword: 'Report' }))
    expect(result.current.results[0]?.name).toBe('new.txt')
  })

  it('空搜作废进行中请求：延迟响应不得写回旧结果，且 loading 复位', async () => {
    let resolveFirst!: (value: FileSearchFileItem[]) => void
    mockSearch.mockImplementationOnce(
      () =>
        new Promise<FileSearchFileItem[]>((resolve) => {
          resolveFirst = resolve
        }),
    )

    const { result } = renderHook(() => useFileContentSearch({ roots: [{ path: 'ai-output' }] }))
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    expect(result.current.loading).toBe(true)

    act(() => result.current.onSearch(''))
    expect(result.current.results).toEqual([])
    expect(result.current.loading).toBe(false)
    expect(result.current.searched).toBe(false)

    await act(async () => {
      resolveFirst([sampleItem('stale.txt')])
    })
    expect(result.current.results).toEqual([])
    expect(result.current.loading).toBe(false)
  })

  it('roots 变化时取消进行中请求，旧结果不写回', async () => {
    let resolveFirst!: (value: FileSearchFileItem[]) => void
    mockSearch.mockImplementationOnce(
      () =>
        new Promise<FileSearchFileItem[]>((resolve) => {
          resolveFirst = resolve
        }),
    )
    mockSearch.mockResolvedValueOnce([sampleItem('new.txt')])

    const { result, rerender } = renderHook(({ roots }) => useFileContentSearch({ roots }), {
      initialProps: { roots: [{ path: 'ai-output' }] },
    })
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    expect(result.current.loading).toBe(true)

    await act(async () => {
      rerender({ roots: [{ path: 'other-root' }] })
    })
    await waitFor(() => expect(mockSearch).toHaveBeenCalledTimes(2))

    await act(async () => {
      resolveFirst([sampleItem('stale.txt')])
    })
    await waitFor(() => {
      expect(result.current.results).toHaveLength(1)
      expect(result.current.results[0].name).toBe('new.txt')
    })
  })

  it('Enter 后 roots 变化自动按新范围重搜', async () => {
    mockSearch.mockResolvedValueOnce([sampleItem('old.txt')])
    mockSearch.mockResolvedValueOnce([sampleItem('new-session.txt')])

    const { result, rerender } = renderHook(({ roots }) => useFileContentSearch({ roots }), {
      initialProps: { roots: [{ path: 'ai-output' }] },
    })
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    await waitFor(() => {
      expect(result.current.results).toHaveLength(1)
      expect(result.current.results[0].name).toBe('old.txt')
    })

    await act(async () => {
      rerender({ roots: [{ path: 'new-ai-root' }] })
    })
    await waitFor(() => {
      expect(mockSearch).toHaveBeenCalledTimes(2)
      expect(result.current.results).toHaveLength(1)
      expect(result.current.results[0].name).toBe('new-session.txt')
    })
  })

  it('挂载 roots 为空时 Enter 得空结果；首次变为有值只初始化、不自动重搜', async () => {
    const { result, rerender } = renderHook(({ roots }) => useFileContentSearch({ roots }), {
      initialProps: { roots: [] as { path: string }[] },
    })
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    expect(result.current.searched).toBe(true)
    expect(result.current.results).toEqual([])
    expect(mockSearch).not.toHaveBeenCalled()

    await act(async () => {
      rerender({ roots: [{ path: 'ai-output' }] })
    })
    expect(mockSearch).not.toHaveBeenCalled()
    expect(result.current.results).toEqual([])
    expect(result.current.searched).toBe(true)
  })

  it('resolveRoots 优先于静态 roots，Enter 时用解析结果搜索', async () => {
    mockSearch.mockResolvedValue([sampleItem('resolved.txt')])
    const resolveRoots = vi.fn(async () => [{ path: 'resolved-root' }])
    const { result } = renderHook(() => useFileContentSearch({ roots: [{ path: 'stale-root' }], resolveRoots }))
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.results[0].name).toBe('resolved.txt')
    })
    expect(resolveRoots).toHaveBeenCalled()
    expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ path: 'resolved-root', keyword: 'hello' }))
  })

  it('切换搜索类型后按新模式自动重搜', async () => {
    mockSearch.mockResolvedValue([sampleItem('demo.txt')])
    const { result } = renderHook(() => useFileContentSearch({ roots: [{ path: 'ai-output' }] }))
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    await waitFor(() => {
      expect(result.current.results).toHaveLength(1)
    })
    expect(mockSearch).toHaveBeenCalledTimes(1)
    expect(mockSearch).toHaveBeenLastCalledWith(expect.objectContaining({ regex: false }))

    act(() => result.current.setSearchType('regexp' as never))
    await waitFor(() => {
      expect(mockSearch).toHaveBeenCalledTimes(2)
      expect(mockSearch).toHaveBeenLastCalledWith(expect.objectContaining({ regex: true, keyword: 'hello' }))
    })
    expect(result.current.searched).toBe(true)
  })

  it('关键字保留首尾空白，不 trim', async () => {
    mockSearch.mockResolvedValue([])
    const { result } = renderHook(() => useFileContentSearch({ roots: [{ path: 'ai-output' }] }))
    act(() => result.current.onSearch('foo '))
    await waitFor(() => expect(mockSearch).toHaveBeenCalled())
    expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ keyword: 'foo ', regex: false }))

    mockSearch.mockClear()
    act(() => result.current.onSearch('  bar'))
    await waitFor(() => expect(mockSearch).toHaveBeenCalled())
    expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ keyword: '  bar', regex: false }))
  })

  it('关键字纯空白可搜索', async () => {
    mockSearch.mockResolvedValue([])
    const { result } = renderHook(() => useFileContentSearch({ roots: [{ path: 'ai-output' }] }))
    act(() => result.current.onSearch('   '))
    await waitFor(() => expect(mockSearch).toHaveBeenCalled())
    expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ keyword: '   ', regex: false }))
    expect(result.current.searched).toBe(true)
  })

  it('正则保留首尾空白与空分支语义，不 trim', async () => {
    mockSearch.mockResolvedValue([])
    const { result } = renderHook(() => useFileContentSearch({ roots: [{ path: 'ai-output' }] }))
    act(() => result.current.setSearchType('regexp' as never))
    act(() => result.current.onSearch('foo| '))
    await waitFor(() => expect(mockSearch).toHaveBeenCalled())
    expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ keyword: 'foo| ', regex: true }))

    mockSearch.mockClear()
    act(() => result.current.onSearch('  '))
    await waitFor(() => expect(mockSearch).toHaveBeenCalled())
    expect(mockSearch).toHaveBeenCalledWith(expect.objectContaining({ keyword: '  ', regex: true }))
  })

  it('空字符串仍视为空输入，不发起搜索', () => {
    const { result } = renderHook(() => useFileContentSearch({ roots: [{ path: 'ai-output' }] }))
    act(() => result.current.onSearch(''))
    expect(mockSearch).not.toHaveBeenCalled()
    expect(result.current.searched).toBe(false)
  })

  it('正常搜索成功仍写回最新结果', async () => {
    mockSearch.mockResolvedValue([sampleItem('demo.txt')])
    const { result } = renderHook(() => useFileContentSearch({ roots: [{ path: 'ai-output' }] }))
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.results).toHaveLength(1)
      expect(result.current.results[0].name).toBe('demo.txt')
    })
    expect(mockNotify).not.toHaveBeenCalled()
  })

  it('部分根成功时仍提示失败根错误，并保留成功结果', async () => {
    mockSearch.mockResolvedValueOnce([sampleItem('ok.txt')]).mockRejectedValueOnce(new Error('permission denied'))
    const { result } = renderHook(() =>
      useFileContentSearch({
        roots: [{ path: 'ai-output' }, { path: 'opened-file.txt' }],
      }),
    )
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.results).toHaveLength(1)
      expect(result.current.results[0].name).toBe('ok.txt')
    })
    expect(mockNotify).toHaveBeenCalledWith('error', 'FileTreeSearch.searchFailed: permission denied')
  })

  it('取消搜索：作废进行中请求并停止 loading，延迟响应不得写回', async () => {
    let resolveFirst!: (value: FileSearchFileItem[]) => void
    mockSearch.mockImplementationOnce(
      (args: { token?: string }) =>
        new Promise<FileSearchFileItem[]>((resolve) => {
          resolveFirst = resolve
          expect(args.token).toBeTruthy()
        }),
    )

    const { result } = renderHook(() => useFileContentSearch({ roots: [{ path: 'ai-output' }] }))
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    expect(result.current.loading).toBe(true)

    act(() => result.current.onCancelSearch())
    expect(result.current.loading).toBe(false)
    expect(mockCancel).toHaveBeenCalled()

    await act(async () => {
      resolveFirst([sampleItem('stale.txt')])
    })
    expect(result.current.results).toEqual([])
    expect(result.current.loading).toBe(false)
    expect(mockNotify).not.toHaveBeenCalled()
  })

  it('卸载时取消进行中请求，延迟响应不得写回或通知', async () => {
    let resolveFirst!: (value: FileSearchFileItem[]) => void
    mockSearch.mockImplementationOnce(
      () =>
        new Promise<FileSearchFileItem[]>((resolve) => {
          resolveFirst = resolve
        }),
    )

    const { result, unmount } = renderHook(() => useFileContentSearch({ roots: [{ path: 'ai-output' }] }))
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    expect(result.current.loading).toBe(true)

    unmount()
    expect(mockCancel).toHaveBeenCalled()

    await act(async () => {
      resolveFirst([sampleItem('stale.txt')])
    })
    expect(mockNotify).not.toHaveBeenCalled()
  })

  it('onReset 清空关键字与结果，并作废进行中请求', async () => {
    let resolveFirst!: (value: FileSearchFileItem[]) => void
    mockSearch.mockImplementationOnce(
      () =>
        new Promise<FileSearchFileItem[]>((resolve) => {
          resolveFirst = resolve
        }),
    )

    const { result } = renderHook(() => useFileContentSearch({ roots: [{ path: 'ai-output' }] }))
    act(() => result.current.setKeyword('hello'))
    act(() => result.current.onSearch('hello'))
    expect(result.current.loading).toBe(true)

    act(() => result.current.onReset())
    expect(result.current.keyword).toBe('')
    expect(result.current.results).toEqual([])
    expect(result.current.searched).toBe(false)
    expect(result.current.loading).toBe(false)
    expect(mockCancel).toHaveBeenCalled()

    await act(async () => {
      resolveFirst([sampleItem('stale.txt')])
    })
    expect(result.current.results).toEqual([])
  })
})
