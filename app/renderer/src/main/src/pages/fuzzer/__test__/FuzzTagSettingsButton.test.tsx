import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { FuzzTagSettingsButton } from '../FuzzTagSettingsButton'

afterEach(cleanup)

it('关闭 FuzzTag 浮窗后，重新移入按钮才显示悬停提示', async () => {
  render(<FuzzTagSettingsButton content="settings" icon={<svg />} />)
  const button = screen.getByRole('button', { name: 'FuzzTag' })
  fireEvent.mouseEnter(button)
  await waitFor(() => expect(button).toHaveClass('ant-tooltip-open'))
  fireEvent.click(button)
  await screen.findByText('settings')
  expect(button.parentElement).toHaveClass('ant-popover-open')
  expect(button).not.toHaveClass('ant-tooltip-open')
  fireEvent.mouseLeave(button)
  fireEvent.mouseDown(document.body)
  await waitFor(() => expect(button.parentElement).not.toHaveClass('ant-popover-open'))
  expect(button).not.toHaveClass('ant-tooltip-open')
  fireEvent.mouseEnter(button)
  await waitFor(() => expect(button).toHaveClass('ant-tooltip-open'))
})

it('浮窗打开期间悬停移出移入不影响浮窗，点击按钮关闭后不立即弹出悬停提示', async () => {
  render(<FuzzTagSettingsButton content="settings" icon={<svg />} />)
  const button = screen.getByRole('button', { name: 'FuzzTag' })
  fireEvent.mouseEnter(button)
  await waitFor(() => expect(button).toHaveClass('ant-tooltip-open'))
  fireEvent.click(button)
  await screen.findByText('settings')
  expect(button.parentElement).toHaveClass('ant-popover-open')

  fireEvent.mouseLeave(button)
  expect(button.parentElement).toHaveClass('ant-popover-open')
  expect(button).not.toHaveClass('ant-tooltip-open')
  fireEvent.mouseEnter(button)
  expect(button.parentElement).toHaveClass('ant-popover-open')
  expect(button).not.toHaveClass('ant-tooltip-open')

  fireEvent.click(button)
  await waitFor(() => expect(button.parentElement).not.toHaveClass('ant-popover-open'))
  expect(button).not.toHaveClass('ant-tooltip-open')
  fireEvent.mouseLeave(button)
  fireEvent.mouseEnter(button)
  await waitFor(() => expect(button).toHaveClass('ant-tooltip-open'))
})

it('不传图标时显示 FuzzTag 文本按钮', () => {
  render(<FuzzTagSettingsButton content="settings" />)
  expect(screen.getByRole('button', { name: 'FuzzTag' })).toHaveTextContent('FuzzTag')
})
