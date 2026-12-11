import i18n from '@/i18n/i18n'
import { callBrowserExtensionCapability } from '@/pages/browserExtension/browserExtensionClient'
import { AIChatQSDataTypeEnum, type BrowserHandoffCardData, type ChatBrowserHandoff } from '../hooks/aiRender'
import type { PanelQuestion } from './questionPanel'

function handoffHost(url?: string) {
  try {
    return new URL(url || '').host
  } catch {
    return undefined
  }
}

export function browserHandoffPageLabel({
  title,
  url,
  origin,
}: Pick<BrowserHandoffCardData, 'title' | 'url' | 'origin'>) {
  const pageTitle = typeof title === 'string' ? title.trim() : undefined
  return [pageTitle, handoffHost(url) || handoffHost(origin)].filter(Boolean).join(' · ')
}

export function browserHandoffQuestion(item: ChatBrowserHandoff, sessionId: string): PanelQuestion {
  const handoff = item.data
  const t = (key: string) => i18n.t(`AIBrowserHandoffCard.${key}`, { ns: 'aiAgent' })
  let titleKey = 'actionRequired'
  if (handoff.reason === 'qr_code') titleKey = 'login'
  if (handoff.reason === 'captcha')
    titleKey = /滑块|滑塊|\bslider\b/i.test(handoff.message || '') ? 'slider' : 'verification'
  const state = handoff.state === 'completed' ? 'submitted' : handoff.state === 'cancelled' ? 'cancelled' : 'pending'
  const instruction = typeof handoff.message === 'string' ? handoff.message.trim() : ''
  const prompt = [
    browserHandoffPageLabel(handoff),
    instruction || t(handoff.reason === 'qr_code' ? 'scanPrompt' : 'confirmPrompt'),
  ]
    .filter(Boolean)
    .join(' · ')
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
            prompt,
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
