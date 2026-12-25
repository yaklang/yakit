// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { transform } from 'esbuild'
import postcss from 'postcss'
import { compile } from 'sass'
import { describe, expect, it } from 'vitest'
import { createRendererConfig } from '../../vite.shared.mjs'

const rootDir = fileURLToPath(new URL('../../', import.meta.url))

describe('yakit-ui 迁移兼容性', () => {
  it('Main 与 Link 共享 CSS target，保留现代 JS target 并展开旧按钮的嵌套样式', async () => {
    const config = createRendererConfig({
      rootDir,
      outDir: resolve(rootDir, 'dist'),
      mode: 'test',
      command: 'build',
      base: './',
      input: {},
      publicDir: 'public',
      define: {},
      pluginsBefore: [],
      serverPort: 3000,
      warmupClientFiles: [],
      optimizeDepsEntries: [],
      cssCodeSplit: false,
    })
    expect(config.build?.target).toBe('esnext')
    const cssTarget = config.build?.cssTarget
    expect(cssTarget).toBe('chrome108')
    if (typeof cssTarget !== 'string') throw new Error('Expected renderer CSS target')
    const source = await readFile(resolve(rootDir, 'src/styles/yakit-ui.css'), 'utf8')
    const result = await transform(source, { loader: 'css', minify: true, target: cssTarget })
    const selectors: string[] = []
    const nested: string[] = []
    postcss.parse(result.code).walkRules((rule) => {
      selectors.push(rule.selector)
      for (let parent = rule.parent; parent; parent = parent.type === 'root' ? undefined : parent.parent) {
        if (parent.type === 'rule') nested.push(rule.selector)
      }
    })
    expect(nested).toEqual([])
    expect(selectors.some((selector) => selector.includes('[data-yakit-button].yakit-btn-loading'))).toBe(true)
    expect(selectors.some((selector) => /yakit-btn-icon-only.*yakit-btn-small/.test(selector))).toBe(true)
  })

  it('旧 YakitMenu 不继承新库 Dropdown 的 160px 最小宽度', () => {
    const css = postcss.parse(compile(resolve(rootDir, 'src/components/yakitUI/YakitMenu/yakitMenu.module.scss')).css)
    const values: string[] = []
    css.walkRules((rule) => {
      if (!rule.selector.includes('.yakit-menu-div-wrapper') || !rule.selector.endsWith('.ant-dropdown-menu')) return
      rule.walkDecls('min-width', (decl) => {
        values.push(decl.value)
      })
    })
    expect(values).toContain('0')
  })

  it('local dictionary table keeps pagination outside the shrinking scroll region', () => {
    const css = postcss.parse(compile(resolve(rootDir, 'src/pages/payloadManager/PayloadLocalTable.module.scss')).css)
    const scroll: Record<string, string> = {}
    const pagination: Record<string, string> = {}
    css.walkRules((rule) => {
      const declarations = rule.selector.endsWith('.ant-table')
        ? scroll
        : rule.selector.endsWith('.ant-table-pagination')
          ? pagination
          : undefined
      if (declarations)
        rule.walkDecls((decl) => {
          declarations[decl.prop] = decl.value
        })
    })
    expect(scroll).toMatchObject({ flex: '0 1 auto', 'min-height': '0', overflow: 'auto' })
    expect(pagination).toMatchObject({ 'flex-shrink': '0', 'flex-wrap': 'wrap' })
    const cells: Record<string, string> = {}
    css.walkRules((rule) => {
      if (
        rule.selector.includes('.ant-table-thead > tr > th') &&
        rule.selector.includes('.ant-table-tbody > tr > td')
      ) {
        rule.walkDecls((decl) => {
          cells[decl.prop] = decl.value
        })
      }
    })
    expect(cells).toMatchObject({
      padding: '8px 16px',
      'font-size': '12px',
      'line-height': '16px',
      'vertical-align': 'middle',
    })
    const parentCss = postcss.parse(compile(resolve(rootDir, 'src/pages/payloadManager/NewPayload.module.scss')).css)
    const parent: Record<string, string> = {}
    parentCss.walkRules((rule) => {
      if (rule.selector.endsWith('.local-table-box'))
        rule.walkDecls((decl) => {
          parent[decl.prop] = decl.value
        })
    })
    expect(parent).toMatchObject({ 'min-height': '0', overflow: 'hidden' })
  })
})
