// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { transform } from 'esbuild'
import postcss from 'postcss'
import { compile } from 'sass'
import { build, preprocessCSS, resolveConfig } from 'vite'
import { describe, expect, it } from 'vitest'
import { createRendererConfig } from '../../vite.shared.mjs'

const rootDir = fileURLToPath(new URL('../../', import.meta.url))

const rendererConfig = () =>
  createRendererConfig({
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

describe('yakit-ui 迁移兼容性', () => {
  it('保留 antd reset、主题和按钮样式，移除组件库的全局标签重置', async () => {
    const file = resolve(rootDir, 'src/styles/yakit-ui.css')
    const config = await resolveConfig({ root: rootDir, configFile: false }, 'build')
    const { code } = await preprocessCSS(await readFile(file, 'utf8'), file, config)
    const layers: Record<string, string[]> = {}
    postcss.parse(code).walkAtRules('layer', (layer) => {
      const selectors: string[] = []
      layer.walkRules((rule) => {
        selectors.push(...rule.selectors)
      })
      layers[layer.params] = selectors
    })
    expect(layers.reset).toContain('h1')
    expect(layers['yakit-ui']).toEqual(
      expect.arrayContaining([':root', '.yakit-btn', '.yakit-btn-group', '.yakit-dropdown-menu']),
    )
    const globalTags = /^(html|body|h[1-6]|strong|small|ol|ul|blockquote|q|table)(:|$)/
    expect(layers['yakit-ui'].filter((selector) => globalTags.test(selector))).toEqual([])
    const unscopedAnt = (selector: string) => /\.ant-/.test(selector) && !/yakit-/.test(selector)
    expect(layers['yakit-ui'].filter(unscopedAnt)).toEqual([])
  })

  it.each(['', '?v=123abc'])('组件库入口 index.js%s 保留已迁移的组件', async (query) => {
    const entry = resolve(rootDir, 'node_modules/@yakit-libs/yakit-ui/dist/index.js')
    const result = await build({
      root: rootDir,
      configFile: false,
      logLevel: 'silent',
      plugins: rendererConfig().plugins,
      build: {
        write: false,
        minify: false,
        lib: { entry: entry + query, formats: ['es'] },
        rolldownOptions: { external: (id) => !isAbsolute(id) },
      },
    })
    const bundle = Array.isArray(result) ? result[0] : result
    if (!('output' in bundle)) throw new Error('Expected a single build output')
    const [chunk] = bundle.output
    expect(chunk.exports).toEqual(
      expect.arrayContaining([
        'Button',
        'Card',
        'Checkbox',
        'CheckableTagGroup',
        'CollapseText',
        'CopyText',
        'Dropdown',
        'DropdownMenuPanel',
        'Input',
        'InputNumber',
        'Radio',
        'YakitRadioButtons',
        'Select',
        'Spin',
        'Switch',
        'Tag',
        'TagCopy',
        'Tree',
      ]),
    )
  })

  it('Main 与 Link 共享 CSS target，保留现代 JS target 并展开旧按钮的嵌套样式', async () => {
    const config = rendererConfig()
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

  it('保留两种卡片的内边距、复选框组间距、对勾和半选标记', async () => {
    const source = await readFile(resolve(rootDir, 'src/styles/yakit-ui.css'), 'utf8')
    const { code } = await transform(source, { loader: 'css', target: 'chrome108' })
    const cardPadding: string[] = []
    const groupGap: string[] = []
    const tick: Record<string, string> = {}
    const mark: Record<string, string> = {}
    postcss.parse(code).walkRules((rule) => {
      if (rule.selector.includes('[data-antd-card]') && rule.selector.endsWith('.yakit-card-body')) {
        rule.walkDecls('padding', (decl) => {
          cardPadding.push(decl.value)
        })
      }
      if (rule.selector === ':where(.yakit-checkbox-group)') {
        rule.walkDecls('gap', (decl) => {
          groupGap.push(decl.value)
        })
      }
      if (rule.selector.includes('.yakit-checkbox-checked') && rule.selector.endsWith('.yakit-checkbox-inner::after')) {
        rule.walkDecls((decl) => {
          tick[decl.prop] = decl.value
        })
      }
      if (rule.selector.endsWith('.yakit-checkbox-indeterminate-mark') && !rule.selector.includes('disabled')) {
        rule.walkDecls((decl) => {
          mark[decl.prop] = decl.value
        })
      }
    })
    expect(cardPadding).toEqual(['24px', '12px'])
    expect(groupGap).toEqual(['0 8px'])
    expect(tick).toMatchObject({
      left: '3px',
      'border-width': '0 2px 2px 0',
      transform: 'rotate(45deg) translate(-50%, -50%)',
    })
    expect(mark).toMatchObject({ width: '10px', height: '10px', background: 'var(--Colors-Use-Main-Primary)' })
  })

  it('网站树勾选和半选使用主题主色，且不覆盖其他树组件', async () => {
    const source = await readFile(resolve(rootDir, 'src/styles/yakit-ui.css'), 'utf8')
    const { code } = await transform(source, { loader: 'css', target: 'chrome108' })
    const rules = postcss.parse(code)
    const backgrounds: Record<string, string> = {}
    rules.walkRules((rule) => {
      if (!rule.selector.startsWith('.yakit-tree .ant-tree ')) return
      rule.walkDecls('background', (decl) => {
        backgrounds[rule.selector] = decl.value
      })
    })
    expect(backgrounds['.yakit-tree .ant-tree .ant-tree-checkbox-checked:not(.ant-tree-checkbox-disabled)']).toBe(
      'var(--Colors-Use-Main-Primary)',
    )
    expect(
      backgrounds['.yakit-tree .ant-tree .ant-tree-checkbox-indeterminate:not(.ant-tree-checkbox-disabled)::after'],
    ).toBe('var(--Colors-Use-Main-Primary)')
    expect(backgrounds['.yakit-tree .ant-tree .ant-tree-checkbox-disabled.ant-tree-checkbox-checked']).toBe(
      'var(--Colors-Use-Neutral-Disable)',
    )
  })

  it('搜索框保留输入框固有宽度，并允许窄工具栏收缩', () => {
    const css = postcss.parse(compile(resolve(rootDir, 'src/components/yakitUI/YakitInput/YakitInput.module.scss')).css)
    const field: Record<string, string> = {}
    css.walkRules((rule) => {
      if (rule.selector === '.search :global .yakit-search-input-slot-field') {
        rule.walkDecls((decl) => {
          field[decl.prop] = decl.value
        })
      }
    })
    expect(field['min-width']).toBe('0')
    expect(field.width).toBeUndefined()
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
