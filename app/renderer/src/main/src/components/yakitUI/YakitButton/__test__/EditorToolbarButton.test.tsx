import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BeautifyButton, EditorToolbar } from '../EditorToolbarButton'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('@yakit-libs/yakit-ui-icons/outline', () => ({
  WandOutlined: () => <svg data-testid="wand" />,
}))

const getButton = () => screen.getByRole('button', { name: 'YakitButton.beautify' })
const getTooltipWrapper = (button: HTMLElement) => button.parentElement as HTMLElement

beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
})

describe('EditorToolbar', () => {
  it('provides the compact context and lets BeautifyButton override it', () => {
    const view = render(
      <EditorToolbar compact gap={8}>
        <BeautifyButton compact={false} />
        <BeautifyButton />
      </EditorToolbar>,
    )
    const toolbar = view.container.firstElementChild as HTMLElement
    expect(toolbar).toHaveStyle({ display: 'flex', gap: '8px', alignItems: 'center' })

    const [override, inherited] = screen.getAllByRole('button', { name: 'YakitButton.beautify' })
    expect(override).toHaveTextContent('YakitButton.beautify')
    expect(screen.getAllByTestId('wand')).toHaveLength(1)
    expect(inherited).toHaveTextContent('')
    expect(inherited).toContainElement(screen.getByTestId('wand'))
  })
})

describe('BeautifyButton', () => {
  it('shows the label without a tooltip outside compact mode and uses the icon with a tooltip in compact mode', async () => {
    const onClick = vi.fn()
    const view = render(<BeautifyButton onClick={onClick} />)
    const button = getButton()
    expect(button).toHaveTextContent('YakitButton.beautify')
    expect(screen.queryByTestId('wand')).toBeNull()
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledOnce()

    const wrapper = getTooltipWrapper(button)
    fireEvent.mouseEnter(wrapper)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150))
    })
    expect(screen.queryByRole('tooltip')).toBeNull()

    view.rerender(<BeautifyButton compact />)
    expect(button).toHaveTextContent('')
    expect(button).toContainElement(screen.getByTestId('wand'))

    fireEvent.mouseEnter(wrapper)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('YakitButton.beautify')
    fireEvent.mouseLeave(wrapper)
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
  })

  it('keeps the tooltip dismissible through the wrapper span when the button is disabled', async () => {
    const view = render(
      <EditorToolbar compact>
        <BeautifyButton />
      </EditorToolbar>,
    )
    const button = getButton()
    const wrapper = getTooltipWrapper(button)
    expect(wrapper.tagName).toBe('SPAN')
    expect(wrapper).toHaveStyle({ display: 'inline-flex' })

    fireEvent.mouseEnter(wrapper)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('YakitButton.beautify')

    view.rerender(
      <EditorToolbar compact>
        <BeautifyButton disabled />
      </EditorToolbar>,
    )
    expect(getButton()).toBeDisabled()
    fireEvent.mouseLeave(wrapper)
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())

    fireEvent.mouseEnter(wrapper)
    expect(await screen.findByRole('tooltip')).toHaveTextContent('YakitButton.beautify')
    fireEvent.mouseLeave(wrapper)
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
  })

  it('blurs the button on mouseUp', () => {
    render(<BeautifyButton compact />)
    const button = getButton()
    button.focus()
    expect(button).toHaveFocus()

    fireEvent.mouseUp(button)
    expect(button).not.toHaveFocus()
  })
})
