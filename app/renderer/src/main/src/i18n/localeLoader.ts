/**
 * 主窗口的 locale 加载器。
 * link 构建通过 vite.link.config.mts 的 alias 指向 engineLinkStartup/i18n/localeLoader，
 * 避免把主窗口全部 locale JSON 复制进 link 产物。
 * 这里用 glob 显式排除 link.json：主窗不会请求 link 命名空间
 * （见 namespaces.ts 的 ENTRY_I18N_NAMESPACES），避免把 link 语言包打进 pages/main。
 */
const localeModules = import.meta.glob(['../locales/*/*.json', '!../locales/*/link.json'])

export const loadLocaleResource = (lng: string, ns: string) => {
  const loader = localeModules[`../locales/${lng}/${ns}.json`]
  return loader ? loader() : Promise.reject(new Error(`Unsupported locale resource: ${lng}/${ns}`))
}
