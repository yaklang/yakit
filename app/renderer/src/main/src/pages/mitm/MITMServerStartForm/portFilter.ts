/**
 * 将界面输入的端口过滤项标准化：转为字符串、去除首尾空白、去空项、去重。
 * 端口表达式支持："*"（全部端口）、"80"、逗号分隔多端口、以及 "8000-9000" 范围。
 */
export const normalizePortFilterValues = (values: unknown): string[] => {
  if (!Array.isArray(values)) return []
  const result: string[] = []
  const seen = new Set<string>()
  values.forEach((value) => {
    // 后端按空白分词，范围中的独立 "-" 会被解析成全部端口。
    const normalized = String(value ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/ ?- ?/g, '-')
      .replace(/ *[,，;；] */g, ',')
      .replace(/ /g, ',')
    if (!normalized || seen.has(normalized)) return
    seen.add(normalized)
    result.push(normalized)
  })
  return result
}

const isValidPortToken = (token: string) => {
  if (token === '*') return true
  const match = /^(\d{1,5})(?:-(\d{1,5}))?$/.exec(token)
  if (!match) return false
  const start = Number(match[1])
  const end = Number(match[2] ?? match[1])
  return start >= 1 && start <= end && end <= 65535
}

export const isValidPortFilter = (values: unknown): boolean => {
  if (values == null) return true
  if (!Array.isArray(values)) return false
  return normalizePortFilterValues(values).every((value) => value.split(',').every(isValidPortToken))
}

export const hasPortRestriction = (values?: string[]): boolean => {
  const tokens = normalizePortFilterValues(values).flatMap((value) => value.split(','))
  return !tokens.includes('*') && tokens.some(isValidPortToken)
}
