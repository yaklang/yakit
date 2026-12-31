import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CodeScanExtraParamsDrawer from '../CodeScanExtraParamsDrawer'

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))

vi.mock('@/components/yakitUI/YakitDrawer/YakitDrawer', () => ({
  YakitDrawer: ({ children, onClose }: { children: ReactNode; onClose: () => void }) => (
    <section>
      {children}
      <button type="button" onClick={onClose}>
        保存
      </button>
    </section>
  ),
}))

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

it('回填内存扫描开关，并保存用户切换后的值', async () => {
  const onSave = vi.fn()
  const { rerender } = render(
    <CodeScanExtraParamsDrawer extraParamsValue={{ Concurrency: 5, Memory: true }} visible onSave={onSave} />,
  )
  expect(screen.getByRole('switch')).toBeChecked()

  rerender(<CodeScanExtraParamsDrawer extraParamsValue={{ Concurrency: 5, Memory: false }} visible onSave={onSave} />)
  expect(screen.getByRole('switch')).not.toBeChecked()

  fireEvent.click(screen.getByRole('switch'))
  fireEvent.click(screen.getByRole('button', { name: '保存' }))
  await waitFor(() => expect(onSave).toHaveBeenCalledWith({ Concurrency: 5, Memory: true }))
})
