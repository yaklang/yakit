import React from 'react'
import { ipcRendererMock, resetIpcMocks } from '../../hooks/__test__/setupElectron'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AIModelConfig } from '@/pages/ai-agent/aiModelList/utils'
import { ModelContextSettings } from '../ModelContextSettings'

const engine = vi.hoisted(() => ({ getSessionExecute: vi.fn(), saveModelThreshold: vi.fn() }))
vi.mock('../../hooks/ChatMultiSessionController', () => ({ globalSessionEngine: engine }))
vi.mock('@/i18n/useI18nNamespaces', () => ({ useI18nNamespaces: () => ({ t: (key: string) => key }) }))
vi.mock('antd', () => ({
  Form: { Item: ({ children }: any) => children },
  Space: ({ children }: any) => children,
}))
vi.mock('@/components/yakitUI/YakitButton/YakitButton', () => ({
  YakitButton: ({ children, disabled, onClick }: any) => (
    <button disabled={disabled} onClick={onClick}>
      {children}
    </button>
  ),
}))
vi.mock('@/components/yakitUI/YakitInputNumber/YakitInputNumber', () => ({
  YakitInputNumber: ({ value, disabled, onChange }: any) => (
    <input type="number" value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.valueAsNumber)} />
  ),
}))

const model = { ModelName: 'primary', ContextOwnerId: 'owner' } as AIModelConfig
const context = {
  ContextKey: 'key',
  Model: 'primary',
  Provider: 'provider',
  ThresholdTokens: '300000',
  MinimumThresholdTokens: '100000',
}
const edit = async () => {
  const input = await screen.findByRole('spinbutton')
  const save = screen.getByText('AIChatSetting.modelSave')
  expect(save).toBeDisabled()
  fireEvent.change(input, { target: { value: '150000' } })
  fireEvent.click(save)
}
beforeEach(() => {
  resetIpcMocks()
  engine.getSessionExecute.mockReset().mockReturnValue(false)
  engine.saveModelThreshold.mockReset()
})
afterEach(cleanup)

describe('model context settings', () => {
  it('uses the returned model identity and raw tokens for offline saves, preserving automatic mode', async () => {
    ipcRendererMock.invoke
      .mockResolvedValueOnce(context)
      .mockResolvedValueOnce({ ...context, ThresholdTokens: '150000' })
    render(<ModelContextSettings model={model} sessionId="" />)
    await edit()
    expect(await screen.findByText('AIChatSetting.modelSaved')).toBeDisabled()
    expect(ipcRendererMock.invoke).toHaveBeenNthCalledWith(1, 'GetAIModelContext', { Config: model })
    expect(ipcRendererMock.invoke).toHaveBeenNthCalledWith(2, 'SetAIModelContext', {
      ContextKey: 'key',
      Model: 'primary',
      Provider: 'provider',
      ThresholdTokens: 150000,
    })
  })

  it('re-reads after a failed hotpatch without replaying it or sending an offline write', async () => {
    engine.getSessionExecute.mockReturnValue(true)
    engine.saveModelThreshold.mockRejectedValueOnce(new Error('changed'))
    ipcRendererMock.invoke
      .mockResolvedValueOnce(context)
      .mockResolvedValueOnce({ ...context, ThresholdTokens: '450000' })
    render(<ModelContextSettings model={model} sessionId="active" />)
    await edit()
    fireEvent.click(await screen.findByText('AIChatSetting.modelRefresh'))
    expect(await screen.findByRole('spinbutton')).toHaveValue(450000)
    expect(engine.saveModelThreshold).toHaveBeenCalledWith('active', 'key', 150000)
    expect(engine.saveModelThreshold).toHaveBeenCalledTimes(1)
    expect(ipcRendererMock.invoke.mock.calls.map(([method]) => method)).toEqual([
      'GetAIModelContext',
      'GetAIModelContext',
    ])
  })

  it('ignores a slow read from the previous provider of a same-name model', async () => {
    let finish!: (data: typeof context) => void
    ipcRendererMock.invoke
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve
        }),
      )
      .mockResolvedValueOnce({ ...context, ContextKey: 'other', ThresholdTokens: '225000' })
    const { rerender } = render(<ModelContextSettings model={model} sessionId="old" />)
    rerender(<ModelContextSettings model={{ ...model, ContextOwnerId: 'other' }} sessionId="new" />)
    await waitFor(() => expect(screen.getByRole('spinbutton')).toHaveValue(225000))
    await act(async () => finish(context))
    expect(screen.getByRole('spinbutton')).toHaveValue(225000)
  })
})
