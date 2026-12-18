import type { LocalGVS } from '@/enums/localGlobal'

export interface AIEntryGuideProps {
  targetId: string
  cacheKey: LocalGVS
  title: string
  content: string
  placement?: 'right' | 'top'
}
