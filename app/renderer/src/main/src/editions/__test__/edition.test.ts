// @vitest-environment node
import { existsSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemfitWhatsNewModal } from '@/components/layout/whatsNew/MemfitWhatsNewModal'
import { createEditionAlias, SPLIT_EDITIONS } from '../../../editionAlias.mjs'
import { checkBuildEntries } from '../../../scripts/check-edition.mjs'

// 只替换依赖浏览器环境的弹窗，六版入口均加载真实配置。
vi.mock('@/components/layout/whatsNew/MemfitWhatsNewModal', () => ({ MemfitWhatsNewModal: () => null }))

const entryPath = (file: string) => path.resolve(import.meta.dirname, '..', file)

describe('主渲染端版本入口', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it.each(SPLIT_EDITIONS)('%s 选中本版入口', (name) => {
    vi.stubEnv('YAKIT_EDITION', name)
    const alias = createEditionAlias()
    expect(alias.replacement).toBe(entryPath(`${name}/index.ts`))
    expect(existsSync(alias.replacement)).toBe(true)
    expect(checkBuildEntries(name, 'main', [alias.replacement])).toEqual([`src/editions/${name}/index.ts`])
  })

  it.each(SPLIT_EDITIONS)('%s 入口仅在 Memfit 时提供更新弹窗', async (name) => {
    const { edition } = await import(`../${name}/index.ts`)
    expect(edition.WhatsNewModal).toBe(name === 'memfit' ? MemfitWhatsNewModal : null)
  })

  it('Vitest 从选定入口导入配置，精确别名不拦截其他路径', async () => {
    const { find, replacement } = createEditionAlias()
    expect(find.test('@/edition')).toBe(true)
    expect(find.test('@/editions/default')).toBe(false)
    expect(find.test('@/edition/other')).toBe(false)
    const config = {}
    vi.doMock(replacement, () => ({ edition: config }))
    try {
      expect((await import('@/edition')).edition).toBe(config)
    } finally {
      vi.doUnmock(replacement)
    }
  })

  it('主窗口拒绝同时引入两个版本入口', () => {
    const entries = [entryPath('yakit/index.ts'), entryPath('irify/index.ts')]
    expect(() => checkBuildEntries('yakit', 'main', entries)).toThrow('版本入口异常')
  })

  it('Link 需要独立入口，不能引入主窗口版本入口', () => {
    const link = entryPath('../engineLinkStartup/main.tsx')
    const main = entryPath('yakit/index.ts')
    expect(checkBuildEntries('yakit', 'link', [link])).toEqual([])
    expect(() => checkBuildEntries('yakit', 'link', [])).toThrow('缺少 Link 入口')
    expect(() => checkBuildEntries('yakit', 'link', [link, main])).toThrow('版本入口异常')
  })

  it('未传版本时沿用 Yakit，独立 BreachTrace 只用公共默认配置', () => {
    vi.stubEnv('YAKIT_EDITION', undefined)
    expect(createEditionAlias().replacement).toBe(entryPath('yakit/index.ts'))
    expect(SPLIT_EDITIONS).not.toContain('breachtrace')
    expect(createEditionAlias('breachtrace').replacement).toBe(entryPath('default.ts'))
  })

  it('不接受 CLI 词表以外的版本', () => {
    expect(() => createEditionAlias('unknown')).toThrow('YAKIT_EDITION')
  })
})
