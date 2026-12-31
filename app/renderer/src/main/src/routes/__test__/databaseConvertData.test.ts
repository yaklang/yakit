import { expect, it, vi } from 'vitest'
import { isCommunityEdition } from '@/utils/envfile'
import type * as DeprecatedMenu from '../deprecatedMenu'
import { databaseConvertData, type DatabaseFirstMenuProps } from '../newRoute'

vi.mock('@/utils/envfile', () => ({
  isCommunityEdition: vi.fn(),
  isCommunityYakit: () => false,
  isIRify: () => false,
  isMemfit: () => false,
  isEnpriTrace: () => false,
  isEnpriTraceAgent: () => false,
  isYakit: () => true,
}))
vi.mock('@/pages/layout/NotepadMenu/utils', () => ({
  getNotepadManage: () => '记事本管理',
  getNotepadNameByEditionMulLang: () => '记事本',
}))
vi.mock('../deprecatedMenu', async (original) => ({
  ...(await original<typeof DeprecatedMenu>()),
  // 现有一级废弃清单为空，用测试分组验证同名前缀不会被过滤。
  EnterpriseDeprecatedFirstMenu: ['旧分组 v2'],
}))

const group = (name: string, items: string[]): DatabaseFirstMenuProps => ({
  Group: name,
  GroupLabel: name,
  Mode: 'expert',
  GroupSort: 1,
  Items: items.map((label, index) => ({
    Group: name,
    GroupLabel: name,
    GroupSort: 1,
    Mode: 'expert',
    Route: '',
    Verbose: label,
    VerboseLabel: label,
    VerboseSort: index + 1,
    YakScriptId: 0,
    YakScriptName: '',
  })),
})

it('企业菜单按原始名称精确过滤两级菜单，保留自定义显示名和顺序', () => {
  vi.mocked(isCommunityEdition).mockReturnValue(false)
  const saved = group('旧分组', ['MITM 交互式劫持', 'MITM 交互式劫持 v2', '报告'])
  saved.Group = '我的分组'
  saved.Items[0].Verbose = '我的工具'
  saved.Items[1].Verbose = '已改名的旧工具'

  const menus = databaseConvertData([saved, group('旧分组 v2', ['报告'])])
  expect(menus.map((item) => item.label)).toEqual(['我的分组'])
  expect(menus[0].children?.map((item) => item.label)).toEqual(['我的工具', '报告'])
})

it('公共菜单沿用社区版清单，缺少原始名称时依次匹配插件名和显示名', () => {
  vi.mocked(isCommunityEdition).mockReturnValue(true)
  const saved = group('常用插件', ['我的', '我的插件', '插件别名', '插件执行结果'])
  for (const item of saved.Items) item.VerboseLabel = ''
  saved.Items[2].YakScriptName = '本地插件'

  const [menu] = databaseConvertData([saved])
  expect(menu.children?.map((item) => item.label)).toEqual(['我的', '插件执行结果'])
})
