import { Form } from 'antd'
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
