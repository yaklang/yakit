import '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AICustomFile } from '../AICustomFile'

const mocks = vi.hoisted(() => ({
  editable: false,
  selected: false,
  setAttrs: vi.fn(),
  src: '/test-images/ai/session/image.png',
  alt: 'test.png',
}))

vi.mock('@prosemirror-adapter/react', () => ({
  useNodeViewContext: () => ({
    node: { attrs: { src: mocks.src, alt: mocks.alt } },
    contentRef: { current: null },
    view: { editable: mocks.editable },
    selected: mocks.selected,
    setAttrs: mocks.setAttrs,
  }),
}))
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('@/utils/atomFileUrl', () => ({ toAtomFileUrl: (src: string) => `atom://${src}` }))
vi.mock('antd', async (importOriginal) => {
  // 模块类型无法用 import type 描述，显式豁免。
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  const actual = await importOriginal<typeof import('antd')>()
  return {
    ...actual,
    Image: ({
      src,
      preview,
    }: {
      src: string
      preview?: { visible?: boolean; src?: string; onVisibleChange?: (visible: boolean) => void }
    }) =>
      preview?.visible ? (
        <div role="dialog">
          <img src={preview.src || src} alt="preview" />
          <button type="button" onClick={() => preview.onVisibleChange?.(false)}>
            关闭
          </button>
        </div>
      ) : null,
  }
})
vi.mock('../AICustomFile.module.scss', () => ({
  default: {
    'ai-custom-file': 'ai-custom-file',
    'ai-custom-file-readonly': 'ai-custom-file-readonly',
    'ai-custom-file-selected': 'ai-custom-file-selected',
    'ai-custom-file-update': 'ai-custom-file-update',
    progress: 'progress',
  },
}))

const renderFile = () => render(<AICustomFile sessionId="session" chatDataStoreKey="ai" />)

beforeEach(() => {
  mocks.editable = false
  mocks.selected = false
  mocks.setAttrs.mockClear()
})

describe('AICustomFile 图片展示与预览', () => {
  it('只读消息图片展示缩略图，点击后展示完整图片', () => {
    renderFile()
    const thumbnail = screen.getByRole('img', { name: 'test.png' })
    expect(thumbnail).toHaveAttribute('src', 'atom:///test-images/ai/session/image.png')
    expect(thumbnail.parentElement).toHaveClass('ai-custom-file-readonly')

    fireEvent.click(thumbnail)
    const dialog = screen.getByRole('dialog', { hidden: true })
    expect(dialog.querySelector('img')).toHaveAttribute('src', 'atom:///test-images/ai/session/image.png')

    fireEvent.click(screen.getByRole('button', { name: '关闭', hidden: true }))
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument()
  })

  it('编辑态图片点击同样展示完整图片', () => {
    mocks.editable = true
    renderFile()
    const thumbnail = screen.getByRole('img', { name: 'test.png' })
    expect(thumbnail.parentElement).toHaveClass('ai-custom-file')
    expect(thumbnail.parentElement).not.toHaveClass('ai-custom-file-readonly')

    fireEvent.click(thumbnail)
    expect(screen.getByRole('dialog', { hidden: true }).querySelector('img')).toBeInTheDocument()
  })
})
