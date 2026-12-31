import { fireEvent, render, screen } from '@testing-library/react'
import { Form } from 'antd'
import { expect, it, vi } from 'vitest'
import { YakitSwitch } from '../YakitSwitch'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

it('方向键切换开关，只有点击才触发 onClick', () => {
  const onClick = vi.fn()
  const onChange = vi.fn()
  render(<YakitSwitch defaultChecked onClick={onClick} onChange={onChange} showInnerText />)
  const control = screen.getByRole('switch')
  expect(control).toHaveTextContent('YakitSwitch.on')
  fireEvent.keyDown(control, { key: 'ArrowRight' })
  fireEvent.keyDown(control, { key: 'ArrowLeft' })
  expect(control).not.toBeChecked()
  fireEvent.keyDown(control, { key: 'ArrowLeft' })
  fireEvent.keyDown(control, { key: 'ArrowRight' })
  expect(control).toBeChecked()
  expect(onClick).not.toHaveBeenCalled()
  fireEvent.click(control)
  expect(control).not.toBeChecked()
  expect(onClick).toHaveBeenCalledOnce()
  expect(onChange.mock.calls.map(([checked]) => checked)).toEqual([false, true, false])
})

it('保留受控值、图标和表单禁用状态', () => {
  const onChange = vi.fn()
  render(
    <Form disabled>
      <YakitSwitch aria-label="禁用" onChange={onChange} />
      <YakitSwitch aria-label="加载" loading disabled={false} onChange={onChange} />
      <YakitSwitch aria-label="启用" checked showInnerIcon disabled={false} onChange={onChange} />
    </Form>,
  )
  expect(screen.getByRole('switch', { name: '禁用' })).toBeDisabled()
  expect(screen.getByRole('switch', { name: '加载' })).toBeDisabled()
  fireEvent.keyDown(screen.getByRole('switch', { name: '禁用' }), { key: 'ArrowRight' })
  fireEvent.keyDown(screen.getByRole('switch', { name: '加载' }), { key: 'ArrowRight' })
  expect(onChange).not.toHaveBeenCalled()
  const control = screen.getByRole('switch', { name: '启用' })
  expect(control.querySelector('svg')).toBeInTheDocument()
  fireEvent.click(control)
  expect(onChange).toHaveBeenCalledWith(false, expect.anything())
  expect(control).toBeChecked()
})
