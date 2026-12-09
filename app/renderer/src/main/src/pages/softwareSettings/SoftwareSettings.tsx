import type React from 'react'
import { memo, type ReactNode, useEffect, useState } from 'react'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import {
  DesktopComputerSvgIcon,
  YakitLogoSvgIcon,
  SoftwareRemoteSvgIcon,
  SolidIrifyFontLogoIcon,
  SolidIrifyMiniLogoIcon,
} from '@yakit-libs/yakit-ui-icons/oldicon'
import { Typography } from 'antd'
import { useMemoizedFn } from 'ahooks'
import type { YaklangEngineMode } from '@/yakitGVDefine'
import ProjectManage, { type ProjectManageProp } from './ProjectManage'

import classNames from 'classnames'
import styles from './SoftwareSettings.module.scss'
import { isCommunityMemfit, isEnpriTrace, isEnpriTraceAgent, isIRify, isMemfit } from '@/utils/envfile'
import { type TFunction, useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import yakitEEProject from '@/assets/yakitFontEE.png'
import yakitSEProject from '@/assets/yakitFontSE.png'
import yakitEEMiniProject from '@/assets/yakitEE.png'
import memfitCustomMiniLogo from '@/assets/memfitCustomMiniLogo.png'
import memfitCustomFontLogoLight from '@/assets/memfitCustomFontLogoLight.png'
import memfitCustomFontLogoDark from '@/assets/memfitCustomFontLogoDark.png'
import { useTheme } from '@/hook/useTheme'

import yakitSEMiniProject from '@/assets/yakitSE.png'
const { ipcRenderer } = window.require('electron')

const { Text } = Typography

interface SettingsMenuProp {
  key: string
  name: string
  icon: ReactNode
}
const ProjectLogo = (showMini: boolean, theme: 'light' | 'dark') => {
  if (isIRify()) {
    return showMini ? <SolidIrifyMiniLogoIcon className={styles['prject-logo-mini']} /> : <SolidIrifyFontLogoIcon />
  } else if (isEnpriTrace()) {
    return <img style={{ height: '100%' }} src={showMini ? yakitEEMiniProject : yakitEEProject} alt="暂无图片" />
  } else if (isEnpriTraceAgent()) {
    return <img style={{ height: '100%' }} src={showMini ? yakitSEMiniProject : yakitSEProject} alt="暂无图片" />
  } else if (isMemfit() || isCommunityMemfit()) {
    return (
      <img
        style={{ height: '100%', objectFit: 'contain' }}
        src={showMini ? memfitCustomMiniLogo : theme === 'light' ? memfitCustomFontLogoLight : memfitCustomFontLogoDark}
        alt="暂无图片"
      />
    )
  } else {
    return <YakitLogoSvgIcon />
  }
}
const getSettingsMenu = (t: TFunction): SettingsMenuProp[] => [
  {
    key: 'project',
    name: t('SoftwareSettings.projectManagement'),
    icon: <DesktopComputerSvgIcon />,
  },
]

const switchSettings: (type: string, params: SoftwareSettingsProp) => ReactNode = (type, params) => {
  switch (type) {
    case 'project':
      return <ProjectManage {...(params as ProjectManageProp)} />

    default:
      return <></>
  }
}

export interface SoftwareSettingsProp {
  engineMode: YaklangEngineMode
  onEngineModeChange: (mode: YaklangEngineMode, keepalive?: boolean) => any
  onFinish: () => any
  projectListRefreshTrigger?: number
}

export const SoftwareSettings: React.FC<SoftwareSettingsProp> = memo((props) => {
  const { onEngineModeChange } = props
  const { t } = useI18nNamespaces(['setting'])
  const { theme } = useTheme()

  const [hostName, setHostName] = useState<string>('')
  const [currentKey, setCurrentKey] = useState<string>('project')

  const [showMini, setShowMini] = useState<boolean>(false)
  const SettingsMenu = getSettingsMenu(t)

  const wrapperResize = useMemoizedFn((e: UIEvent) => {
    const win: Window = e.target as any
    if (win && win.innerWidth <= 1300) {
      setShowMini(true)
    } else {
      setShowMini(false)
    }
  })

  /** 获取计算机名称 */
  useEffect(() => {
    ipcRenderer
      .invoke('fetch-computer-name')
      .then((name: string) => setHostName(name || ''))
      .catch(() => {})

    if (window) {
      setShowMini(window.innerWidth <= 1300)
    }

    window.addEventListener('resize', wrapperResize)

    return () => {
      window.removeEventListener('resize', wrapperResize)
    }
  }, [])

  return (
    <div className={styles['software-settings-wrapper']}>
      <div className={styles['software-settings-container']}>
        <div
          className={classNames(styles['left-wrapper'], {
            [styles['left-body']]: !showMini,
            [styles['left-mini-body']]: showMini,
          })}
        >
          <div className={styles['navbar-logo']}>{ProjectLogo(showMini, theme)}</div>

          <div className={styles['navbar-list-wrapper']}>
            <div className={styles['list-body']}>
              {SettingsMenu.map((item) => {
                return (
                  <div
                    key={item.key}
                    className={classNames(
                      styles['list-opt-body'],
                      currentKey === item.key ? styles['list-opt-selected'] : styles['list-opt'],
                    )}
                    onClick={() => {
                      if (currentKey !== item.key) setCurrentKey(item.key)
                    }}
                  >
                    <div className={styles['opt-title']}>
                      {item.icon}
                      {showMini ? <></> : <span style={{ whiteSpace: 'nowrap' }}>{item.name}</span>}
                    </div>
                    {!showMini && (
                      <div className={styles['opt-notes']}>
                        {hostName ? (
                          <Text
                            className={styles['text-style']}
                            ellipsis={{
                              tooltip: true,
                            }}
                          >
                            {hostName}
                          </Text>
                        ) : (
                          ''
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <YakitButton
            className={styles['navbar-footer']}
            size="max"
            type="outline2"
            onClick={() => onEngineModeChange('remote')}
          >
            {showMini ? <SoftwareRemoteSvgIcon /> : t('SoftwareSettings.remoteMode')}
          </YakitButton>
        </div>

        <div className={styles['right-wrapper']}>{switchSettings(currentKey, props)}</div>
      </div>
    </div>
  )
})
