import { WandOutlined } from '@yakit-libs/yakit-ui-icons/outline'
import { Tooltip } from 'antd'
import { createContext, useContext, type ReactElement, type ReactNode } from 'react'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { YakitButton, type YakitButtonProp } from './YakitButton'

export const compactToolbarWidth = 600
const CompactToolbarContext = createContext(false)

type EditorToolbarProps = {
  compact: boolean
  gap?: number
  children: ReactNode
}

export const EditorToolbar = ({ compact, gap = compact ? 2 : 4, children }: EditorToolbarProps) => (
  <CompactToolbarContext.Provider value={compact}>
    <div style={{ display: 'flex', gap, alignItems: 'center' }}>{children}</div>
  </CompactToolbarContext.Provider>
)

type ToolbarButtonProps = Omit<YakitButtonProp, 'children' | 'icon'> & { compact?: boolean }
type EditorToolbarButtonProps = ToolbarButtonProps & {
  label: string
  icon: ReactElement
}

export const EditorToolbarButton = ({ compact, label, icon, ...props }: EditorToolbarButtonProps) => {
  const compactEditor = useContext(CompactToolbarContext)
  const iconOnly = compact ?? compactEditor
  return (
    <Tooltip title={iconOnly ? label : undefined} mouseLeaveDelay={0} destroyOnHidden>
      <YakitButton
        size="small"
        icon={iconOnly ? icon : undefined}
        aria-label={label}
        onMouseUp={(event) => event.currentTarget.blur()}
        {...props}
      >
        {!iconOnly && label}
      </YakitButton>
    </Tooltip>
  )
}

export const BeautifyButton = (props: ToolbarButtonProps) => {
  const { t } = useI18nNamespaces(['yakitUi'])
  return <EditorToolbarButton label={t('YakitButton.beautify')} icon={<WandOutlined />} {...props} />
}
