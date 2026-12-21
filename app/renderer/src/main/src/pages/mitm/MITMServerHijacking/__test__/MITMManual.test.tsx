import type React from 'react'
import type { ComponentProps } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MITMManualHeardExtra } from '../MITMManual'

vi.mock('@/utils/editors', () => ({ NewHTTPPacketEditor: () => null }))
vi.mock('@/components/HTTPFlowTable/HTTPFlowTable', () => ({ availableColors: [] }))
vi.mock('@/utils/openWebsite', () => ({ openPacketNewWindow: vi.fn() }))
vi.mock('@/pages/mitm/MITMHacker/utils', () => ({
  grpcMITMDropRequestById: vi.fn(),
  grpcMITMDropResponseById: vi.fn(),
}))
vi.mock('@/utils/globalShortcutKey/events/page/yakEditor', () => ({ YakEditorOptionShortcutKey: {} }))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: 'zh' } }),
}))
vi.mock('@/components/yakitUI/YakitSelect/YakitSelect', () => {
  const Option = ({ children }: React.PropsWithChildren) => <div>{children}</div>
  const YakitSelect = ({ children }: React.PropsWithChildren) => <div>{children}</div>
  return { YakitSelect: Object.assign(YakitSelect, { Option }) }
})
vi.mock('@/components/yakitUI/YakitSwitch/YakitSwitch', () => ({ YakitSwitch: () => null }))
vi.mock('@/components/yakitUI/YakitTag/YakitTag', () => ({
  YakitTag: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  CopyComponents: () => null,
}))
vi.mock('@yakit-libs/yakit-ui-icons/outline', () => ({
  WandOutlined: () => <svg data-testid="wand" />,
}))

const baseProps: ComponentProps<typeof MITMManualHeardExtra> = {
  urlInfo: 'https://example.com',
  ipInfo: '127.0.0.1',
  status: 'hijacked',
  currentIsWebsocket: false,
  currentIsForResponse: false,
  hijackResponseType: 'all',
  setHijackResponseType: vi.fn(),
  traceInfo: {
    AvailableDNSServers: [],
    DurationMs: 0,
    DNSDurationMs: 0,
    ConnDurationMs: 0,
    TotalDurationMs: 0,
  },
  onDiscardRequest: vi.fn(),
  onSubmitData: vi.fn(),
  calloutColor: '',
  onSetCalloutColor: vi.fn(),
  beautifyTriggerRefresh: false,
  onSetBeautifyTrigger: vi.fn(),
  width: 600,
}

describe('MITMManualHeardExtra compact toolbar', () => {
  it('shows the beautify label at 600px and an icon-only button at 599px', () => {
    const onSetBeautifyTrigger = vi.fn()
    const view = render(<MITMManualHeardExtra {...baseProps} width={600} onSetBeautifyTrigger={onSetBeautifyTrigger} />)
    const button = () => screen.getByRole('button', { name: 'YakitButton.beautify' })
    expect(button()).toHaveTextContent('YakitButton.beautify')
    expect(screen.queryByTestId('wand')).toBeNull()
    fireEvent.click(button())
    expect(onSetBeautifyTrigger).toHaveBeenCalledExactlyOnceWith(true)

    view.rerender(<MITMManualHeardExtra {...baseProps} width={599} onSetBeautifyTrigger={onSetBeautifyTrigger} />)
    expect(button()).toHaveTextContent('')
    expect(button()).toContainElement(screen.getByTestId('wand'))
    fireEvent.click(button())
    expect(onSetBeautifyTrigger).toHaveBeenCalledTimes(2)
  })
})
