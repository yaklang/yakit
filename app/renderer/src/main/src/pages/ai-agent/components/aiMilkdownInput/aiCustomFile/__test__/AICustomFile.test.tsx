import '@/pages/ai-re-act/hooks/__test__/setupElectron'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AICustomFile } from '../AICustomFile'

const mocks = vi.hoisted(() => ({
  editable: false,
  selected: false,
  setAttrs: vi.fn(),
  src: '/test-images/ai/session/image.png',
  alt: 'test.png',
}))

vi.mock('@prosemirror-adapter/react', () => {
  const imageType = { name: 'image' }
  const createNode = (src: string, alt: string) => ({ type: imageType, attrs: { src, alt } })
  return {
    useNodeViewContext: () => {
      const docImages = [createNode(mocks.src, mocks.alt), createNode('/test-images/ai/session/other.png', 'other.png')]
      return {
        node: docImages[0],
        contentRef: { current: null },
        view: {
          editable: mocks.editable,
          state: {
            doc: {
              descendants: (callback: (node: (typeof docImages)[number]) => void) => docImages.forEach(callback),
            },
          },
        },
        selected: mocks.selected,
        setAttrs: mocks.setAttrs,
      }
    },
  }
})
vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => key }),
}))
vi.mock('@/utils/atomFileUrl', () => ({ toAtomFileUrl: (src: string) => `atom://${src}` }))
vi.mock('antd', async (importOriginal) => {
  // 模块类型无法用 import type 描述，显式豁免。
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  const actual = await importOriginal<typeof import('antd')>()
  const PreviewGroup = ({
    items = [],
    preview,
  }: {
    items?: Array<{ src: string; alt?: string }>
    preview?: {
      visible?: boolean
      current?: number
      onChange?: (current: number) => void
      onVisibleChange?: (visible: boolean) => void
    }
  }) => {
    if (!preview?.visible || !items.length) return null
    const current = Math.min(Math.max(preview.current ?? 0, 0), items.length - 1)
    return (
      <div role="dialog">
        <img src={items[current].src} alt="preview" />
        <button type="button" onClick={() => preview.onChange?.(Math.max(0, current - 1))}>
          上一张
        </button>
        <button type="button" onClick={() => preview.onChange?.(Math.min(items.length - 1, current + 1))}>
          下一张
        </button>
        <button type="button" onClick={() => preview.onVisibleChange?.(false)}>
          关闭
        </button>
      </div>
    )
  }
  return {
    ...actual,
    Image: Object.assign(() => null, { PreviewGroup }),
  }
})
vi.mock('../AICustomFile.module.scss', () => ({
  default: {
    'ai-custom-file': 'ai-custom-file',
    'ai-custom-file-readonly': 'ai-custom-file-readonly',
    'ai-custom-file-selected': 'ai-custom-file-selected',
    'ai-custom-file-update': 'ai-custom-file-update',
    'image-preview-trigger': 'image-preview-trigger',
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
    const trigger = screen.getByRole('button', { name: 'test.png' })
    const thumbnail = screen.getByRole('img', { name: 'test.png' })
    expect(trigger).toContainElement(thumbnail)
    expect(thumbnail).toHaveAttribute('src', 'atom:///test-images/ai/session/image.png')
    expect(trigger.closest('.ai-custom-file')).toHaveClass('ai-custom-file-readonly')

    fireEvent.click(trigger)
    const dialog = screen.getByRole('dialog', { hidden: true })
    expect(dialog.querySelector('img')).toHaveAttribute('src', 'atom:///test-images/ai/session/image.png')

    fireEvent.click(screen.getByRole('button', { name: '关闭', hidden: true }))
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument()
  })

  it.each(['{Enter}', ' '])('只读消息图片可通过键盘（%s）打开预览', async (key) => {
    renderFile()
    const trigger = screen.getByRole('button', { name: 'test.png' })
    expect(trigger).toHaveAttribute('type', 'button')
    trigger.focus()
    await userEvent.keyboard(key)
    expect(screen.getByRole('dialog', { hidden: true })).toBeInTheDocument()
  })

  it('多张图片预览时支持切换到上一张/下一张', () => {
    renderFile()
    fireEvent.click(screen.getByRole('button', { name: 'test.png' }))
    expect(screen.getByRole('dialog', { hidden: true }).querySelector('img')).toHaveAttribute(
      'src',
      'atom:///test-images/ai/session/image.png',
    )

    fireEvent.click(screen.getByRole('button', { name: '下一张', hidden: true }))
    expect(screen.getByRole('dialog', { hidden: true }).querySelector('img')).toHaveAttribute(
      'src',
      'atom:///test-images/ai/session/other.png',
    )

    fireEvent.click(screen.getByRole('button', { name: '上一张', hidden: true }))
    expect(screen.getByRole('dialog', { hidden: true }).querySelector('img')).toHaveAttribute(
      'src',
      'atom:///test-images/ai/session/image.png',
    )
  })

  it('编辑态图片点击同样展示完整图片', () => {
    mocks.editable = true
    renderFile()
    const trigger = screen.getByRole('button', { name: 'test.png' })
    const thumbnail = screen.getByRole('img', { name: 'test.png' })
    expect(trigger.closest('.ai-custom-file')).toHaveClass('ai-custom-file')
    expect(trigger.closest('.ai-custom-file')).not.toHaveClass('ai-custom-file-readonly')

    fireEvent.click(trigger)
    expect(screen.getByRole('dialog', { hidden: true }).querySelector('img')).toBeInTheDocument()
  })
})
