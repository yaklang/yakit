import { WandOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { Tooltip } from 'antd'
import { createContext, useContext, type ReactNode } from 'react'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { YakitButton, type YakitButtonProp } from './YakitButton'

export const compactToolbarWidth = 600
const CompactToolbarContext = createContext(false)

type EditorToolbarProps = {
  compact: boolean
  gap?: number
  children: ReactNode
}

export const EditorToolbar = ({ compact, gap = 2, children }: EditorToolbarProps) => (
  <CompactToolbarContext.Provider value={compact}>
    <div style={{ display: 'flex', gap, alignItems: 'center' }}>{children}</div>
  </CompactToolbarContext.Provider>
)

type BeautifyButtonProps = Omit<YakitButtonProp, 'children' | 'icon'> & { compact?: boolean }

export const BeautifyButton = ({ compact, ...props }: BeautifyButtonProps) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  const label = t('YakitButton.beautify')
  const compactEditor = useContext(CompactToolbarContext)
  const iconOnly = compact ?? compactEditor
  return (
    <Tooltip title={iconOnly ? label : undefined} mouseLeaveDelay={0} destroyOnHidden>
      <YakitButton
        size="small"
        icon={iconOnly ? <WandOutlined /> : undefined}
        aria-label={label}
        onMouseUp={(event) => event.currentTarget.blur()}
        {...props}
      >
        {!iconOnly && label}
      </YakitButton>
    </Tooltip>
  )
}
