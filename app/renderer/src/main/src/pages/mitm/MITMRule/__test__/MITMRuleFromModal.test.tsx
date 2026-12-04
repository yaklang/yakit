import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { failed } from '@/utils/notification'
import type { MITMContentReplacerRule } from '../MITMRuleType'
import { MITMRuleFromModal } from '../MITMRuleFromModal'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
    i18nRefresh: 0,
  }),
}))
vi.mock('@/utils/notification', () => ({ failed: vi.fn(), success: vi.fn(), warn: vi.fn() }))
vi.mock('../MITMRule', () => ({ colorSelectNode: () => null }))
vi.mock('../RegexTester', () => ({ RegexTester: () => null }))
vi.mock('@/components/yakitUI/YakitEditor/YakitEditor', () => ({ YakitEditor: () => null }))
vi.mock('@/components/yakitUI/YakitModal/YakitModal', () => ({
  YakitModal: (props: any) =>
    props.open ? (
      <div>
        <button data-testid="rule-modal-ok" onClick={props.onOk}>
          ok
        </button>
        {props.children}
      </div>
    ) : null,
}))

const makeRule = (patch: Partial<MITMContentReplacerRule> = {}): MITMContentReplacerRule => ({
  Id: 1,
  Index: 1,
  Rule: 'jsonp',
  SecondaryStages: [{ Regexp: 'jsonp', ResultTemplate: '', Joiner: '' }],
  ExactMatch: false,
  RegexpGroups: [],
  RegexpResultTemplate: '',
  NoReplace: false,
  Result: '',
  EffectiveURL: '',
  Color: '',
  EnableForRequest: false,
  EnableForResponse: true,
  EnableForBody: true,
  EnableForHeader: true,
  EnableForURI: false,
  ExtraRepeat: false,
  Drop: false,
  ExtraTag: [],
  Disabled: false,
  VerboseName: '测试',
  ExtraHeaders: [{ Header: 'Authorization', Value: 'Bearer test' }],
  ExtraCookies: [],
  ...patch,
})

const renderModal = (rule: MITMContentReplacerRule) => {
  const onSave = vi.fn()
  const { container } = render(
    <MITMRuleFromModal
      ruleUse="mitm"
      rules={[rule]}
      modalVisible
      isEdit
      currentItem={rule}
      onClose={vi.fn()}
      onSave={onSave}
    />,
  )
  return { container, onSave }
}

const removeTag = async (container: HTMLElement, text: string) => {
  const closeIcon = container.querySelector('.ant-tag-close-icon')
  expect(closeIcon).not.toBeNull()
  fireEvent.click(closeIcon as Element)
  await waitFor(() => expect(screen.queryByText(text)).not.toBeInTheDocument())
}

const switchResultType = (container: HTMLElement, value: 1 | 2) => {
  const radio = container.querySelector(`input[type="radio"][value="${value}"]`)
  expect(radio).not.toBeNull()
  fireEvent.click(radio as Element)
}

describe('MITMRuleFromModal Header 删除保存', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    })
  })

  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('删除 Header 后切到文本再保存，不应把 Header 写回', async () => {
    const { container, onSave } = renderModal(makeRule())

    expect(screen.getByText('Authorization')).toBeInTheDocument()

    await removeTag(container, 'Authorization')
    switchResultType(container, 1)

    fireEvent.click(screen.getByTestId('rule-modal-ok'))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0].ExtraHeaders).toEqual([])
  })

  it('删除 Header 后直接保存，ExtraHeaders 为空', async () => {
    const { container, onSave } = renderModal(makeRule())

    await removeTag(container, 'Authorization')

    fireEvent.click(screen.getByTestId('rule-modal-ok'))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0].ExtraHeaders).toEqual([])
  })

  it('在文本页修改 Result 后切到 HTTP Header/Cookie 保存，Result 不应回退', async () => {
    const { container, onSave } = renderModal(makeRule({ Result: 'old-result', ExtraHeaders: [] }))

    const resultInput = await screen.findByPlaceholderText('MITMRuleFromModal.enter_content_to_replace_tip')
    fireEvent.change(resultInput, { target: { value: 'new-result' } })
    switchResultType(container, 2)

    fireEvent.click(screen.getByTestId('rule-modal-ok'))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0].Result).toBe('new-result')
  })

  it('删除 Cookie 后切到文本再保存，ExtraCookies 为空且退出替换模式', async () => {
    const { container, onSave } = renderModal(
      makeRule({
        ExtraHeaders: [],
        ExtraCookies: [
          {
            Key: 'session',
            Value: 'abc',
            Path: '/',
            Domain: '',
            Expires: 0,
            MaxAge: 0,
            Secure: false,
            HttpOnly: false,
            SameSiteMode: 'default',
          },
        ],
      }),
    )

    expect(screen.getByText('session')).toBeInTheDocument()

    await removeTag(container, 'session')
    switchResultType(container, 1)

    fireEvent.click(screen.getByTestId('rule-modal-ok'))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls[0][0].ExtraCookies).toEqual([])
    expect(onSave.mock.calls[0][0].NoReplace).toBe(true)
  })

  it('保存抛异常时提示错误，不再静默吞掉', async () => {
    const { onSave } = renderModal(makeRule())
    onSave.mockImplementation(() => {
      throw new Error('save failed')
    })

    fireEvent.click(screen.getByTestId('rule-modal-ok'))

    await waitFor(() => expect(failed).toHaveBeenCalledWith('YakitNotification.saveFailed'))
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('必填项校验失败时不调用 onSave，也不提示保存失败', async () => {
    const { onSave } = renderModal(makeRule({ SecondaryStages: [], Rule: '' }))

    fireEvent.click(screen.getByTestId('rule-modal-ok'))

    await waitFor(() => expect(screen.getByText('YakitForm.requiredField')).toBeInTheDocument())
    expect(onSave).not.toHaveBeenCalled()
    expect(failed).not.toHaveBeenCalled()
  })
})
