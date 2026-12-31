import { Form } from 'antd'
import { createRef } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key, i18n: { language: 'zh' } }),
}))
vi.mock('@/hook/useResultEmpty/SearchEmpty', () => ({ useEmptyImage: () => undefined }))
vi.mock('@/utils/kv', () => ({ setRemoteValue: vi.fn() }))
vi.mock('@/utils/notification', () => ({ yakitNotify: vi.fn(), success: vi.fn() }))
vi.mock('@/utils/clipboard', () => ({ setClipboardText: vi.fn() }))
vi.mock('../../utils', () => ({ onGetRemoteValuesBase: vi.fn(), onSetRemoteValuesBase: vi.fn() }))

import { YakitSelect } from '../YakitSelect'
import type { YakitBaseSelectRef } from '../YakitSelectType'
import { onGetRemoteValuesBase, onSetRemoteValuesBase } from '../../utils'
import { setRemoteValue } from '@/utils/kv'

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    matches: false,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
})
afterEach(() => vi.unstubAllGlobals())

const ADDRESS = '127.0.0.1'

function Fixture({ tabMovesFocus }: { tabMovesFocus?: boolean }) {
  const [form] = Form.useForm()
  const patterns = Form.useWatch('Patterns', form)
  return (
    <Form form={form}>
      <Form.Item name="Patterns" rules={[{ required: true }]}>
        <YakitSelect mode="tags" tabMovesFocus={tabMovesFocus} virtual={false} />
      </Form.Item>
      <input aria-label="Next field" />
      <output data-testid="patterns">{JSON.stringify(patterns ?? [])}</output>
    </Form>
  )
}

async function chooseAddress() {
  const input = screen.getByRole('combobox')
  await userEvent.click(input)
  fireEvent.change(input, { target: { value: ADDRESS } })
  const option = await screen.findByRole('option', { name: ADDRESS })
  fireEvent.click(option)
  await waitFor(() => expect(screen.getByTestId('patterns')).toHaveTextContent(JSON.stringify([ADDRESS])))
  return input
}

describe('YakitSelect native Tab navigation in forms', () => {
  it('只允许删除未选中的历史标签，保留当前值和缓存格式', async () => {
    const options = ['one', 'two'].map((value) => ({ label: value, value }))
    vi.mocked(onGetRemoteValuesBase).mockResolvedValue({ defaultValue: 'one,two', options })
    render(<YakitSelect mode="tags" cacheHistoryDataKey="history" value={['one']} virtual={false} />)
    await userEvent.click(screen.getByRole('combobox'))
    const remove = await screen.findByRole('button', { name: '删除选项' })
    expect(remove.closest('[role="option"]')).toHaveTextContent('two')
    fireEvent.click(remove)
    await waitFor(() => expect(screen.queryByRole('button', { name: '删除选项' })).toBeNull())
    expect(setRemoteValue).toHaveBeenCalledWith(
      'history',
      JSON.stringify({ options: [options[0]], defaultValue: 'one' }),
    )
  })

  it('读取历史失败时仍能使用页面选项，不改写当前值', async () => {
    vi.mocked(onGetRemoteValuesBase).mockRejectedValueOnce(new Error('offline'))
    const onChange = vi.fn()
    render(
      <YakitSelect cacheHistoryDataKey="history" options={[{ value: 'one' }]} virtual={false} onChange={onChange} />,
    )
    await userEvent.click(screen.getByRole('combobox'))
    expect(await screen.findByRole('option', { name: 'one' })).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('保存失败后保留已加载的历史选项', async () => {
    const ref = createRef<YakitBaseSelectRef>()
    const options = [{ value: 'one', label: 'one' }]
    vi.mocked(onGetRemoteValuesBase).mockResolvedValueOnce({ defaultValue: 'one', options })
    vi.mocked(onSetRemoteValuesBase).mockRejectedValueOnce(new Error('offline'))
    render(<YakitSelect ref={ref} cacheHistoryDataKey="history" />)
    const history = { defaultValue: ['one'], options }
    await waitFor(() => expect(ref.current?.onGetRemoteValues()).toEqual(history))
    await ref.current?.onSetRemoteValues(['two'])
    expect(onSetRemoteValuesBase).toHaveBeenCalledOnce()
    expect(ref.current?.onGetRemoteValues()).toEqual(history)
  })

  it('preserves a clicked tag on Tab and moves focus to the next field', async () => {
    render(<Fixture />)
    const input = await chooseAddress()
    expect(fireEvent.keyDown(input, { key: 'Tab', code: 'Tab', keyCode: 9, which: 9 })).toBe(true)
    expect(screen.getByTestId('patterns')).toHaveTextContent(JSON.stringify([ADDRESS]))
    await userEvent.tab()
    expect(screen.getByLabelText('Next field')).toHaveFocus()
    expect(screen.getByTestId('patterns')).toHaveTextContent(JSON.stringify([ADDRESS]))
  })

  it('allows fields to opt back into toggling the active tag on Tab', async () => {
    render(<Fixture tabMovesFocus={false} />)
    const input = await chooseAddress()
    expect(fireEvent.keyDown(input, { key: 'Tab', code: 'Tab', keyCode: 9, which: 9 })).toBe(false)
    await waitFor(() => expect(screen.getByTestId('patterns')).toHaveTextContent('[]'))
  })

  it('leaves Tab selection unchanged outside forms', async () => {
    const onChange = vi.fn()
    render(<YakitSelect mode="tags" virtual={false} onChange={onChange} />)
    const input = screen.getByRole('combobox')
    await userEvent.click(input)
    fireEvent.change(input, { target: { value: ADDRESS } })
    await screen.findByRole('option', { name: ADDRESS })
    fireEvent.keyDown(input, { key: 'Tab', code: 'Tab', keyCode: 9, which: 9 })
    expect(onChange).toHaveBeenCalledWith([ADDRESS], expect.anything())
  })

  it('still accepts tags with Enter', async () => {
    render(<Fixture tabMovesFocus />)
    const input = screen.getByRole('combobox')
    await userEvent.click(input)
    fireEvent.change(input, { target: { value: ADDRESS } })
    await screen.findByRole('option', { name: ADDRESS })
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13 })
    await waitFor(() => expect(screen.getByTestId('patterns')).toHaveTextContent(JSON.stringify([ADDRESS])))
  })
})
