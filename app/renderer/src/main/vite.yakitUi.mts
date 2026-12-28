import { transformWithOxc, type Plugin } from 'vite'

// 0.3.0 只有整包入口。Button 和 Button.Group 的实现及依赖都在第一段，
// 其余组件的顶层初始化会拉入 antd 6。上游提供独立入口后移除此适配。
export function yakitUiButtonPlugin(): Plugin {
  return {
    name: 'yakit-ui-button-entry',
    enforce: 'pre',
    config: () => ({ optimizeDeps: { exclude: ['@yakit-libs/yakit-ui'] } }),
    transform: {
      filter: { id: /[/\\]@yakit-libs[/\\]yakit-ui[/\\]dist[/\\]index\.js(?:\?v=[\w-]+)?$/ },
      async handler(code, id) {
        const end = /^Button\.Group = [\w$]+;$/m.exec(code)
        if (!end) this.error('yakit-ui 入口已变化，请检查 Button 子入口适配')
        const entry = code.slice(0, end.index + end[0].length)
        // 用 TS 的导入消除语义去掉其余组件的 import，开发和测试也无需加载它们。
        return transformWithOxc(`${entry}\nexport { Button }`, id, {
          lang: 'ts',
          typescript: { onlyRemoveTypeImports: false },
        })
      },
    },
  }
}
