import i18n from '@/i18n/i18n'
import { yakitNotify } from '@/utils/notification'

/**
 * 懒加载规则抽屉。
 * 规则页依赖 MITM RegexTester / 编辑器等重型模块，设置页与会话弹窗只静态依赖本入口，
 * 避免把整条依赖链带进首屏与既有测试的 import 图。
 */
export const openAIBashGuardRulesDrawer = () => {
  const t = i18n.getFixedT(null, 'aiAgent')
  void Promise.all([import('./AIBashGuardRules'), import('@/components/yakitUI/YakitDrawer/YakitDrawer')])
    .then(([{ AIBashGuardRules }, { showYakitDrawer }]) => {
      const busyRef = { current: false }
      const onClose = () => {
        if (!busyRef.current) drawer.destroy()
      }
      const drawer = showYakitDrawer({
        title: null,
        closable: false,
        placement: 'bottom',
        height: '75%',
        bodyStyle: { padding: 0 },
        onClose,
        content: <AIBashGuardRules onClose={onClose} busyRef={busyRef} />,
      })
    })
    .catch((error) => {
      yakitNotify('error', t('AIBashGuardRules.openFailed', { error: `${error}` }))
    })
}
