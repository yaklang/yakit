import type { ReactNode, Ref } from 'react'
import classNames from 'classnames'
import { Tooltip } from 'antd'
import { InformationCircleOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { SideSettingButton } from '../../aiChatWelcome/AIChatWelcomeSideSetting'
import styles from './AIAgentSideBox.module.scss'

interface AIAgentSideBoxProps {
  title?: ReactNode
  titleHint?: ReactNode
  titleExtra?: ReactNode
  extra?: ReactNode
  children?: ReactNode
  className?: string
  showPinButton?: boolean
  ref?: Ref<HTMLDivElement>
  /** 自定义整个 header；不传则用 title/extra 默认 header；传 null 则不渲染 header */
  header?: ReactNode
}

const AIAgentSideBox = ({
  title,
  titleHint,
  titleExtra,
  extra,
  children,
  className,
  showPinButton = true,
  ref,
  header,
}: AIAgentSideBoxProps) => {
  const renderHeader = () => {
    if (header !== undefined) return header
    return (
      <div className={styles['ai-agent-side-box-header']}>
        <div className={styles['ai-agent-side-box-header-left']}>
          {title}
          {titleHint && (
            <Tooltip title={titleHint}>
              <InformationCircleOutlined
                className={styles['ai-agent-side-box-header-icon']}
                color="currentColor"
                size={16}
              />
            </Tooltip>
          )}
          {titleExtra}
        </div>
        <div className={styles['ai-agent-side-box-header-right']}>
          {extra}
          {showPinButton && <SideSettingButton />}
        </div>
      </div>
    )
  }

  return (
    <div ref={ref} className={classNames(styles['ai-agent-side-box'], className)}>
      {renderHeader()}
      {children && <div className={styles['ai-agent-side-box-content']}>{children}</div>}
    </div>
  )
}

export default AIAgentSideBox
