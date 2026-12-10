import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from 'sass'
import { expect, it } from 'vitest'

it('普通段落与包含文件路径的段落使用相同的预览间距', () => {
  const path = resolve(dirname(fileURLToPath(import.meta.url)), '../AIMarkdown.module.scss')
  const style = document.createElement('style')
  style.textContent = compile(path).css.replace(/:global\(([^)]+)\)/g, '$1')
  const wrapper = document.createElement('div')
  wrapper.className = 'ai-milkdown-wrapper'
  wrapper.innerHTML =
    '<div class="ai-milkdown"><div class="space-y-4"><p>普通段落</p><div role="paragraph">路径段落</div></div></div>'
  document.head.append(style)
  document.body.append(wrapper)
  try {
    for (const paragraph of wrapper.querySelectorAll('p, [role="paragraph"]')) {
      expect(getComputedStyle(paragraph).margin).toBe('2px 0px 4px')
    }
  } finally {
    wrapper.remove()
    style.remove()
  }
})
