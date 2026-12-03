type MatcherLike = { SubMatchers?: unknown[] | null }

/** 只有带子匹配项的匹配器才有效：空匹配项不展示、不计数，导入时丢弃 */
export const hasSubMatchers = (matcher?: MatcherLike | null): boolean => {
  const subMatchers = matcher?.SubMatchers
  return Array.isArray(subMatchers) && subMatchers.length > 0
}
