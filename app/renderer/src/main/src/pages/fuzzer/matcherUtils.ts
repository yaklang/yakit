type MatcherLike = {
  SubMatchers?: unknown[] | null
  MatcherType?: string | null
  Group?: string[] | null
}

/** 是否有子匹配项：用于判断顶层匹配器分组 */
export const hasSubMatchers = (matcher?: MatcherLike | null): boolean => {
  const subMatchers = matcher?.SubMatchers
  return Array.isArray(subMatchers) && subMatchers.length > 0
}

/**
 * 是否有可用的匹配条件。
 * 兼容历史缓存/YAML 里的扁平匹配器：没有子匹配项，但自身带 MatcherType 和非空 Group 的叶节点同样有效。
 * 新建后未填写的空分组（MatcherType 为空或 Group 为空）仍视为空匹配项。
 */
export const hasMatcherContent = (matcher?: MatcherLike | null): boolean => {
  if (hasSubMatchers(matcher)) return true
  if (!matcher?.MatcherType) return false
  const group = matcher.Group
  return Array.isArray(group) && group.some((item) => typeof item === 'string' && !!item.trim())
}
