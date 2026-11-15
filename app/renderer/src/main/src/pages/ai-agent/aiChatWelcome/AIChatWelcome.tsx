import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { AIChatWelcomeProps } from './type'
import styles from './AIChatWelcome.module.scss'
import { AIChatTextarea } from '../template/template'
import useAIAgentStore from '../useContext/useStore'
import { CodingSessionControls } from '../coding/CodingAgentControls'
import type { CodingWorkspace } from '../coding/api'
import type { AIChatTextareaRefProps } from '../template/type'

import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import classNames from 'classnames'
import { AIWelcomeAsciiRipple } from './AIWelcomeAsciiRipple'
import { useWelcomeAnimationDisabled } from '../store/welcomeAnimationStore'
import { Flex } from 'antd'
import { useMemoizedFn } from 'ahooks'
import WelcomeRecentSessions, { type WelcomeRecentSessionsDensity } from './WelcomeRecentSessions/WelcomeRecentSessions'
import WelcomeTipsCards from './WelcomeTipsCards/WelcomeTipsCards'
import WelcomeSceneCards from './WelcomeSceneCards/WelcomeSceneCards'
import type { WorkspaceAddedCounts } from '../template/aiAddMaterialsPopover/workspaceAddedCounts'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { BookOpenOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { YakitDropdownMenu } from '@/components/yakitUI/YakitDropdownMenu/YakitDropdownMenu'

const WELCOME_TITLE = 'Memfit AI Agent'
const GUIDE_SCENES = [
  { key: 'pentest', labelKey: 'AIChatWelcome.scenePentestTitle' },
  { key: 'traffic', labelKey: 'AIChatWelcome.sceneTrafficTitle' },
  { key: 'idor', labelKey: 'AIChatWelcome.sceneIdorTitle' },
] as const
const WELCOME_NARROW_WIDTH = 720
const WELCOME_TIGHT_HEIGHT = 680
const WELCOME_SHORT_HEIGHT = 850

interface WelcomeLayout {
  compact: boolean
  sessionDensity: WelcomeRecentSessionsDensity
}

const resolveWelcomeLayout = (width: number, height: number): WelcomeLayout => ({
  compact: width < WELCOME_NARROW_WIDTH || height < WELCOME_TIGHT_HEIGHT,
  sessionDensity: height < WELCOME_TIGHT_HEIGHT ? 'collapsed' : height <= WELCOME_SHORT_HEIGHT ? 'three' : 'full',
})

const AIChatWelcome: React.FC<AIChatWelcomeProps> = React.memo(
  forwardRef((props, ref) => {
    const { t } = useI18nNamespaces(['aiAgent'])
    const { onTriageSubmit } = props
    const { setting } = useAIAgentStore()
    const coding = !!setting.CodingMode
    const [codingWorkspace, setCodingWorkspace] = useState<CodingWorkspace>()
    const aiChatTextareaRef = useRef<AIChatTextareaRefProps>({
      setMention: () => {},
      setValue: () => {},
      getValue: () => {},
    })

    useImperativeHandle(ref, () => {
      return {
        setMention: (value) => aiChatTextareaRef.current?.setMention(value),
        setValue: (value) => aiChatTextareaRef.current?.setValue(value),
        getValue: () => aiChatTextareaRef.current?.getValue(),
        handleStart: () => {},
      }
    }, [])

    const welcomeRef = useRef<HTMLDivElement>(null)
    const animationDisabled = useWelcomeAnimationDisabled()
    const [layout, setLayout] = useState<WelcomeLayout>({ compact: false, sessionDensity: 'full' })
    const [isEmptyStats, setIsEmptyStats] = useState(false)
    const [added, setAdded] = useState<WorkspaceAddedCounts>({ risk: 0, traffic: 0, fileSystem: 0 })
    const [guideMenuOpen, setGuideMenuOpen] = useState(false)
    const [guideSceneId, setGuideSceneId] = useState<string | null>(null)
    const handleGuideMenuClick = useMemoizedFn((info: { key: string | number }) => {
      const sceneId = GUIDE_SCENES.find((item) => item.key === String(info.key))?.key ?? null
      setGuideMenuOpen(false)
      if (sceneId) setGuideSceneId(sceneId)
    })
    const handleWorkspaceAddedChange = useMemoizedFn((next: WorkspaceAddedCounts) => {
      setAdded((current) =>
        current.risk === next.risk && current.traffic === next.traffic && current.fileSystem === next.fileSystem
          ? current
          : next,
      )
    })
    const handleEmptyStatsChange = useMemoizedFn((empty: boolean) => {
      setIsEmptyStats((prev) => (prev === empty ? prev : empty))
    })
    useEffect(() => {
      const el = welcomeRef.current
      if (!el || typeof ResizeObserver === 'undefined') return
      const update = (width: number, height: number) => {
        const next = resolveWelcomeLayout(width, height)
        setLayout((prev) =>
          prev.compact === next.compact && prev.sessionDensity === next.sessionDensity ? prev : next,
        )
      }
      update(el.clientWidth, el.clientHeight)
      const observer = new ResizeObserver((entries) => {
        const entry = entries[0]
        if (!entry) return
        const { width, height } = entry.contentRect
        update(width, height)
      })
      observer.observe(el)
      return () => observer.disconnect()
    }, [])

    return (
      <div
        className={classNames(styles['ai-chat-welcome-wrapper'], { [styles['coding-welcome']]: coding })}
        ref={welcomeRef}
      >
        {!coding && <AIWelcomeAsciiRipple targetRef={welcomeRef} />}
        <div className={styles['welcome-scroll']}>
          <div
            className={classNames(styles['input-wrapper'], {
              [styles['input-wrapper-compact']]: layout.compact,
            })}
          >
            {coding ? (
              <div className={styles['input-heard']}>
                <div className={styles['title']}>
                  {codingWorkspace
                    ? t('CodingAgent.welcomeProject', { name: codingWorkspace.Name })
                    : t('CodingAgent.welcome')}
                </div>
              </div>
            ) : (
              <Flex className={styles['input-heard']} align="center" vertical gap={16}>
                <div className={styles['title']}>
                  {!isEmptyStats && (
                    <YakitDropdownMenu
                      dropdown={{ open: guideMenuOpen, onOpenChange: setGuideMenuOpen, trigger: ['click'] }}
                      menu={{
                        data: GUIDE_SCENES.map((item) => ({ label: t(item.labelKey), key: item.key })),
                        onClick: handleGuideMenuClick,
                      }}
                    >
                      <YakitButton type="outline2" radius={50} size="middle" icon={<BookOpenOutlined />}>
                        {t('AIChatWelcome.guideMenu')}
                      </YakitButton>
                    </YakitDropdownMenu>
                  )}
                  <div>
                    {animationDisabled
                      ? WELCOME_TITLE
                      : WELCOME_TITLE.split('').map((ch, index) => (
                          <span
                            key={`${ch}-${index}`}
                            className={styles['title-char']}
                            style={{ animationDelay: `${index * 36}ms` }}
                          >
                            {ch === ' ' ? '\u00A0' : ch}
                          </span>
                        ))}
                  </div>
                </div>
                <Flex vertical gap={12} className={styles['welcome-tips-block']}>
                  {!isEmptyStats && <div className={styles['subtitle']}>{t('AIChatWelcome.WelcomeHomeSubTitle')}</div>}
                  <WelcomeTipsCards
                    compact={layout.compact}
                    onEmptyChange={handleEmptyStatsChange}
                    added={added}
                    scene={
                      <WelcomeSceneCards
                        openId={guideSceneId}
                        onOpenIdChange={setGuideSceneId}
                        modalOnly={!isEmptyStats}
                      />
                    }
                  />
                  {!isEmptyStats && <WelcomeRecentSessions density={layout.sessionDensity} />}
                </Flex>
              </Flex>
            )}
            <div className={styles['input-body-wrapper']}>
              <div className={styles['input-panel']} data-ai-ripple-disabled>
                <AIChatTextarea
                  inputHeader={<CodingSessionControls onWorkspaceChange={setCodingWorkspace} />}
                  ref={aiChatTextareaRef}
                  onSubmitWithDraft={onTriageSubmit}
                  initialDraft={props.initialDraft}
                  showScenarioCapabilities={!coding}
                  filterMentionType={['recent']}
                  selectedHttpFlowIds={props.selectedHttpFlowIds}
                  selectedRiskIds={props.selectedRiskIds}
                  onHttpFlowRemove={props.onHttpFlowRemove}
                  onClearSelectedResources={props.onClearSelectedResources}
                  onWorkspaceAddedChange={handleWorkspaceAddedChange}
                  chatDataStoreKey="aiChatDataStore"
                  className={styles['ai-text-wrapper']}
                  milkdownClassName={styles['milkdown-input']}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }),
)

export default AIChatWelcome

export { SideSettingButton } from './AIChatWelcomeSideSetting'
