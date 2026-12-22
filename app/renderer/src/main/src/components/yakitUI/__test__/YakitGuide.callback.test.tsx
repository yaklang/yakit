import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ACTIONS, EVENTS } from 'react-joyride'
import type * as ReactJoyride from 'react-joyride'
import type { CallBackProps } from 'react-joyride'
import { getLocalValue, setLocalValue } from '@/utils/kv'
import YakitGuide from '../YakitGuide/YakitGuide'
import type { YakitGuideStep } from '../YakitGuide/type'

const mocks = vi.hoisted(() => ({
  callback: undefined as ((data: CallBackProps) => void) | undefined,
}))

vi.mock('react-joyride', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactJoyride>()
  const React = await import('react')
  return {
    ...actual,
    default: (props: { callback?: (data: CallBackProps) => void; stepIndex: number }) => {
      mocks.callback = props.callback
      return React.createElement('span', { 'data-testid': 'joyride-step', 'data-step-index': props.stepIndex })
    },
  }
})
vi.mock('@/utils/kv', () => ({ getLocalValue: vi.fn(), setLocalValue: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))

const steps: YakitGuideStep[] = [
  { target: '#first', title: '第一步', content: '第一步内容' },
  { target: '#second', title: '第二步', content: '第二步内容' },
]

const guide = (
  <>
    <button id="first" />
    <button id="second" />
    <YakitGuide cacheKey="callback-guide" steps={steps} />
  </>
)

const emit = (data: Partial<CallBackProps>) => {
  act(() => {
    mocks.callback?.(data as CallBackProps)
  })
}

describe('YakitGuide 目标缺失回调', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getLocalValue).mockResolvedValue(undefined)
  })

  it('非末步目标缺失时跳过当前步骤', async () => {
    render(guide)
    expect(await screen.findByTestId('joyride-step')).toHaveAttribute('data-step-index', '0')

    emit({ action: ACTIONS.UPDATE, type: EVENTS.TARGET_NOT_FOUND, index: 0 })

    expect(await screen.findByTestId('joyride-step')).toHaveAttribute('data-step-index', '1')
  })

  it('末步目标缺失时保持当前步骤，不越界错位', async () => {
    render(guide)
    expect(await screen.findByTestId('joyride-step')).toHaveAttribute('data-step-index', '0')

    emit({ action: ACTIONS.NEXT, type: EVENTS.STEP_AFTER, index: 0 })
    expect(await screen.findByTestId('joyride-step')).toHaveAttribute('data-step-index', '1')

    emit({ action: ACTIONS.UPDATE, type: EVENTS.TARGET_NOT_FOUND, index: 1 })

    expect(screen.getByTestId('joyride-step')).toHaveAttribute('data-step-index', '1')
  })
})
