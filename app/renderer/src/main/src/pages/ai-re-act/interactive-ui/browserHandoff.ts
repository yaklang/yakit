import i18n from '@/i18n/i18n'
import { callBrowserExtensionCapability } from '@/pages/browserExtension/browserExtensionClient'
import { AIChatQSDataTypeEnum, type BrowserHandoffCardData, type ChatBrowserHandoff } from '../hooks/aiRender'
import type { PanelQuestion } from './questionPanel'

export function browserHandoffQuestion(item: ChatBrowserHandoff, sessionId: string): PanelQuestion {
  const handoff = item.data
  const t = (key: string) => i18n.t(`AIBrowserHandoffCard.${key}`, { ns: 'aiAgent' })
  let titleKey = 'actionRequired'
  if (handoff.reason === 'qr_code') titleKey = 'login'
  if (handoff.reason === 'captcha')
    titleKey = /滑块|滑塊|\bslider\b/i.test(handoff.message || '') ? 'slider' : 'verification'
  const state = handoff.state === 'completed' ? 'submitted' : handoff.state === 'cancelled' ? 'cancelled' : 'pending'
  let host: string | undefined
  try {
    host = new URL(handoff.url || handoff.origin || '').host
  } catch {
    // Older events can omit the page URL.
  }
  return {
    ...item,
    type: AIChatQSDataTypeEnum.UI_QUESTION,
    stageSettled: state !== 'pending',
    data: {
      sessionId,
      browserHandoff: handoff,
      request: {
        id: handoff.handoffId,
        taskId: item.TaskId || '',
        mode: 'blocking',
        state,
        touched: false,
        questions: [
          {
            id: handoff.handoffId,
            title: t(titleKey),
            prompt: [host, t(handoff.reason === 'qr_code' ? 'scanPrompt' : 'confirmPrompt')]
              .filter(Boolean)
              .join(' · '),
            multiple: false,
            allowFreeText: false,
            options: [{ id: 'completed', label: t('done') }],
          },
        ],
        answers:
          state === 'submitted' ? [{ questionId: handoff.handoffId, selected: ['completed'], text: '' }] : undefined,
      },
    },
  }
}

export async function resolveBrowserHandoff(
  handoff: BrowserHandoffCardData,
  outcome: 'completed' | 'cancelled',
): Promise<void> {
  await callBrowserExtensionCapability(
    handoff.deviceId,
    'browser.handoff.resolve',
    { handoffId: handoff.handoffId, outcome },
    20_000,
  )
}
