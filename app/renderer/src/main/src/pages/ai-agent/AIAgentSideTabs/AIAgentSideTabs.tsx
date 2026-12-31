import type { FC } from 'react'
import { Tooltip } from 'antd'
import { ChromeOutlined, CodepenOutlined, MCPOutlined, TimerOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { AIAgentTabListEnum } from '../defaultConstant'
import type { AIAgentSideTabsProps } from './type'
import styles from './AIAgentSideTabs.module.scss'

const AiAgentTabList = [
  {
    value: AIAgentTabListEnum.Workspace,
    label: 'AIAgentTabs.workspace',
    icon: <CodepenOutlined color="currentColor" size={20} />,
  },
  {
    value: AIAgentTabListEnum.Browser,
    label: 'AIAgentTabs.browser',
    icon: <ChromeOutlined color="currentColor" size={20} />,
  },
  {
    value: AIAgentTabListEnum.Scheduled,
    label: 'AIAgentTabs.scheduled',
    icon: <TimerOutlined color="currentColor" size={20} />,
  },
  { value: AIAgentTabListEnum.MCP, label: 'MCP', icon: <MCPOutlined color="currentColor" size={20} /> },
]

const AIAgentSideTabs: FC<AIAgentSideTabsProps> = ({ active, onChange }) => {
  const { t } = useI18nNamespaces(['aiAgent'])

  return (
    <div className={styles.tabs}>
      {AiAgentTabList.map(({ value, label, icon }) => {
        const selected = value === active
        const title = t(label)
        return (
          <Tooltip key={value} title={title} placement="right">
            <div
              role="button"
              tabIndex={0}
              className={styles.tab}
              aria-label={title}
              aria-pressed={selected}
              onClick={() => onChange(selected ? undefined : value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  if (!event.repeat) event.currentTarget.click()
                }
              }}
            >
              {icon}
            </div>
          </Tooltip>
        )
      })}
    </div>
  )
}

export default AIAgentSideTabs
