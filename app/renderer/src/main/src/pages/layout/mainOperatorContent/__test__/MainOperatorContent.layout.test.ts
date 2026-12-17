import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'
import { compile } from 'sass'
import { expect, it } from 'vitest'

const pageDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')

it('Memfit 带标签的会话页签最大宽度为 360px，仅未选中项覆盖收缩规则', () => {
  const css = postcss.parse(compile(resolve(pageDir, 'MainOperatorContent.module.scss')).css)
  const sizes: Record<string, Record<string, string>> = {}
  css.walkRules(/\[data-session-label\]/, (rule) => {
    rule.walkDecls(/^(flex|flex-shrink|min-width|max-width)$/, ({ prop, value }) => {
      sizes[rule.selector] ??= {}
      sizes[rule.selector][prop] = value
    })
  })

  const tab = '.tab-menu.memfit-tab-menu .tab-menu-first [data-session-label]'
  expect(sizes).toEqual({
    [tab]: { 'max-width': '360px' },
    [`${tab}:not(.tab-size-active)`]: { 'flex-shrink': '1', 'min-width': '60px' },
  })
})

it('选中会话时为空间和场景标签保留至少 24px，另留 4px 左边距', () => {
  const css = postcss.parse(compile(resolve(pageDir, 'MemfitTabItem/MemfitTabItem.module.scss')).css)
  const minimums: Record<string, string> = {}
  css.walkRules(/\.tagSlot/, (rule) => {
    rule.walkDecls('min-width', (decl) => {
      minimums[rule.selector] = decl.value
    })
  })
  expect(minimums).toMatchObject({
    '.tagSlot': '0',
    '.tagSlot .context': '0',
    '.active .tagSlot': '28px',
    '.active .tagSlot .context': '24px',
  })
})
