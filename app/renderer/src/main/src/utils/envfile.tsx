import { info } from '@/utils/notification'
import { setRemoteValue } from '@/utils/kv'
import { RemoteGV } from '@/yakitGV'
import { RemotePrivateDomainGV } from '@/enums/privateDomain'
import type { Theme } from '@/hook/useTheme'
import { yakitRelease } from '@/services/electronBridge'
import i18n from '@/i18n/i18n'
const tOriginal = i18n.getFixedT(null, 'utils')

export enum PRODUCT_RELEASE_EDITION {
  Yakit = 0,
  /**@name 企业版 */
  EnpriTrace = 1,
  /**@name 便携版/简易版 */
  EnpriTraceAgent = 2,
  /**@deprecated BAS实验性功能 */
  BreachTrace = 3,
  /**@name IRify扫描(IRify独立于企业版社区版之外,其自身拥有企业版) */
  IRify = 4,
  /**@name IRify扫描-企业版 */
  IRifyEnpriTrace = 5,
  /**@name memfit (AIAgent独立于企业版社区版之外) */
  MEMFIT = 6,
}

export type VersionSource = 'yakit' | 'irify' | 'memfit'

/** @deprecated 使用 VersionSource；保留给启动窗口兼容 */
export type SoftwareVersion = VersionSource

export const getReleaseEditionName = () => {
  switch (GetReleaseEdition()) {
    case PRODUCT_RELEASE_EDITION.EnpriTrace:
      return '一体化全栈安全检测工具'
    case PRODUCT_RELEASE_EDITION.EnpriTraceAgent:
      return 'EnpriTraceAgent'
    case PRODUCT_RELEASE_EDITION.BreachTrace:
      return 'BAS'
    case PRODUCT_RELEASE_EDITION.IRify:
      return 'IRify'
    case PRODUCT_RELEASE_EDITION.IRifyEnpriTrace:
      return 'IRify-EnpriTrace'
    case PRODUCT_RELEASE_EDITION.MEMFIT:
      return 'Memfit AI'
    default:
      return '一体化全栈安全检测工具'
  }
}
/**只有yakit 社区版和企业版有WF缓存 */
export const isWFCacheEdition = () => {
  return (
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.Yakit || GetReleaseEdition() === PRODUCT_RELEASE_EDITION.EnpriTrace
  )
}
/** EE */
export const isEnpriTrace = () => {
  return (
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.EnpriTrace ||
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.IRifyEnpriTrace
  )
}
/** SE  */
export const isEnpriTraceAgent = () => {
  return GetReleaseEdition() === PRODUCT_RELEASE_EDITION.EnpriTraceAgent
}

export const isBreachTrace = () => {
  return GetReleaseEdition() === PRODUCT_RELEASE_EDITION.BreachTrace
}
/** CE */
export const isCommunityEdition = () => {
  return (
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.Yakit ||
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.IRify ||
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.MEMFIT
  )
}
/** 非CE */
export const isEnterpriseEdition = () => {
  return !isCommunityYakit() && !isCommunityIRify() && !isCommunityMemfit()
}

/** CE IRify Scan  */
export const isCommunityIRify = () => {
  return GetReleaseEdition() === PRODUCT_RELEASE_EDITION.IRify
}

/** EE IRify Scan  */
export const isEnpriTraceIRify = () => {
  return GetReleaseEdition() === PRODUCT_RELEASE_EDITION.IRifyEnpriTrace
}

/** IRify 独立于Yakit企业版社区版之外，其自身拥有企业版  */
export const isIRify = () => {
  return (
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.IRify ||
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.IRifyEnpriTrace
  )
}

/** CE Memfit AIAgent  */
export const isCommunityMemfit = () => {
  return GetReleaseEdition() === PRODUCT_RELEASE_EDITION.MEMFIT
}

/** Memfit 独立于Yakit企业版社区版之外  */
export const isMemfit = () => {
  return GetReleaseEdition() === PRODUCT_RELEASE_EDITION.MEMFIT
}

export const getCurrentVersionSource = (): VersionSource => {
  if (isIRify()) {
    return 'irify'
  }

  if (isMemfit()) {
    return 'memfit'
  }

  return 'yakit'
}

/** @deprecated 使用 getCurrentVersionSource；保留给启动窗口兼容 */
// 启动窗口的旧行为只区分 irify / yakit，memfit 也按 yakit 处理
export const FetchSoftwareVersion = (): SoftwareVersion => (isIRify() ? 'irify' : 'yakit')

/** 启动窗口保持迁移前行为：breachtrace 也显示 Yakit */
export const getStartupReleaseEditionName = () => (isBreachTrace() ? 'Yakit' : getReleaseEditionName())

/** CE Yakit  */
export const isCommunityYakit = () => {
  return GetReleaseEdition() === PRODUCT_RELEASE_EDITION.Yakit
}

export const isYakit = () => {
  return (
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.Yakit ||
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.EnpriTrace ||
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.EnpriTraceAgent
  )
}

/** 轻量引擎版本标记，与 dev/ 类似：slim/1.4.8-beta6 */
export const SLIM_ENGINE_VERSION_PREFIX = 'slim/'

/** 仅社区版 Yakit 默认加上 slim/。轻量产物不存在时退回全量在主进程，不在这里改版本号。已带 slim/ 或 dev/ 的原样返回。 */
export const toDefaultYakEngineDownloadVersion = (version: string) => {
  if (!version) return version
  if (version.startsWith(SLIM_ENGINE_VERSION_PREFIX) || version.startsWith('dev/')) return version
  return isCommunityYakit() ? `${SLIM_ENGINE_VERSION_PREFIX}${version}` : version
}

/** 手动下载/复制官方引擎链接时使用的 OSS 文件名前缀 */
export const getOfficialYakEngineArtifactPrefix = () => (isCommunityYakit() ? 'yak-slim_' : 'yak_')

/** 来源校验要用和本地二进制一致的产物。轻量引擎对 slim/ 版本，不能拿全量包的 hash。 */
export const toEngineSourceHashVersion = (version: string, buildType?: string) => {
  if (!version || buildType !== 'slim') return version
  if (version.startsWith(SLIM_ENGINE_VERSION_PREFIX) || version.startsWith('dev/')) return version
  const plain = version.startsWith('v') ? version.slice(1) : version
  return `${SLIM_ENGINE_VERSION_PREFIX}${plain}`
}

export const isYakitOrEnpriTrace = () => {
  return (
    GetReleaseEdition() === PRODUCT_RELEASE_EDITION.Yakit || GetReleaseEdition() === PRODUCT_RELEASE_EDITION.EnpriTrace
  )
}

export const isEnterpriseOrSimpleEdition = () => {
  switch (GetReleaseEdition()) {
    case PRODUCT_RELEASE_EDITION.EnpriTrace:
    case PRODUCT_RELEASE_EDITION.EnpriTraceAgent:
    case PRODUCT_RELEASE_EDITION.IRifyEnpriTrace:
      return true
    default:
      return false
  }
}

export const GetReleaseEdition = () => {
  switch (fetchEnv()) {
    case 'yakitEE':
      return PRODUCT_RELEASE_EDITION.EnpriTrace
    case 'yakitSE':
      return PRODUCT_RELEASE_EDITION.EnpriTraceAgent
    case 'irify':
      return PRODUCT_RELEASE_EDITION.IRify
    case 'irifyEE':
      return PRODUCT_RELEASE_EDITION.IRifyEnpriTrace
    case 'breachtrace':
      return PRODUCT_RELEASE_EDITION.BreachTrace
    case 'memfit':
      return PRODUCT_RELEASE_EDITION.MEMFIT
    default:
      return PRODUCT_RELEASE_EDITION.Yakit
  }
}

export const fetchEnv = () => {
  try {
    return process.env.YAKIT_EDITION
  } catch (e) {
    return ''
  }
}

/** @deprecated 使用 fetchEnv；保留给启动窗口兼容（构建期常量快照，未注入时为 undefined） */
export const __PLATFORM__ = process.env.YAKIT_EDITION

/** 引擎 Handshake 仍使用旧平台名 */
export const toEngineHandshakeName = (edition = fetchEnv()) => {
  switch (edition) {
    case 'yakitEE':
      return 'enterprise'
    case 'yakitSE':
      return 'simple-enterprise'
    case 'irifyEE':
      return 'irify-enterprise'
    case 'irify':
      return 'irify'
    case 'memfit':
      return 'memfit'
    case 'breachtrace':
      return 'breachtrace'
    default:
      return 'yakit'
  }
}

/*
 * 在导入的时候，就马上设置，不用等到组件加载（引擎拉起时主进程就要用到版本对应的库名）
 * */
const releaseEdition = fetchEnv()
const isLinkEntry = typeof window !== 'undefined' && window.__YAKIT_ENTRY__ === 'link'
// 主窗口与旧逻辑一致：无论是否注入版本都写，空版本按社区版兜底。
// link 窗口先于主窗口加载：仅在构建注入了版本时写一次（与主窗口同值），空版本不要覆盖主进程的版本缓存和库名。
if (!isLinkEntry || releaseEdition) {
  yakitRelease?.setEditionRaw?.(releaseEdition || '')?.then(() => {
    // 提示只在主窗口、且只针对便携 / 简易企业版：link 窗口只预加载 link/yakitUi，
    // utils 命名空间未就绪会显示原始 key，旧启动页也没有这个副作用。
    if (!isLinkEntry && isEnpriTraceAgent()) {
      info(tOriginal('envfile.setReleaseEditionSuccess', { edition: getReleaseEditionName() }))
    }
  })
}

/** 是否展示开发者工具 */
export const showDevTool = () => {
  const devTool = process.env.YAKIT_DEVTOOLS || ''
  return devTool === 'true'
}

export const globalUserLogout = () => {
  if (isCommunityEdition()) {
    return setRemoteValue(RemoteGV.TokenOnline, '')
  } else {
    return setRemoteValue(RemoteGV.TokenOnlineEnterprise, '')
  }
}

export const globalUserLogin = (token: any) => {
  if (isCommunityEdition()) {
    return setRemoteValue(RemoteGV.TokenOnline, token)
  } else {
    return setRemoteValue(RemoteGV.TokenOnlineEnterprise, token)
  }
}

export const getRemoteHttpSettingGV = () => {
  switch (GetReleaseEdition()) {
    case PRODUCT_RELEASE_EDITION.Yakit:
      return RemotePrivateDomainGV.ceHttpSetting
    case PRODUCT_RELEASE_EDITION.EnpriTrace:
      return RemotePrivateDomainGV.eeHttpSetting
    case PRODUCT_RELEASE_EDITION.EnpriTraceAgent:
      return RemotePrivateDomainGV.seHttpSetting
    case PRODUCT_RELEASE_EDITION.IRify:
      return RemotePrivateDomainGV.ceIRifyHttpSetting
    case PRODUCT_RELEASE_EDITION.IRifyEnpriTrace:
      return RemotePrivateDomainGV.eeIRifyHttpSetting
    case PRODUCT_RELEASE_EDITION.BreachTrace:
      return RemotePrivateDomainGV.basHttpSetting
    case PRODUCT_RELEASE_EDITION.MEMFIT:
      return RemotePrivateDomainGV.ceHttpSetting
  }
}

export const getRemoteConfigBaseUrlGV = () => {
  switch (GetReleaseEdition()) {
    case PRODUCT_RELEASE_EDITION.Yakit:
      return RemotePrivateDomainGV.ceConfigBaseUrl
    case PRODUCT_RELEASE_EDITION.EnpriTrace:
      return RemotePrivateDomainGV.eeConfigBaseUrl
    case PRODUCT_RELEASE_EDITION.EnpriTraceAgent:
      return RemotePrivateDomainGV.seConfigBaseUrl
    case PRODUCT_RELEASE_EDITION.IRify:
      return RemotePrivateDomainGV.ceIRifyConfigBaseUrl
    case PRODUCT_RELEASE_EDITION.IRifyEnpriTrace:
      return RemotePrivateDomainGV.eeIRifyConfigBaseUrl
    case PRODUCT_RELEASE_EDITION.BreachTrace:
      return RemotePrivateDomainGV.basConfigBaseUrl
  }
}

export const GetConnectPort = () => {
  switch (fetchEnv()) {
    case 'yakitEE':
      return 9012
    case 'yakitSE':
      return 9013
    case 'irify':
      return 9014
    case 'irifyEE':
      return 9015
    case 'memfit':
      return 9016
    default:
      return 9011
  }
}

export const GetMainColor = (themeMode: Theme) => {
  switch (fetchEnv()) {
    case 'irify':
    case 'irifyEE':
      return themeMode === 'dark' ? '#B081FF' : '#6A44A9'
    case 'memfit':
      return themeMode === 'dark' ? '#5E9DEA' : '#2E63B3'
    case 'yakitEE':
    case 'yakitSE':
    case 'yakit':
      return '#F17F30'
  }
}
