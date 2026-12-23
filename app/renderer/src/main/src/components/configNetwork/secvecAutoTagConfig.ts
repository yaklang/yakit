export type SecvecAutoTagMode = 'fast' | 'balanced' | 'full'
export type SecvecAttackTier = 'T0_Benign' | 'T1_LowNoise' | 'T2_Review' | 'T3_High' | 'T4_Critical'

export interface SecvecAutoTagConfig {
  Enabled: boolean
  Mode: SecvecAutoTagMode
  MinAttackTier: SecvecAttackTier
  IncludeColorTags: boolean
}

export const DEFAULT_SECVEC_AUTO_TAG_CONFIG: SecvecAutoTagConfig = {
  Enabled: false,
  Mode: 'balanced',
  MinAttackTier: 'T2_Review',
  IncludeColorTags: false,
}

const VALID_SECVEC_MODES = new Set<string>(['fast', 'balanced', 'full'])
const VALID_SECVEC_TIERS = new Set<string>(['T1_LowNoise', 'T2_Review', 'T3_High', 'T4_Critical'])

export const normalizeSecvecAutoTagConfig = (cfg?: Partial<SecvecAutoTagConfig> | null): SecvecAutoTagConfig => {
  const rawMode = typeof cfg?.Mode === 'string' ? cfg.Mode.trim().toLowerCase() : ''
  const rawTier = typeof cfg?.MinAttackTier === 'string' ? cfg.MinAttackTier.trim() : ''
  const mappedTier = rawTier === 'T0_Benign' ? 'T1_LowNoise' : rawTier
  return {
    Enabled: Boolean(cfg?.Enabled),
    Mode: VALID_SECVEC_MODES.has(rawMode) ? (rawMode as SecvecAutoTagMode) : DEFAULT_SECVEC_AUTO_TAG_CONFIG.Mode,
    MinAttackTier: VALID_SECVEC_TIERS.has(mappedTier)
      ? (mappedTier as SecvecAttackTier)
      : DEFAULT_SECVEC_AUTO_TAG_CONFIG.MinAttackTier,
    IncludeColorTags: Boolean(cfg?.IncludeColorTags),
  }
}
