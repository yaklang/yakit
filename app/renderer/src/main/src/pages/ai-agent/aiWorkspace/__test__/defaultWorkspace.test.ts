import { describe, expect, it } from 'vitest'
import { resolveWorkspaceGroupKey } from '../defaultWorkspace'

describe('resolveWorkspaceGroupKey', () => {
  const names = { '8': 'default', '11': '项目' }

  it('未绑定和默认空间 ID 都归到默认空间', () => {
    expect(resolveWorkspaceGroupKey(undefined, names)).toBe('8')
    expect(resolveWorkspaceGroupKey(null, names)).toBe('8')
    expect(resolveWorkspaceGroupKey('', names)).toBe('8')
    expect(resolveWorkspaceGroupKey(0, names)).toBe('8')
    expect(resolveWorkspaceGroupKey(8, names)).toBe('8')
  })

  it('其它工作空间用自己的 ID', () => {
    expect(resolveWorkspaceGroupKey(11, names)).toBe('11')
    expect(resolveWorkspaceGroupKey('11', names)).toBe('11')
  })

  it('名字还没加载时，未绑定归到 default', () => {
    expect(resolveWorkspaceGroupKey(0)).toBe('default')
    expect(resolveWorkspaceGroupKey(11)).toBe('11')
  })
})
