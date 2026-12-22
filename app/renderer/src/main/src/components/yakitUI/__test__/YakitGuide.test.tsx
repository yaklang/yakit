import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRef } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getLocalValue, setLocalValue } from '@/utils/kv'
import YakitGuide from '../YakitGuide/YakitGuide'
import type { YakitGuideRef, YakitGuideStep } from '../YakitGuide/type'

vi.mock('@/utils/kv', () => ({ getLocalValue: vi.fn(), setLocalValue: vi.fn() }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))

const steps: YakitGuideStep[] = [
  { target: '#first', title: '诊断', content: '检查模型' },
  { target: '#second', title: '新建', content: <span>拖拽文件</span>, locale: { last: '开始创建' } },
]

const guide = (inViewport: boolean) => (
  <>
    <button id="first" />
    <button id="second" />
    <YakitGuide cacheKey="guide" steps={steps} inViewport={inViewport} showSkipButton />
  </>
)

describe('YakitGuide', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getLocalValue).mockResolvedValue(undefined)
  })

  it('默认使用与 YakitPopover 一致的 16 × 8 像素箭头', async () => {
    render(guide(true))
    await screen.findByRole('alertdialog')
    const arrow = document.querySelector('.__floater__arrow svg')
    expect(arrow?.getAttribute('width')).toBe('16')
    expect(arrow?.getAttribute('height')).toBe('8')
  })

  it('同时可见的引导依次展示，其他实例不会重复展示已完成的同一引导', async () => {
    const seen = new Set<string>()
    vi.mocked(getLocalValue).mockImplementation(async (key) => seen.has(key))
    vi.mocked(setLocalValue).mockImplementation((key) => {
      seen.add(key)
    })
    render(
      <>
        <button id="first" />
        <button id="second" />
        <YakitGuide cacheKey="first" steps={[steps[0]]} />
        <YakitGuide cacheKey="second" steps={[steps[1]]} />
        <YakitGuide cacheKey="first" steps={[steps[0]]} />
      </>,
    )
    expect(await screen.findByText('检查模型')).toBeTruthy()
    expect(await screen.findAllByRole('alertdialog')).toHaveLength(1)
    fireEvent.click(screen.getByText('YakitGuide.last'))
    expect(await screen.findByText('拖拽文件')).toBeTruthy()
    expect([...seen]).toEqual(['first'])
    fireEvent.click(screen.getByText('开始创建'))
    await waitFor(() => expect(getLocalValue).toHaveBeenCalledTimes(3))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect([...seen]).toEqual(['first', 'second'])
  })

  it('一个引导缓存读取失败时不阻塞其他引导', async () => {
    vi.mocked(getLocalValue).mockRejectedValueOnce(new Error('缓存读取失败'))
    render(
      <>
        <button id="first" />
        <button id="second" />
        <YakitGuide cacheKey="first" steps={[steps[0]]} />
        <YakitGuide cacheKey="second" steps={[steps[1]]} />
      </>,
    )
    expect(await screen.findByText('拖拽文件')).toBeTruthy()
    expect(screen.queryByText('检查模型')).toBeNull()
    expect(setLocalValue).not.toHaveBeenCalled()
  })

  it('按顺序前进、后退，在最后一步完成并记录一次', async () => {
    render(
      <>
        <button id="first" />
        <button id="second" />
        <YakitGuide cacheKey="guide" steps={steps} />
      </>,
    )
    expect(await screen.findByText('检查模型')).toBeTruthy()
    expect(screen.getByText('1/2')).toBeTruthy()
    expect(screen.queryByText('YakitGuide.back')).toBeNull()
    fireEvent.click(screen.getByText('YakitGuide.next'))
    expect(await screen.findByText('拖拽文件')).toBeTruthy()
    expect(screen.getByText('2/2')).toBeTruthy()
    fireEvent.click(screen.getByText('YakitGuide.back'))
    fireEvent.click(await screen.findByText('YakitGuide.next'))
    expect(setLocalValue).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByText('开始创建'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(setLocalValue).toHaveBeenCalledExactlyOnceWith('guide', true)
  })

  it('读到已完成标记后只允许手动重播，关闭时记住选择', async () => {
    vi.mocked(getLocalValue).mockResolvedValue('true')
    const ref = createRef<YakitGuideRef>()
    render(
      <>
        <button id="first" />
        <YakitGuide ref={ref} cacheKey="guide" steps={steps} />
      </>,
    )
    await waitFor(() => expect(getLocalValue).toHaveBeenCalledWith('guide'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    act(() => ref.current?.replay())
    fireEvent.click(await screen.findByRole('button', { name: 'YakitGuide.close' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(setLocalValue).toHaveBeenLastCalledWith('guide', true)
  })

  it('仅在页面可见时启动，跳过后记录完成', async () => {
    const view = render(guide(false))
    expect(getLocalValue).not.toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    view.rerender(guide(true))
    fireEvent.click(await screen.findByText('YakitGuide.skip'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(setLocalValue).toHaveBeenCalledExactlyOnceWith('guide', true)
  })

  it('操作引导缓存读取失败时保持隐藏，页面再次可见时重试', async () => {
    vi.mocked(getLocalValue).mockRejectedValueOnce(new Error('缓存读取失败'))
    const view = render(guide(false))
    await act(async () => view.rerender(guide(true)))
    expect(getLocalValue).toHaveBeenCalledExactlyOnceWith('guide')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(setLocalValue).not.toHaveBeenCalled()

    view.rerender(guide(false))
    view.rerender(guide(true))
    expect(await screen.findByText('检查模型')).toBeTruthy()
    expect(getLocalValue).toHaveBeenCalledTimes(2)
  })

  it('切换页面时暂停引导，返回后从当前步骤继续', async () => {
    const view = render(guide(true))
    fireEvent.click(await screen.findByText('YakitGuide.next'))
    expect(await screen.findByText('拖拽文件')).toBeTruthy()
    view.rerender(guide(false))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(setLocalValue).not.toHaveBeenCalled()
    view.rerender(guide(true))
    expect(await screen.findByText('拖拽文件')).toBeTruthy()
    expect(screen.getByText('2/2')).toBeTruthy()
    fireEvent.click(screen.getByText('开始创建'))
    expect(setLocalValue).toHaveBeenCalledExactlyOnceWith('guide', true)
  })

  it('当前步骤目标未挂载或不可见时让出队列，不阻塞后续引导', async () => {
    render(
      <>
        <button id="first" />
        <YakitGuide cacheKey="missing" steps={[{ target: '#missing', title: '缺失', content: '缺失目标' }]} />
        <button id="hidden" style={{ display: 'none' }} />
        <YakitGuide cacheKey="hidden" steps={[{ target: '#hidden', title: '隐藏', content: '隐藏目标' }]} />
        <YakitGuide cacheKey="ready" steps={[steps[0]]} />
      </>,
    )
    expect(await screen.findByText('检查模型')).toBeTruthy()
    expect(screen.queryByText('缺失目标')).toBeNull()
    expect(screen.queryByText('隐藏目标')).toBeNull()
    await waitFor(() => expect(screen.getAllByRole('alertdialog')).toHaveLength(1))
  })

  it('当前步骤目标稍后挂载时继续展示', async () => {
    const lateGuide = (
      <>
        <YakitGuide cacheKey="late" steps={[{ target: '#late', title: '延迟', content: '延迟引导' }]} />
      </>
    )
    const view = render(lateGuide)
    await waitFor(() => expect(getLocalValue).toHaveBeenCalledWith('late'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    await act(async () => {
      view.rerender(
        <>
          <button id="late" />
          {lateGuide}
        </>,
      )
    })
    expect(await screen.findByText('延迟引导')).toBeTruthy()
  })

  it('展示中目标被隐藏时暂停并让出队列，重新显示后从当前步骤继续', async () => {
    render(guide(true))
    expect(await screen.findByText('检查模型')).toBeTruthy()
    const first = document.getElementById('first')!
    await act(async () => {
      first.style.display = 'none'
    })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(setLocalValue).not.toHaveBeenCalled()
    await act(async () => {
      first.style.display = ''
    })
    expect(await screen.findByText('检查模型')).toBeTruthy()
  })

  it('暂停期间同缓存其他实例完成后，恢复不再展示', async () => {
    const seen = new Set<string>()
    vi.mocked(getLocalValue).mockImplementation(async (key) => seen.has(key))
    vi.mocked(setLocalValue).mockImplementation((key) => {
      seen.add(key)
    })
    render(
      <>
        <button id="first" />
        <button id="second" />
        <YakitGuide cacheKey="shared" steps={[{ target: '#first', title: '第一实例', content: '第一引导' }]} />
        <YakitGuide cacheKey="shared" steps={[{ target: '#second', title: '第二实例', content: '第二引导' }]} />
      </>,
    )
    expect(await screen.findByText('第一引导')).toBeTruthy()
    const first = document.getElementById('first')!
    await act(async () => {
      first.style.display = 'none'
    })
    expect(await screen.findByText('第二引导')).toBeTruthy()
    fireEvent.click(await screen.findByText('YakitGuide.last'))
    await waitFor(() => expect(screen.queryByText('第二引导')).toBeNull())
    expect(seen.has('shared')).toBe(true)

    await act(async () => {
      first.style.display = ''
    })
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(screen.queryByText('第一引导')).toBeNull()
  })
})
