import type React from 'react'
import type * as Hooks from 'ahooks'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BottomEditorDetails } from '../BottomEditorDetails'

const mocks = vi.hoisted(() => ({
  headerWidth: 600,
  auditExecuting: false,
  yakitNotify: vi.fn(),
}))

vi.mock('ahooks', async (original) => ({
  ...(await original<typeof Hooks>()),
  useSize: () => ({ width: mocks.headerWidth, height: 32 }),
}))
vi.mock('@/pages/yakRunnerAuditCode/hooks/useStore', () => ({
  default: () => ({ projectName: 'demo-project', auditExecuting: mocks.auditExecuting }),
}))
vi.mock('@/pages/yakRunnerAuditCode/hooks/useDispatcher', () => ({
  default: () => ({ setAuditRule: vi.fn() }),
}))
vi.mock('@/utils/globalShortcutKey/events/useShortcutKeyTrigger', () => ({ default: () => {} }))
vi.mock('../RuleEditorBox/RuleEditorBox', () => ({ RuleEditorBox: () => null }))
vi.mock('../HoleDispose/HoleDispose', () => ({ HoleDispose: () => null }))
vi.mock('@/pages/risks/YakitRiskTable/YakitRiskTable', () => ({ RightBugAuditResult: () => null }))
vi.mock('@/utils/openWebsite', () => ({ openSSARiskNewWindow: vi.fn() }))
vi.mock('@/utils/notification', () => ({ yakitNotify: mocks.yakitNotify, failed: vi.fn() }))
vi.mock('@/pages/yakRunnerAuditHole/YakitAuditHoleTable/utils', () => ({ openAIForge: vi.fn() }))
vi.mock('@/pages/yakRunnerAuditCode/auditCodeRuleGenAiBridge', () => ({
  AUDIT_CODE_RULE_GEN_AI_PAGE_ID: 'audit-rule-gen',
  registerAuditCodeRuleEditorGetter: () => () => {},
  unescapeLikelyJsonEscapedText: (v: string) => v,
}))
vi.mock('@/pages/yakRunner/YakRunnerCasualCodeReplaceReviewOverlay', () => ({
  YakRunnerCasualCodeReplaceReviewOverlay: () => null,
}))
vi.mock('@/pages/yakRunner/yakRunnerAiCodeApplyBridge', () => ({
  registerYakRunnerPageCasualCodeReplaceReview: () => () => {},
  registerYakRunnerPageGetActiveCodeString: () => () => {},
}))
vi.mock('@/pages/yakRunner/yakRunnerAiCodePatchApply', () => ({ syncYakRunnerPatchWorkingDraft: vi.fn() }))
vi.mock('@/utils/tool', () => ({ JSONParseLog: JSON.parse }))
vi.mock('@/components/yakitUI/YakitEmpty/YakitEmpty', () => ({ YakitEmpty: () => null }))
vi.mock('@yakit-libs/yakit-ui-icons/outline', () => ({
  XOutlined: () => <svg data-testid="x-icon" />,
  WandOutlined: () => <svg data-testid="wand" />,
}))
vi.mock('@yakit-libs/yakit-ui-icons/oldicon', () => ({
  PaperAirplaneIcon: () => <svg data-testid="send-icon" />,
}))

const baseProps = {
  isShowEditorDetails: false,
  setEditorDetails: vi.fn(),
  showItem: 'ruleEditor' as const,
  setShowItem: vi.fn(),
}

beforeEach(() => {
  mocks.headerWidth = 600
  mocks.auditExecuting = false
  mocks.yakitNotify.mockReset()
})

describe('BottomEditorDetails compact toolbar', () => {
  it('switches the rule-editor beautify button at the 600px threshold', () => {
    const view = render(<BottomEditorDetails {...baseProps} />)
    const button = () => screen.getByRole('button', { name: 'YakitButton.beautify' })
    expect(button()).toHaveTextContent('YakitButton.beautify')
    expect(screen.queryByTestId('wand')).toBeNull()

    mocks.headerWidth = 599
    view.rerender(<BottomEditorDetails {...baseProps} />)
    expect(button()).toHaveTextContent('')
    expect(button()).toContainElement(screen.getByTestId('wand'))
    fireEvent.click(button())
    expect(mocks.yakitNotify).toHaveBeenCalledWith('warning', '未找到规则内容，无法进行AI美化')
  })

  it('keeps the compact beautify action disabled while auditing', () => {
    mocks.headerWidth = 599
    mocks.auditExecuting = true
    render(<BottomEditorDetails {...baseProps} />)
    const button = screen.getByRole('button', { name: 'YakitButton.beautify' })
    expect(button).toBeDisabled()
    expect(button).toContainElement(screen.getByTestId('wand'))
  })
})
