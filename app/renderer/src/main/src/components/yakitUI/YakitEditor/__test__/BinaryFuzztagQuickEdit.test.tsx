import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createInstance } from 'i18next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import en from '@/locales/en/yakitUi.json'
import zh from '@/locales/zh/yakitUi.json'
import zhTW from '@/locales/zh-TW/yakitUi.json'
import { BinaryFuzztagQuickEdit } from '../BinaryFuzztagQuickEdit'

const i18n = createInstance()
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: i18n.t.bind(i18n) }) }))
vi.mock('@/hook/useResultEmpty/SearchEmpty', () => ({ useEmptyImage: () => '' }))
vi.mock('../../YakitPopover/YakitPopover', () => ({
  YakitPopover: ({ content }: { content: React.ReactNode }) => content,
}))

afterEach(cleanup)
beforeEach(async () => {
  await i18n.init({
    lng: 'zh',
    fallbackLng: false,
    defaultNS: 'yakitUi',
    resources: { en: { yakitUi: en }, zh: { yakitUi: zh }, 'zh-TW': { yakitUi: zhTW } },
    interpolation: { escapeValue: false },
  })
})

const selectKind = async (kind: HTMLElement, label: string) => {
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'HEX' })).toHaveFocus())
  act(() => kind.focus())
  fireEvent.keyDown(kind, { key: 'Enter' })
  fireEvent.click(await screen.findByRole('option', { name: label }))
}

const renderQuickEdit = (data = [0x48, 0x69]) => {
  const onApply = vi.fn().mockResolvedValue(undefined)
  const onAdvanced = vi.fn()
  const onClose = vi.fn()
  const onDelete = vi.fn()
  render(
    <BinaryFuzztagQuickEdit
      anchor={{ top: 10, left: 10, width: 30, height: 12 }}
      initialData={Uint8Array.from(data)}
      initialKind="hex"
      onApply={onApply}
      onAdvanced={onAdvanced}
      onDelete={onDelete}
      onClose={onClose}
    />,
  )
  return {
    hex: screen.getByRole('textbox', { name: 'HEX' }),
    text: screen.getByRole('textbox', { name: i18n.t('YakitEditor.binaryLosslessText') }),
    base64: screen.getByRole('textbox', { name: 'Base64' }),
    save: screen.getByRole('button', { name: i18n.t('YakitEditor.binaryQuickApply') }),
    kind: screen.getByRole('combobox', { name: i18n.t('YakitEditor.binaryTagType') }),
    onApply,
    onAdvanced,
    onClose,
    onDelete,
  }
}

describe('Web Fuzzer 二进制三栏快编', () => {
  it('同时显示三种表示，非 UTF-8 字节锁定无损文本栏防损坏', async () => {
    const { hex, text, base64, save, onApply } = renderQuickEdit()
    expect(hex).toHaveValue('4869')
    expect(text).toHaveValue('Hi')
    expect(base64).toHaveValue('SGk=')

    fireEvent.change(hex, { target: { value: 'FF 00' } })
    expect(base64).toHaveValue('/wA=')
    expect(text).toBeDisabled()
    expect(text).toHaveValue('<非 UTF-8 二进制 2B>')
    expect(screen.getByText('已锁定防损坏')).toBeInTheDocument()

    fireEvent.change(base64, { target: { value: 'DQo=' } })
    expect(hex).toHaveValue('0d0a')
    expect(text).not.toBeDisabled()
    expect(text).toHaveValue('\\x0d\\x0a')

    fireEvent.change(text, { target: { value: 'A\\x00' } })
    expect(hex).toHaveValue('4100')
    expect(base64).toHaveValue('QQA=')
    fireEvent.click(save)
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(Uint8Array.of(0x41, 0), 'hex'))
  })

  it('编码无效时保留输入与上次有效预览，阻止写回', () => {
    const { hex, text, base64, save, onApply } = renderQuickEdit()
    fireEvent.change(hex, { target: { value: '4' } })
    expect(hex).toHaveValue('4')
    expect(base64).toHaveValue('SGk=')
    expect(text).toHaveValue('Hi')
    expect(screen.getByRole('alert')).toHaveTextContent('编码格式无效')
    expect(save).toBeDisabled()
    fireEvent.click(save)
    expect(onApply).not.toHaveBeenCalled()
  })

  it('把有效草稿带到 HEX 编辑器，取消时不写回', async () => {
    const { base64, kind, onAdvanced, onApply, onClose } = renderQuickEdit([])
    expect(base64).toHaveValue('')
    fireEvent.change(base64, { target: { value: 'AA==' } })
    await selectKind(kind, '{{base64d(...)}}')
    fireEvent.click(screen.getByRole('button', { name: i18n.t('YakitEditor.binaryQuickAdvanced') }))
    expect(onAdvanced).toHaveBeenCalledWith(Uint8Array.of(0), 'base64')
    expect(onApply).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: i18n.t('YakitEditor.binaryQuickClose') }))
    expect(onClose).toHaveBeenCalledExactlyOnceWith(true)
    expect(onApply).not.toHaveBeenCalled()
  })

  it('常用字节更新三栏，切换标签类型后按新类型写回', async () => {
    const { hex, text, base64, kind, save, onApply } = renderQuickEdit()
    fireEvent.click(screen.getByRole('button', { name: '"admin"' }))
    expect(hex).toHaveValue('61646d696e')
    expect(text).toHaveValue('admin')
    expect(base64).toHaveValue('YWRtaW4=')
    expect(screen.getByText('5 B')).toBeInTheDocument()

    await selectKind(kind, '{{unquote(...)}}')
    fireEvent.click(save)
    await waitFor(() => expect(onApply).toHaveBeenCalledWith(Uint8Array.of(0x61, 0x64, 0x6d, 0x69, 0x6e), 'unquote'))
  })

  it('删除只触发删除动作，不保存未提交的草稿', () => {
    const { hex, onApply, onDelete } = renderQuickEdit()
    fireEvent.change(hex, { target: { value: '00' } })
    fireEvent.click(screen.getByRole('button', { name: i18n.t('YakitEditor.binaryQuickDelete') }))
    expect(onDelete).toHaveBeenCalledOnce()
    expect(onApply).not.toHaveBeenCalled()
  })

  it('在无损文本栏分步输入多字节 UTF-8 或非 UTF-8 转义时不立即锁死，失焦后仍非 UTF-8 再锁定', () => {
    const { hex, text, base64 } = renderQuickEdit([])
    fireEvent.change(text, { target: { value: '\\xe4' } })
    expect(text).not.toBeDisabled()
    expect(text).toHaveValue('\\xe4')
    expect(hex).toHaveValue('e4')

    fireEvent.change(text, { target: { value: '\\xe4\\xb8\\xad' } })
    expect(text).not.toBeDisabled()
    expect(hex).toHaveValue('e4b8ad')
    expect(base64).toHaveValue('5Lit')

    fireEvent.change(text, { target: { value: '\\xff' } })
    expect(text).not.toBeDisabled()
    expect(text).toHaveValue('\\xff')
    fireEvent.blur(text)
    expect(text).toBeDisabled()
    expect(text).toHaveValue('<非 UTF-8 二进制 1B>')
  })

  it.each([
    ['en', en.YakitEditor, '<Non-UTF-8 binary, 1 B>'],
    ['zh-TW', zhTW.YakitEditor, '<非 UTF-8 二進位 1B>'],
  ] as const)('在 %s 下翻译占位符、非 UTF-8 提示与校验错误', async (language, copy, expectedSummary) => {
    await i18n.changeLanguage(language)
    const { hex, text, base64 } = renderQuickEdit([0xff])
    expect(hex).toHaveAttribute('placeholder', copy.binaryQuickHexPlaceholder)
    expect(text).toHaveAttribute('placeholder', copy.binaryQuickTextPlaceholder)
    expect(base64).toHaveAttribute('placeholder', copy.binaryQuickBase64Placeholder)
    expect(text).toHaveValue(expectedSummary)
    expect(screen.getByText(copy.binaryQuickTextLocked)).toBeInTheDocument()
    fireEvent.change(hex, { target: { value: '4' } })
    expect(screen.getByRole('alert')).toHaveTextContent(copy.binaryWorkspaceInvalidEncoding)
  })
})
