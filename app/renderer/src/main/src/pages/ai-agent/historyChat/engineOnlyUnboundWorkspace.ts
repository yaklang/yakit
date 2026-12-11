import { grpcFetchLocalYakVersion } from '@/apiUtils/grpc'

/**
 * 引擎从该版本起识别 Delete/Query AISession.Filter.OnlyUnboundWorkspace。
 * 更早的引擎按 proto3 忽略未知字段，只剩 Filter.Source 时会删掉该来源全部会话。
 */
export const MIN_ONLY_UNBOUND_WORKSPACE_VERSION = '1.4.9-1023'

type ParsedYakVersion = {
  major: number
  minor: number
  patch: number
  /** release 无后缀；pre 如 beta16；numeric 如 1023 */
  kind: 'release' | 'numeric' | 'pre'
  prePrefix: string
  extra: number
}

const parseVer = (v: string): ParsedYakVersion => {
  const [base, suffix] = v.split('-')
  const [major, minor, patch] = base.split('.').map(Number)
  if (!suffix) return { major, minor, patch, kind: 'release', prePrefix: '', extra: 0 }
  if (/^\d+$/.test(suffix)) {
    return { major, minor, patch, kind: 'numeric', prePrefix: '', extra: parseInt(suffix, 10) }
  }
  const match = suffix.match(/^([a-zA-Z]+)(\d+)?$/)
  return {
    major,
    minor,
    patch,
    kind: 'pre',
    prePrefix: match?.[1] || suffix,
    extra: match?.[2] ? parseInt(match[2], 10) : 0,
  }
}

const kindRank = { pre: 0, numeric: 1, release: 2 }

const isFiniteVersion = (parsed: ParsedYakVersion) =>
  Number.isFinite(parsed.major) && Number.isFinite(parsed.minor) && Number.isFinite(parsed.patch)

/** 当前版本 >= 最低版本。无法解析的纯 `dev` 串视为满足；带版本号的 `-dev` 仍按 base 比较。 */
export const yakVersionAtLeast = (current: string, min: string): boolean => {
  const curr = parseVer(current)
  if (!isFiniteVersion(curr)) return current.trim().toLowerCase() === 'dev'
  const minVer = parseVer(min)
  if (!isFiniteVersion(minVer)) return false
  if (curr.major !== minVer.major) return curr.major > minVer.major
  if (curr.minor !== minVer.minor) return curr.minor > minVer.minor
  if (curr.patch !== minVer.patch) return curr.patch > minVer.patch
  if (curr.kind !== minVer.kind) return kindRank[curr.kind] > kindRank[minVer.kind]
  if (curr.kind === 'pre' && curr.prePrefix !== minVer.prePrefix) {
    return curr.prePrefix.localeCompare(minVer.prePrefix) >= 0
  }
  return curr.extra >= minVer.extra
}

export const engineSupportsOnlyUnboundWorkspace = async (): Promise<boolean> => {
  try {
    const localVersion = await grpcFetchLocalYakVersion(true)
    return yakVersionAtLeast(localVersion, MIN_ONLY_UNBOUND_WORKSPACE_VERSION)
  } catch {
    return false
  }
}
