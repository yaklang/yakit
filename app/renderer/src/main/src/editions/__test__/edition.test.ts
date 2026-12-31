// @vitest-environment node
import { existsSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemfitWhatsNewModal } from '@/components/layout/whatsNew/MemfitWhatsNewModal'
import { createEditionAlias, SPLIT_EDITIONS } from '../../../editionAlias.mjs'
import { checkBuildEntries } from '../../../scripts/check-edition.mjs'
import { EnterpriseWorkspace } from '../EnterpriseWorkspace'
import { MemfitEditionWorkspace } from '../memfit/MemfitEditionWorkspace'
import { PublicWorkspace } from '../PublicWorkspace'

// 只替换依赖浏览器环境的组件，六版入口均加载真实配置。
vi.mock('@/components/layout/whatsNew/MemfitWhatsNewModal', () => ({ MemfitWhatsNewModal: () => null }))
vi.mock('@/pages/layout/HeardMenu/HeardMenu', () => ({ default: () => null }))
vi.mock('@/pages/layout/publicMenu/PublicMenu', () => ({ default: () => null }))
vi.mock('@/pages/MemfitWorkspace/MemfitWorkspace', () => ({ default: () => null }))

const entryPath = (file: string) => path.resolve(import.meta.dirname, '..', file)
const expectedWorkspaces = {
  yakit: PublicWorkspace,
  yakitEE: EnterpriseWorkspace,
  yakitSE: EnterpriseWorkspace,
  irify: PublicWorkspace,
  irifyEE: EnterpriseWorkspace,
  memfit: MemfitEditionWorkspace,
}

describe('主渲染端版本入口', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('选版范围只包含六个发行版', () => {
    expect(SPLIT_EDITIONS).toEqual(Object.keys(expectedWorkspaces))
  })

  it.each(SPLIT_EDITIONS)('%s 选中本版入口', (name) => {
    vi.stubEnv('YAKIT_EDITION', name)
    const alias = createEditionAlias()
    expect(alias.replacement).toBe(entryPath(`${name}/index.ts`))
    expect(existsSync(alias.replacement)).toBe(true)
    expect(checkBuildEntries(name, 'main', [alias.replacement])).toEqual([`src/editions/${name}/index.ts`])
  })

  it.each(Object.entries(expectedWorkspaces))('%s 入口提供本版工作区和更新弹窗', async (name, workspace) => {
    const { edition } = await import(`../${name}/index.ts`)
    expect(edition.Workspace).toBe(workspace)
    expect(edition.WhatsNewModal).toBe(name === 'memfit' ? MemfitWhatsNewModal : null)
  })

  it('Vitest 从选定入口导入配置，精确别名不拦截其他路径', async () => {
    const { find, replacement } = createEditionAlias()
    expect(find.test('@/edition')).toBe(true)
    expect(find.test('@/editions/base')).toBe(false)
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

  it('未传版本时沿用 Yakit', () => {
    vi.stubEnv('YAKIT_EDITION', undefined)
    expect(createEditionAlias().replacement).toBe(entryPath('yakit/index.ts'))
  })

  it.each(['breachtrace', 'unknown'])('拒绝无效版本 %s，避免误用默认入口', (name) => {
    vi.stubEnv('YAKIT_EDITION', name)
    expect(() => createEditionAlias()).toThrow(`无效的 YAKIT_EDITION: ${name}`)
  })
})
