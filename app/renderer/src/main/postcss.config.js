const isGlobalTag = (selector) => /^[a-z][a-z0-9]*(?::(?:before|after))?$/.test(selector)
const isUnscopedAntSelector = (selector) => /\.ant-/.test(selector) && !/yakit-/.test(selector)

module.exports = {
  plugins: [
    {
      postcssPlugin: 'remove-yakit-ui-reset',
      AtRule: {
        layer(layer) {
          if (layer.params !== 'yakit-ui') return
          // 组件库混入了 Meyer reset 和未加 .yakit- 前缀的 antd Dropdown 选择器。
          // 保留主题变量、组件选择器和动画，移除全局标签规则与裸 .ant-* 选择器。
          layer.each((rule) => {
            if (rule.type !== 'rule') return
            if (rule.selectors.every(isGlobalTag)) return rule.remove()
            if (!rule.selector.includes('.ant-')) return
            const selectors = rule.selectors.filter((selector) => !isUnscopedAntSelector(selector))
            if (selectors.length === 0) rule.remove()
            else if (selectors.length !== rule.selectors.length) rule.selectors = selectors
          })
        },
      },
    },
    // CRA/react-scripts 内置了 autoprefixer；Vite 不会自动启用，需显式配置
    // 否则如 mask-image 等在 Electron(Chromium) 里只认 -webkit-* 的属性会失效
    require('autoprefixer')(),
  ],
}
