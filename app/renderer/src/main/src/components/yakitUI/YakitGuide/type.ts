import type { Ref } from 'react'
import type { Step } from 'react-joyride'

export type YakitGuideStep = Step

export interface YakitGuideRef {
  /** 清除完成记录，从第一步重播 */
  replay: () => void
}

export interface YakitGuideProps {
  /** 引导完成状态的唯一缓存键 */
  cacheKey: string
  /** 按展示顺序配置的引导步骤 */
  steps: YakitGuideStep[]
  /** 页面是否可见，隐藏时暂停引导，默认 true */
  inViewport?: boolean
  /** 是否显示跳过按钮，默认 false */
  showSkipButton?: boolean
  /** 调用 replay() 手动重播 */
  ref?: Ref<YakitGuideRef>
}
