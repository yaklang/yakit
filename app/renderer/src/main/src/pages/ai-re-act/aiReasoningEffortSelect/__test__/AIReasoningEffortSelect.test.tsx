import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AIChatSelect } from '../../aiReviewRuleSelect/AIReviewRuleSelect'
import { YakitSelect } from '@/components/yakitUI/YakitSelect/YakitSelect'
import { AIReasoningEffortSelect } from '../AIReasoningEffortSelect'
import type { AIModelConfig } from '@/pages/ai-agent/aiModelList/utils'

vi.mock('@/pages/ai-re-act/hooks/useAIGlobalConfig', () => ({
  default: () => [{ aiGlobalConfig: { IntelligentModels: [] } }, {}],
}))
vi.mock('@/pages/ai-agent/aiModelList/utils', () => ({ grpcProbeReasoningEffort: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18nRefresh: 0, i18n: { language: 'zh' } }),
}))

const ModelSelect = () => {
  const [open, setOpen] = useState(false)
  const [model, setModel] = useState<AIModelConfig>({
    ProviderId: 'provider-1',
    ModelName: 'model-1',
    Provider: { Type: 'openai', ReasoningEffort: 'low' },
    ExtraParams: [],
    EffortProbed: true,
  })
  return (
    <AIChatSelect
      open={open}
      setOpen={setOpen}
      value="select"
      optionLabelProp="label"
      dropdownRender={() => (
        <div data-testid="model-popup" onClick={(event) => event.stopPropagation()}>
          {open && <AIReasoningEffortSelect model={model} onChange={(mutate) => setModel(mutate)} />}
        </div>
      )}
    >
      <YakitSelect.Option value="select" label={<span data-testid="selected-model">model-1</span>}>
        model-1
      </YakitSelect.Option>
    </AIChatSelect>
  )
}

afterEach(cleanup)

describe('模型列表内的思考强度', () => {
  it('拖动滑杆后保持面板打开，点击外部后隐藏档位', async () => {
    render(<ModelSelect />)
    fireEvent.click(screen.getByTestId('selected-model'))
    const popup = await screen.findByTestId('model-popup')
    const slider = within(popup).getByRole('slider', { name: 'AIReasoningEffort.selectQuality' })
    await waitFor(() => expect(slider).toBeVisible())
    expect(slider).toHaveAttribute('aria-valuetext', 'ConfigNetworkPage.effortLow')
    const track = slider.parentElement!
    const rail = slider.previousElementSibling!
    expect(rail.querySelectorAll('[data-filled]')).toHaveLength(3)
    vi.spyOn(rail, 'getBoundingClientRect').mockReturnValue(new DOMRect(11, 6, 200, 22))
    track.setPointerCapture = vi.fn()
    track.hasPointerCapture = vi.fn(() => true)
    // jsdom 25 没有 PointerEvent 构造器。
    const pointer = (type: string, clientX: number) =>
      Object.assign(new MouseEvent(type, { bubbles: true, clientX }), { pointerId: 1, isPrimary: true })
    fireEvent(slider, pointer('pointerdown', 111))
    expect(track.setPointerCapture).toHaveBeenCalledWith(1)
    expect(slider).toHaveFocus()
    act(() => {
      fireEvent(track, pointer('pointermove', 195))
      fireEvent(track, pointer('pointermove', 111))
    })
    expect(slider).toHaveAttribute('aria-valuetext', 'ConfigNetworkPage.effortLow')
    fireEvent(track, pointer('pointermove', 195))
    expect(track.style.getPropertyValue('--pb-drag')).toBe('0.92')
    fireEvent(track, pointer('lostpointercapture', 195))
    expect(track.style.getPropertyValue('--pb-drag')).toBe('')
    expect(slider).toHaveAttribute('aria-valuetext', 'ConfigNetworkPage.effortHigh')
    expect(rail.querySelectorAll('[data-filled]')).toHaveLength(5)
    expect(slider).toBeVisible()
    fireEvent.mouseDown(document.body)
    await waitFor(() => expect(screen.queryByRole('slider')).not.toBeInTheDocument())
    fireEvent.click(screen.getByTestId('selected-model'))
    expect(await screen.findByRole('slider')).toHaveAttribute('aria-valuetext', 'ConfigNetworkPage.effortHigh')
  })
})
