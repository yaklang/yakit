import { describe, expect, it } from 'vitest'
import { loadLocaleResource } from '../localeLoader'

describe('localeLoader（主窗）', () => {
  it('加载主窗需要的命名空间', async () => {
    const resource = await loadLocaleResource('zh', 'core')
    expect(resource).toBeTruthy()
  })

  it('不再提供 link 命名空间', async () => {
    await expect(loadLocaleResource('zh', 'link')).rejects.toThrow(/Unsupported locale resource: zh\/link/)
  })
})
