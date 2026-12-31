import { CollapseText, ConfigProvider, type CollapseTextProps } from '@yakit-libs/yakit-ui'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'

export const YakitCollapseText = (props: CollapseTextProps) => {
  const { t, i18n } = useI18nNamespaces(['yakitUi'])
  const labels = { expand: t('YakitButton.expand'), collapse: t('YakitButton.collapse') }
  return (
    <ConfigProvider locale={{ locale: i18n.language, CollapseText: labels }}>
      <CollapseText {...props} />
    </ConfigProvider>
  )
}
