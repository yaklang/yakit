import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { BinaryFuzztagHexEditor } from '../BinaryFuzztagHexEditor'
import { type BinaryPacketSegment, packetTextToRawBytes, rawBytesToPacketText } from '../binaryFuzztag'

// jsdom 没有布局尺寸，只固定视口，保留真实网格的选区、键盘和虚拟滚动。
vi.mock('react-hex-editor', async (importOriginal) => {
  // vi.mock 工厂提权，模块类型无法用 import type 描述，显式豁免。
  // eslint-disable-next-line @typescript-eslint/consistent-type-imports
  const { UnstyledBaseHexEditor: Grid } = await importOriginal<typeof import('react-hex-editor')>()
  return {
    default: (props: React.ComponentProps<typeof Grid>) => (
      <Grid {...props} width={320} height={120} columns={4} rows={4} />
    ),
  }
})
vi.mock('@/hook/useTheme', () => ({ useTheme: () => ({ theme: 'light' }) }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))

afterEach(cleanup)

it('整包 HEX 拖选和右键不弹面板，键盘覆写后保留两列标记并跟随光标', async () => {
  const segments: BinaryPacketSegment[] = []
  const dataRef = { current: packetTextToRawBytes('A{{hexd(4243)}}', segments) }
  const onChange = vi.fn()
  const view = render(<BinaryFuzztagHexEditor dataRef={dataRef} packetSegments={segments} onChange={onChange} />)
  const byte = (index: number) => view.container.querySelector(`.byteValue[data-offset="${index}"]`)!
  const input = screen.getByRole('textbox')
  expect(byte(0).hasAttribute('data-segment')).toBe(false)
  fireEvent.mouseDown(byte(1))
  fireEvent.mouseMove(byte(2))
  fireEvent.mouseUp(byte(2))
  expect(input).toHaveValue('4243')
  fireEvent.contextMenu(byte(1))
  await new Promise(requestAnimationFrame)
  expect(screen.queryByTestId('hex-edit-pop')).toBeNull()

  fireEvent.click(byte(1))
  fireEvent.keyDown(input, { key: '5', keyCode: 53 })
  fireEvent.keyDown(input, { key: 'a', keyCode: 65 })
  expect(dataRef.current).toEqual(Uint8Array.of(0x41, 0x5a, 0x43))
  expect(onChange).toHaveBeenCalledTimes(1)
  expect(await screen.findByText('0x2 · {{hexd(...)}} [+1]')).toBeTruthy()
  expect(view.container.querySelectorAll('[data-offset][data-segment="hex"]')).toHaveLength(4)

  // 整包写回为明文时，即使字节相同也要清掉旧标签的标记。
  const updated: BinaryPacketSegment[] = []
  const text = rawBytesToPacketText(dataRef.current)
  expect(text).toBe('AZC')
  expect(packetTextToRawBytes(text, updated)).toEqual(dataRef.current)
  view.rerender(<BinaryFuzztagHexEditor dataRef={dataRef} packetSegments={updated} />)
  expect(view.container.querySelectorAll('[data-offset][data-segment]')).toHaveLength(0)
  fireEvent.contextMenu(byte(2))
  await new Promise(requestAnimationFrame)
  expect(screen.queryByTestId('hex-edit-pop')).toBeNull()
})

it('整包 HEX 滚动到新行后，HEX 和 ASCII 同步显示标签来源', async () => {
  const segments: BinaryPacketSegment[] = []
  const dataRef = { current: packetTextToRawBytes('x'.repeat(96) + '{{base64d(QUJDRA==)}}', segments) }
  const { container } = render(<BinaryFuzztagHexEditor dataRef={dataRef} packetSegments={segments} />)
  const body = container.querySelector('.hexEditorBody')!
  const marked = () => body.querySelectorAll('[data-segment="base64"]')
  expect(marked()).toHaveLength(0)
  Object.defineProperties(body, { clientHeight: { value: 96 }, scrollHeight: { value: 600 } })
  fireEvent.scroll(body, { target: { scrollTop: 504 } })
  await waitFor(() => expect(marked()).toHaveLength(8))
  fireEvent.click(body.querySelector('.asciiValue[data-offset="97"]')!)
  expect(await screen.findByText('0x61 · {{base64d(...)}} [+1]')).toBeTruthy()
})
