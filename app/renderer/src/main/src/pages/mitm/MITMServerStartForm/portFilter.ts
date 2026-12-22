/**
 * 将界面输入的端口过滤项标准化：转为字符串、去除首尾空白、去空项、去重。
 * 端口表达式支持："*"（全部端口）、"80"、逗号分隔多端口、以及 "8000-9000" 范围。
 */
export const normalizePortFilterValues = (values: unknown): string[] => {
  if (!Array.isArray(values)) return []
  const result: string[] = []
  const seen = new Set<string>()
  values.forEach((value) => {
    const normalized = String(value ?? '').trim()
    if (!normalized || seen.has(normalized)) return
    seen.add(normalized)
    result.push(normalized)
  })
  return result
}
