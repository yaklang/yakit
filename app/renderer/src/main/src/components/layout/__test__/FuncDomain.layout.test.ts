import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import postcss from 'postcss'
import { compile } from 'sass'
import { expect, it } from 'vitest'

it('首页与设置按钮的容器随标题栏内容区缩放，给底部分界线留出空间', () => {
  const path = resolve(dirname(fileURLToPath(import.meta.url)), '../funcDomain.module.scss')
  const css = postcss.parse(compile(path).css)
  const heights: Record<string, string> = {}
  css.walkRules((rule) => {
    if (!/\.(func-domain-wrapper|func-domain-body|state-setting-wrapper)$/.test(rule.selector)) return
    rule.walkDecls('height', (decl) => {
      heights[rule.selector] = decl.value
    })
  })
  expect(heights).toEqual({
    '.func-domain-wrapper': '100%',
    '.func-domain-wrapper .func-domain-body': '100%',
    '.func-domain-wrapper .func-domain-body .state-setting-wrapper': '100%',
  })
})
