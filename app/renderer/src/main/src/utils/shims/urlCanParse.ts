/**
 * Electron 22 / 25 内置 Chromium 分别为 108 / 114，缺少 Chrome 120 才提供的 URL.canParse。
 * mermaid 依赖的 @braintree/sanitize-url 会直接调用它，缺失时渲染含链接的图表会抛 TypeError。
 */
const urlWithCanParse = URL as typeof URL & {
  canParse?: (url: string | URL, base?: string | URL) => boolean
}

if (typeof urlWithCanParse.canParse !== 'function') {
  urlWithCanParse.canParse = (url, base) => {
    try {
      new URL(String(url), base ? String(base) : undefined)
      return true
    } catch {
      return false
    }
  }
}

export {}
