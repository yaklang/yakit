import type { ComponentType } from 'react'

export interface EditionConfig {
  WhatsNewModal: ComponentType | null
}

// 专属实现只由对应版本的 index.ts 引入。
export const edition: EditionConfig = {
  WhatsNewModal: null,
}
