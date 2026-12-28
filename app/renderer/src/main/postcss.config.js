const isGlobalTag = (selector) => /^[a-z][a-z0-9]*(?::(?:before|after))?$/.test(selector)

module.exports = {
  plugins: [
    {
      postcssPlugin: 'remove-yakit-ui-reset',
      AtRule: {
        layer(layer) {
          if (layer.params !== 'yakit-ui') return
          // 组件库混入了 Meyer reset。保留主题变量、组件选择器和动画，只移除全局标签规则。
          layer.each((rule) => {
            if (rule.type !== 'rule') return
            if (rule.selectors.every(isGlobalTag)) rule.remove()
          })
        },
      },
    },
    // CRA/react-scripts 内置了 autoprefixer；Vite 不会自动启用，需显式配置
    // 否则如 mask-image 等在 Electron(Chromium) 里只认 -webkit-* 的属性会失效
    require('autoprefixer')(),
  ],
}
