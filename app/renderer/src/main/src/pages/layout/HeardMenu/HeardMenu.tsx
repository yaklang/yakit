import {
  SortAscendingOutlined,
  SortDescendingOutlined,
  ChevronDownOutlined,
  DotsHorizontalOutlined,
} from '@yakit-libs/yakit-ui-icons/outline'
import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  type HeardMenuProps,
  type RouteMenuDataItemProps,
  type SubMenuProps,
  type CollapseMenuProp,
  privateUnionMenus,
  type EnhancedPrivateRouteMenuProps,
  privateExchangeProps,
  privateConvertDatabase,
  jsonDataConvertMenus,
} from './HeardMenuType'
import { useMenuExpand } from './useMenuExpand'
import { CheckIcon } from '@yakit-libs/yakit-ui-icons/oldicon/CheckIcon'
import { ChevronUpIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ChevronUpIcon'
import ReactResizeDetector from 'react-resize-detector'
import { useMemoizedFn, useUpdateEffect } from 'ahooks'
import { Divider, Dropdown, Tabs, Tooltip } from 'antd'
import { YakitMenu, type YakitMenuItemProps } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { YakitModal } from '@/components/yakitUI/YakitModal/YakitModal'
import LoadingOutlined from '@ant-design/icons/lib/icons/LoadingOutlined'
import { YakitModalConfirm } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { failed, yakitNotify } from '@/utils/notification'
import type { YakScript } from '@/pages/invoker/schema'
import { YakitSpin } from '@/components/yakitUI/YakitSpin/YakitSpin'
import { useStore } from '@/store'
import { isEnpriTrace, isEnpriTraceAgent, isIRify } from '@/utils/envfile'
import { RemoteGV } from '@/yakitGV'
import {
  type DatabaseFirstMenuProps,
  PrivateExpertRouteMenu,
  PrivateScanRouteMenu,
  PrivateSimpleRouteMenu,
  ResidentPluginName,
  databaseConvertData,
} from '@/routes/newRoute'
import type { RouteToPageProps } from '../menuTypes'
import {
  type DownloadOnlinePluginByScriptNamesResponse,
  keyToRouteInfo,
  menusConvertKey,
  routeConvertKey,
  routeInfoToKey,
  routeToMenu,
} from '../publicMenu/utils'
import { grpcFetchLocalPluginDetail } from '@/pages/pluginHub/utils/grpc'

import classNames from 'classnames'
import style from './HeardMenu.module.scss'
import { ExtraMenu } from '../publicMenu/ExtraMenu'
import { PayloadSolid, AcademicCapSolid, CursorClickSolid, UserSolid } from '@yakit-libs/yakit-ui-icons/solid'
import { YakitRoute } from '@/enums/yakitRoute'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import { usePluginToId } from '@/store/publicMenu'
import { JSONParseLog } from '@/utils/tool'

const YakitEditor = lazy(() =>
  import('@/components/yakitUI/YakitEditor/YakitEditor').then((m) => ({ default: m.YakitEditor })),
)

const { ipcRenderer } = window.require('electron')

type MenuMode = 'expert' | 'new'
type PluginIds = Map<string, number>

const HeardMenu: React.FC<HeardMenuProps> = React.memo((props) => {
  const { onRouteMenuSelect, setRouteToLabel } = props
  const { t, i18n } = useI18nNamespaces(['layout', 'yakitRoute', 'yakitUi'])
  const { setNewPluginToId, pluginToId } = usePluginToId()
  // 专家模式菜单数据
  const ExpertMenus = useMemo(() => {
    return privateExchangeProps(PrivateExpertRouteMenu)
  }, [])
  // 扫描模式菜单数据
  const ScanMenus = useMemo(() => {
    return privateExchangeProps(PrivateScanRouteMenu)
  }, [])
  // 简易模式菜单
  const SimpleMenus = useMemo(() => {
    return privateExchangeProps(PrivateSimpleRouteMenu)
  }, [])

  // 组件初始化的标志位
  const isInitRef = useRef<boolean>(true)
  // 手动切换以最后一次为准，后台刷新等当前加载结束再执行。
  const menuRequest = useRef({ id: 0, loading: false, refreshPending: false, savingMode: false })
  const [savingMode, setSavingMode] = useState(false)

  // 未确认模式时可临时展示专家菜单，但不开放菜单修改入口。
  const [confirmedMode, setConfirmedMode] = useState<MenuMode>()
  const patternMenu = confirmedMode ?? 'expert'

  /** @name 菜单数据 */
  const [routeMenu, setRouteMenu] = useState<EnhancedPrivateRouteMenuProps[]>([])
  /** @name 展开状态下的展示子菜单 */
  const [subMenuData, setSubMenuData] = useState<EnhancedPrivateRouteMenuProps[]>([])
  /** @name 展开状态下的被选中的一级菜单 */
  const [menuId, setMenuId] = useState<string>('')
  /** @description 收起状态下，宽度不够时部分菜单被收起成二级菜单 */
  const [routeMenuDataAfter, setRouteMenuDataAfter] = useState<EnhancedPrivateRouteMenuProps[]>([])
  const [number, setNumber] = useState<number>(-1)
  const [moreLeft, setMoreLeft] = useState<number>(0) // 更多文字的left

  const [isExpand, setIsExpand] = useMenuExpand()

  const [customizeVisible, setCustomizeVisible] = useState<boolean>(false)

  const [loading, setLoading] = useState<boolean>(true)

  const menuLeftRef = useRef<any>()
  const menuLeftInnerRef = useRef<any>()

  const routeToName = useRef<Map<string, string>>(new Map<string, string>())
  useUpdateEffect(() => {
    getRouteKeyToLabel()
  }, [routeMenu])
  /** @description: 菜单更新后，记录菜单项对应的展示菜单名 */
  const getRouteKeyToLabel = useMemoizedFn(() => {
    const names = menusConvertKey(routeMenu)
    names.forEach((value, key) => routeToName.current.set(key, value))
    setRouteToLabel(routeToName.current)
  })

  const showMenus = (menus: EnhancedPrivateRouteMenuProps[]) => {
    setRouteMenu(menus)
    setSubMenuData(menus[0]?.children || [])
    setMenuId(menus[0]?.label || '')
  }

  /** 登录用户信息 */
  const { userInfo } = useStore()
  useEffect(() => {
    if (isEnpriTraceAgent()) {
      let currentMenuList: EnhancedPrivateRouteMenuProps[] = [...SimpleMenus]
      if (userInfo.role !== 'admin') {
        // 简易企业版非管理员 无需插件权限
        currentMenuList = currentMenuList.filter((item) => item.label !== '插件')
      }
      showMenus(currentMenuList)
      setLoading(false)
      return
    }
    if (isIRify()) {
      setConfirmedMode('expert')
      showMenus([...ExpertMenus])
      setLoading(false)
      return
    }
    init('refresh')
  }, [])

  // 获取 基础工具菜单下的4个插件 是否存在于本地库内
  const fetchPluginToolInfo = useMemoizedFn(() => {
    /** 基础工具菜单下的4个插件 */
    const pluginTool = [
      ResidentPluginName.SubDomainCollection,
      ResidentPluginName.BasicCrawler,
      ResidentPluginName.DirectoryScanning,
    ]
    ipcRenderer
      .invoke('QueryYakScriptByNames', { YakScriptName: pluginTool })
      .then((res: { Data: YakScript[] }) => {
        const { Data } = res
        const info: Record<string, number> = {}
        for (const item of Data) info[item.ScriptName] = +(item.Id || 0) || 0
        const pluginToIds: Record<string, number> = {}
        for (const name of pluginTool) pluginToIds[name] = info[name] || 0
        setNewPluginToId(pluginToIds)
      })
      .catch((err) => {})
  })

  useEffect(() => {
    fetchPluginToolInfo()
    // 除简易版本外 更新菜单
    if (!isEnpriTraceAgent()) {
      ipcRenderer.on('fetch-new-main-menu', (e) => {
        fetchPluginToolInfo()
        init('refresh')
      })
      return () => {
        menuRequest.current.id++
        menuRequest.current.loading = false
        ipcRenderer.removeAllListeners('fetch-new-main-menu')
      }
    }
  }, [])

  const init = useMemoizedFn(async (action: 'refresh' | MenuMode, currentMode = confirmedMode, ids?: PluginIds) => {
    const request = menuRequest.current
    const switching = action !== 'refresh'
    // 偏好写入已经发出，按钮重新渲染前也不能启动下一次切换。
    if (switching && request.savingMode) return
    if (!switching && request.loading) {
      request.refreshPending = true
      return
    }
    const id = ++request.id
    const isCurrent = () => id === request.id
    request.loading = true
    setLoading(true)

    try {
      let menuMode = switching ? action : currentMode
      if (!menuMode) {
        try {
          menuMode = (await getRemoteValue(RemoteGV.PatternMenu)) === 'new' ? 'new' : 'expert'
        } catch {
          if (isCurrent()) showMenus([...ExpertMenus])
          return
        }
        if (!isCurrent()) return
      }

      const DefaultMenu = menuMode === 'new' ? ScanMenus : ExpertMenus
      if (!switching && !currentMode) showMenus([...DefaultMenu])
      const res: { Data: DatabaseFirstMenuProps[] } = await ipcRenderer.invoke('GetAllNavigationItem', {
        Mode: menuMode,
      })
      if (!isCurrent()) return

      const [deleted, imported] = await Promise.all([
        getRemoteValue(RemoteGV.UserDeleteMenu),
        getRemoteValue(RemoteGV.IsImportJSONMenu),
      ])
      if (!isCurrent()) return

      const filters: string[] =
        JSONParseLog(deleted, { page: 'HeardMenu', fun: 'UserDeleteMenu', throwOnError: false })?.[menuMode] || []
      const importedModes = JSONParseLog(imported, { page: 'HeardMenu', fun: 'IsImportJSONMenu', throwOnError: false })
      // 导入的菜单不补默认项，用户删过的菜单也不自动加回。
      const local = importedModes?.[menuMode]
        ? []
        : DefaultMenu.filter((group) => !filters.includes(group.menuName)).map((group) => ({
            ...group,
            children: group.children?.filter((item) => !filters.includes(`${group.menuName}-${item.menuName}`)),
          }))
      const { menus, isUpdate, pluginName } = privateUnionMenus(local, databaseConvertData(res.Data || []))
      if ((switching || isInitRef.current) && pluginName.length > 0) {
        ids = await batchDownloadPlugin(pluginName, isCurrent)
        if (!isCurrent()) return
      }
      // 补刷新只给同名且缺少 ID 的插件补值，以新读到的菜单为准。
      if (ids?.size) {
        for (const group of menus) {
          for (const item of group.children || []) {
            if (item.page !== YakitRoute.Plugin_OP || item.yakScriptId) continue
            const pluginId = ids.get(item.yakScripName || item.menuName)
            if (pluginId) item.yakScriptId = pluginId
          }
        }
      }

      // 目标菜单就绪后才保存手动选择，失败时保留原模式和菜单。
      if (switching) {
        request.savingMode = true
        setSavingMode(true)
        try {
          await setRemoteValue(RemoteGV.PatternMenu, menuMode)
        } catch (error) {
          ids = undefined
          if (isCurrent()) failed(`${t('Layout.HeardMenu.switchMenuModeFailed')}${error}`)
          return
        } finally {
          request.savingMode = false
          if (isCurrent()) setSavingMode(false)
        }
        if (!isCurrent()) return
      }
      currentMode = menuMode
      setConfirmedMode(menuMode)
      isInitRef.current = false
      showMenus(menus)
      // 已收到刷新时，等重读最新菜单再决定是否需要补齐默认项。
      if (isUpdate && !request.refreshPending) await updateMenus(menus, menuMode)
    } catch (error) {
      if (isCurrent()) failed(t('Layout.HeardMenu.getMenuFailed') + error)
    } finally {
      if (isCurrent()) {
        request.loading = false
        // 手动切换打断首次加载又失败时，仍需恢复上次的菜单。
        if (request.refreshPending || (switching && !currentMode)) {
          request.refreshPending = false
          init('refresh', currentMode, ids)
        } else {
          setLoading(false)
        }
      }
    }
  })

  const batchDownloadPlugin = async (pluginName: string[], isCurrent: () => boolean) => {
    try {
      const rsp: DownloadOnlinePluginByScriptNamesResponse = await ipcRenderer.invoke(
        'DownloadOnlinePluginByPluginName',
        {
          ScriptNames: pluginName,
          Token: userInfo.token,
        },
      )
      if (!isCurrent()) return
      return new Map(rsp.Data.map((item) => [item.ScriptName, +item.Id || 0]))
    } catch (error) {
      if (isCurrent()) yakitNotify('error', t('Layout.HeardMenu.downloadMenuPluginFailed') + error)
    }
  }

  /** 已开始的替换必须按原模式完成，不能在清空后因切换模式跳过写入。 */
  const updateMenus = async (data: EnhancedPrivateRouteMenuProps[], menuMode: string) => {
    const menus = privateConvertDatabase(data, menuMode)
    try {
      await ipcRenderer.invoke('DeleteAllNavigation', { Mode: menuMode })
    } catch (error) {
      yakitNotify('error', `${t('Layout.HeardMenu.updateMenuFailed')}${error}`)
      return
    }
    try {
      await ipcRenderer.invoke('AddToNavigation', { Data: menus })
    } catch (error) {
      yakitNotify('error', `${t('Layout.HeardMenu.saveMenuFailed')}${error}`)
    }
  }
  /** 展开状态的菜单点击事件 */
  const onTabClick = useMemoizedFn((key) => {
    const data = keyToRouteInfo(key)
    if (data) {
      if (data.route === YakitRoute.Plugin_OP) {
        onCheckPlugin(data)
      } else {
        onRouteMenuSelect(data)
      }
    }
  })
  /** 更多菜单里的菜单点击事件 */
  const onClickMoreMenu = useMemoizedFn((info: RouteToPageProps) => {
    if (!info.route) return

    if (info.route !== YakitRoute.Plugin_OP) onRouteMenuSelect(info)
    else {
      if (!info.pluginName) return
      onCheckPlugin(info)
    }
  })
  /** 收起状态的菜单点击事件 */
  const onClickMenu = useMemoizedFn((info: EnhancedPrivateRouteMenuProps) => {
    if (!info.page) return

    const page: RouteToPageProps = {
      route: info.page,
      pluginId: info.yakScriptId || 0,
      pluginName: info.yakScripName || '',
    }
    if (page.route !== YakitRoute.Plugin_OP) onRouteMenuSelect(page)
    else {
      if (!page.pluginName) return
      onCheckPlugin(page)
    }
  })
  /** 插件菜单-检查插件的可用性 */
  const onCheckPlugin = useMemoizedFn((info: RouteToPageProps) => {
    if (!info.pluginName) return
    if (info.pluginId === 0) {
      onOpenDownModal(info)
      return
    }

    grpcFetchLocalPluginDetail({ Name: info.pluginName }, true)
      .then((i: YakScript) => {
        const lastId = +i.Id || 0
        // 插件不存在于本地数据库中
        if (lastId === 0) {
          updateSingleMenu({ pluginName: i.ScriptName, pluginId: 0 })
          onOpenDownModal(info)
          return
        }
        // 打开页面
        onRouteMenuSelect({
          ...info,
          pluginId: info.pluginId !== lastId ? lastId : info.pluginId,
        })
        // 插件id被更新，需同步更新前端菜单数据里的id
        if (info.pluginId !== lastId) {
          updateSingleMenu({ pluginName: i.ScriptName, pluginId: lastId })
        }
      })
      .catch((err) => onOpenDownModal(info))
  })
  /** 更新前端菜单数据(单项) */
  const updateSingleMenu = useMemoizedFn((info: { pluginName: string; pluginId: number }) => {
    const menus = [...routeMenu]
    const pluginTool = [
      ResidentPluginName.SubDomainCollection,
      ResidentPluginName.BasicCrawler,
      ResidentPluginName.DirectoryScanning,
    ]
    const pluginToIds: Record<string, number> = {}
    menus.forEach((item) => {
      ;(item.children || []).forEach((subItem) => {
        if (subItem.yakScripName === info.pluginName) {
          subItem.yakScriptId = info.pluginId

          if (pluginTool.includes(info.pluginName as ResidentPluginName)) {
            pluginToIds[info.pluginName] = +(subItem.yakScriptId || 0) || 0
          }
        }
      })
    })

    setNewPluginToId(pluginToIds)
    setRouteMenu(menus)
  })
  /** 插件菜单未下载提示框 */
  const onOpenDownModal = useMemoizedFn((menuItem: RouteToPageProps) => {
    if (!menuItem.pluginName) return
    const showName =
      routeToName.current.get(routeConvertKey(menuItem.route, menuItem.pluginName || '')) || menuItem.pluginName
    const m = YakitModalConfirm({
      width: 420,
      closable: false,
      title: (modalT) => modalT('Layout.HeardMenu.pluginLoadFailed'),
      showConfirmLoading: true,
      type: 'white',
      content: (modalT) => (
        <div className={style['modal-content']}>
          {showName}
          {modalT('Layout.HeardMenu.menuMissing')}
          <span className={style['menuItem-yakScripName']}>{menuItem.pluginName}</span>
          {modalT('Layout.HeardMenu.plugin')}
        </div>
      ),
      onOkText: (modalT) => modalT('YakitButton.redownload'),
      onOk: () => {
        singleDownloadPlugin(menuItem, () => {
          // 下载插件成功，自动销毁弹框
          m.destroy()
        })
      },
    })
  })
  /** 下载单个插件菜单 */
  const singleDownloadPlugin = useMemoizedFn((menuItem: RouteToPageProps, callback?: () => any) => {
    ipcRenderer
      .invoke('DownloadOnlinePluginByPluginName', {
        ScriptNames: [menuItem.pluginName],
        Token: userInfo.token,
      })
      .then((rsp: DownloadOnlinePluginByScriptNamesResponse) => {
        if (rsp.Data.length > 0) {
          const info = rsp.Data[0]
          // 打开页面
          onRouteMenuSelect({
            route: YakitRoute.Plugin_OP,
            pluginId: +info.Id || 0,
            pluginName: info.ScriptName || menuItem.pluginName,
          })
          updateSingleMenu({ pluginName: info.ScriptName, pluginId: +info.Id || 0 })
          if (callback) setTimeout(() => callback(), 200)
        }
      })
      .catch((err) => yakitNotify('error', t('Layout.HeardMenu.downloadMenuPluginFailed') + err))
  })

  useEffect(() => {
    if (!menuLeftRef.current?.clientWidth) return
    toMove()
  }, [routeMenu])
  /**
   * @description: 计算是否显示一级折叠菜单
   */
  const toMove = useMemoizedFn(() => {
    const menuWidth = menuLeftRef.current.clientWidth
    const childrenList: any[] = menuLeftInnerRef.current.children
    let childWidthAll = 0
    let n = -1
    const clientWidth: number[] = []
    for (let index = 0; index < childrenList.length; index++) {
      const element = childrenList[index]
      childWidthAll += element.clientWidth
      if (childWidthAll > menuWidth) {
        n = index
        break
      }
      clientWidth[index] = element.clientWidth
    }
    setNumber(n)
    if (clientWidth.length > 0) {
      setMoreLeft(clientWidth.reduce((p, c) => p + c))
    }
    if (n < 0) {
      setRouteMenuDataAfter([])
      return
    }
    const afterRoute: EnhancedPrivateRouteMenuProps[] = []
    const beforeRoute: EnhancedPrivateRouteMenuProps[] = []
    routeMenu.forEach((ele, index) => {
      if (ele.children && ele.children.length > 0) {
        if (index < n) {
          beforeRoute.push(ele)
        } else {
          afterRoute.push(ele)
        }
      }
    })
    setRouteMenuDataAfter(afterRoute)
  })
  const onExpand = useMemoizedFn((checked: boolean) => {
    setIsExpand(checked)
    if (!menuId && routeMenu.length > 0) {
      setSubMenuData(routeMenu[0]?.children || [])
      setMenuId(routeMenu[0]?.label || '')
    }
  })
  /** @description: 编辑菜单 */
  const onGoCustomize = useMemoizedFn(() => {
    ipcRenderer.invoke('open-customize-menu')
  })
  /**
   * @description: 复原菜单
   */
  const onRestoreMenu = useMemoizedFn(() => {
    ipcRenderer
      .invoke('DeleteAllNavigation', { Mode: patternMenu })
      .then(async () => {
        // 初始化标志重置
        isInitRef.current = true
        // 删除缓存中用户删除的系统内定菜单记录
        let deleteCache: any = await getRemoteValue(RemoteGV.UserDeleteMenu)
        try {
          deleteCache = JSONParseLog(deleteCache, { page: 'HeardMenu', fun: 'DeleteAllNavigation' }) || {}
        } catch (error) {
          deleteCache = {}
        }
        delete deleteCache[patternMenu]

        setRemoteValue(RemoteGV.UserDeleteMenu, JSON.stringify(deleteCache)).finally(async () => {
          // 取消不可更改菜单的标记(JSON导入的菜单无法更新系统新页面)
          let allowModify = await getRemoteValue(RemoteGV.IsImportJSONMenu)
          try {
            allowModify = JSONParseLog(allowModify, { page: 'HeardMenu', fun: 'UserDeleteMenu' }) || {}
          } catch (error) {
            allowModify = {}
          }
          delete allowModify[patternMenu]
          setRemoteValue(RemoteGV.IsImportJSONMenu, JSON.stringify(allowModify))
          setTimeout(() => {
            ipcRenderer.invoke('change-main-menu')
          }, 50)
        })
      })
      .catch((e: any) => {
        failed(`${t('Layout.HeardMenu.deleteMenuFailed')}${e}`)
      })
  })
  const CustomizeMenuData = [
    {
      key: 'new',
      label: '扫描模式',
      labelUi: 'Layout.HeardMenu.scanMode',
      itemIcon: <UserSolid size={16} />,
      tip: '复原扫描模式',
      tipUi: 'Layout.HeardMenu.resetScanMode',
      onRestoreMenu: () => onRestoreMenu(),
    },
    {
      key: 'expert',
      label: '专家模式',
      labelUi: 'Layout.HeardMenu.expertMode',
      itemIcon: <AcademicCapSolid size={16} />,
      tip: '复原专家模式',
      tipUi: 'Layout.HeardMenu.resetExpertMode',
      onRestoreMenu: () => onRestoreMenu(),
    },
  ] as const
  const currentMenu = CustomizeMenuData.find((item) => item.key === confirmedMode)

  // 导入菜单JSON 相关变量和逻辑
  const [importLoading, setImportLoading] = useState<boolean>(false)
  const [visibleImport, setVisibleImport] = useState<boolean>(false)
  const [menuDataString, setMenuDataString] = useState<string>('')
  /** 导入菜单json */
  const onImportJSON = useMemoizedFn(() => {
    if (!menuDataString) {
      failed(t('Layout.HeardMenu.dataCannotBeEmpty'))
      return
    }
    try {
      const { menus, isError } = jsonDataConvertMenus(
        JSONParseLog(menuDataString, { page: 'HeardMenu', fun: 'onImportJSON' }),
      )
      setImportLoading(true)
      ipcRenderer
        .invoke('DeleteAllNavigation', { Mode: patternMenu })
        .then(() => {
          const menuLists = privateConvertDatabase(menus, patternMenu)

          ipcRenderer
            .invoke('AddToNavigation', { Data: menuLists })
            .then(async () => {
              let allowModify = await getRemoteValue(RemoteGV.IsImportJSONMenu)
              try {
                allowModify = JSONParseLog(allowModify, { page: 'HeardMenu', fun: 'AddToNavigation' }) || {}
              } catch (error) {
                allowModify = {}
              }
              allowModify[patternMenu] = 1
              // 缓存用户菜单数据的来源，防止菜单初始化时的对比操作改变菜单
              setRemoteValue(RemoteGV.IsImportJSONMenu, JSON.stringify(allowModify))
              setVisibleImport(false)
              // isError-标识标识用户有部分数据无法转换为菜单
              if (isError) yakitNotify('error', t('Layout.HeardMenu.partialDataError'))
              setRouteMenu(menus)
              setSubMenuData(menus[0]?.children || [])
              setMenuId(menus[0]?.label || '')
            })
            .catch((err) => {
              yakitNotify('error', t('Layout.HeardMenu.saveMenuFailed') + err)
            })
            .finally(() => {
              setTimeout(() => {
                setImportLoading(false)
              }, 300)
            })
        })
        .catch((e: any) => {
          yakitNotify('error', `${t('Layout.HeardMenu.deleteMenuFailed')}${e}`)
          setTimeout(() => {
            setImportLoading(false)
          }, 300)
        })
    } catch (error) {
      yakitNotify('error', `${t('Layout.HeardMenu.importDataFailed')}${error}`)
    }
  })

  return (
    <div className={style['heard-menu-body']}>
      <div
        className={classNames(style['heard-menu'], {
          [style['heard-menu-expand']]: isExpand,
        })}
      >
        <ReactResizeDetector
          onResize={(w) => {
            if (!w) {
              return
            }
            toMove()
          }}
          handleWidth={true}
          handleHeight={true}
          refreshMode={'debounce'}
          refreshRate={50}
        />
        <div className={classNames(style['heard-menu-left'])} ref={menuLeftRef}>
          <div className={classNames(style['heard-menu-left-inner'])} ref={menuLeftInnerRef}>
            {routeMenu
              .filter((ele) => ele.children && ele.children?.length > 0)
              .map((menuItem, index) => {
                return (
                  <RouteMenuDataItem
                    key={`menuItem-${menuItem.label}`}
                    menuItem={menuItem}
                    isShow={number > 0 ? number <= index : false}
                    onSelect={onClickMenu}
                    isExpand={isExpand}
                    setSubMenuData={(menu) => {
                      setSubMenuData(menu.children || [])
                      setMenuId(menu.label || '')
                    }}
                    activeMenuId={menuId}
                  />
                )
              })}
          </div>
          {number > 0 && routeMenuDataAfter.length > 0 && (
            <>
              <CollapseMenu
                moreLeft={moreLeft}
                menuData={routeMenuDataAfter}
                isExpand={isExpand}
                onMenuSelect={onClickMoreMenu}
              />
            </>
          )}
        </div>
        <div className={classNames(style['heard-menu-right'])}>
          {!isEnpriTraceAgent() ? (
            <>
              <ExtraMenu onMenuSelect={onRouteMenuSelect} />
              {!isIRify() && (
                <>
                  <Dropdown
                    rootClassName={style['customize-drop-menu']}
                    open={customizeVisible}
                    onOpenChange={setCustomizeVisible}
                    popupRender={() => (
                      <>
                        {CustomizeMenuData.map((item) => (
                          <button
                            key={item.key}
                            type="button"
                            disabled={savingMode}
                            className={classNames(style['customize-item'], {
                              [style['customize-item-select']]: confirmedMode === item.key,
                            })}
                            onClick={() => init(item.key)}
                          >
                            <span className={style['customize-item-left']}>
                              {item.itemIcon}
                              <span className={style['customize-item-label']}>{t(item.labelUi)}</span>
                            </span>
                            {confirmedMode === item.key && <CheckIcon />}
                          </button>
                        ))}
                        {currentMenu && (
                          <>
                            <Divider style={{ margin: '6px 0' }} />
                            <YakitSpin spinning={loading} tip="Loading..." size="small">
                              <div className={style['customize-item']} onClick={currentMenu.onRestoreMenu}>
                                {t(currentMenu.tipUi)}
                              </div>
                              <div className={style['customize-item']} onClick={onGoCustomize}>
                                {t('Layout.HeardMenu.editMenu')}
                              </div>
                              <div
                                className={style['customize-item']}
                                onClick={() => {
                                  setVisibleImport(true)
                                  setMenuDataString('')
                                }}
                              >
                                {t('Layout.HeardMenu.importJsonConfig')}
                              </div>
                            </YakitSpin>
                          </>
                        )}
                      </>
                    )}
                  >
                    <YakitButton
                      type="secondary2"
                      className={classNames(style['heard-menu-customize'], {
                        [style['margin-right-0']]: isExpand,
                        [style['heard-menu-customize-menu']]: customizeVisible,
                      })}
                      icon={<CursorClickSolid size={16} />}
                    >
                      <div className={style['heard-menu-customize-content']}>
                        {t('YakitButton.custom')}
                        {(customizeVisible && <ChevronUpIcon />) || <ChevronDownOutlined size={16} />}
                      </div>
                    </YakitButton>
                  </Dropdown>
                </>
              )}
            </>
          ) : (
            <>
              <YakitButton
                type="secondary2"
                onClick={() => {
                  onRouteMenuSelect({ route: YakitRoute.PayloadManager })
                }}
                icon={<PayloadSolid color="currentColor" />}
              >
                {t('YakitRoute.Payload')}
              </YakitButton>
            </>
          )}
          {!isExpand && (
            <div className={style['heard-menu-sort']} onClick={() => onExpand(true)}>
              {!isExpand && <SortDescendingOutlined color="currentColor" />}
            </div>
          )}
        </div>
      </div>
      {isExpand && (
        <div className={style['heard-sub-menu-expand']}>
          <Tabs
            tabBarExtraContent={
              <div className={style['heard-menu-sort']} onClick={() => onExpand(false)}>
                <SortAscendingOutlined color="currentColor" />
              </div>
            }
            onTabClick={onTabClick}
            popupClassName={style['heard-sub-menu-popup']}
            moreIcon={<DotsHorizontalOutlined size={16} className={style['dots-icon']} />}
            items={subMenuData.map((item, index) => {
              const lableShow = item.labelUi ? t(item.labelUi) : item.label
              const nodeLabel = (
                <div className={classNames(style['sub-menu-expand-item-label'], style['heard-menu-item-label'])}>
                  {lableShow}
                </div>
              )
              const isDisable = !item.label || (item.page === YakitRoute.Plugin_OP && !item.yakScriptId)
              const tabKey = routeInfoToKey(item)
              return {
                key: tabKey,
                label: (
                  <div className={style['sub-menu-expand']}>
                    {(!isDisable && (
                      <div className={style['sub-menu-expand-item']} style={{ paddingLeft: index === 0 ? 0 : '' }}>
                        <div className={style['sub-menu-expand-item-icon']}>
                          <span className={style['item-icon']}>{item.icon}</span>
                          <span className={style['item-hoverIcon']}>{item.hoverIcon}</span>
                        </div>
                        <Tooltip title={lableShow} placement="bottom">
                          <div
                            className={classNames(style['sub-menu-expand-item-label'], style['heard-menu-item-label'])}
                          >
                            {lableShow}
                          </div>
                        </Tooltip>
                      </div>
                    )) || (
                      <div
                        className={classNames(style['sub-menu-expand-item'], {
                          [style['sub-menu-expand-item-disable']]: isDisable,
                        })}
                        style={{ paddingLeft: index === 0 ? 0 : '' }}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (loading) return
                          onClickMenu(item)
                        }}
                      >
                        <div className={style['sub-menu-expand-item-icon']}>
                          <span className={style['item-icon']}>{(loading && <LoadingOutlined />) || item.icon}</span>
                        </div>
                        {(loading && nodeLabel) || (
                          <Tooltip title={t('Layout.HeardMenu.pluginMissingDownload')} placement="bottom">
                            {nodeLabel}
                          </Tooltip>
                        )}
                      </div>
                    )}
                    {index !== subMenuData.length - 1 && <div className={style['sub-menu-expand-item-line']} />}
                  </div>
                ),
              }
            })}
          />
        </div>
      )}
      {/* 后面看看菜单导出的数据格式 */}
      <YakitModal
        title={t('Layout.HeardMenu.importJsonConfig')}
        closable={true}
        open={visibleImport}
        onCancel={() => setVisibleImport(false)}
        width="60%"
        onOk={() => onImportJSON()}
        okText={t('YakitButton.import')}
        confirmLoading={importLoading}
        bodyStyle={{ padding: 0 }}
      >
        <div style={{ height: 400 }}>
          {visibleImport && (
            <Suspense fallback={null}>
              <YakitEditor type="json" value={menuDataString} setValue={setMenuDataString} />
            </Suspense>
          )}
        </div>
      </YakitModal>
    </div>
  )
})

export default HeardMenu

/** 展开状态下的一级菜单项 和 收起状态下的菜单鼠标悬浮二级菜单的一级菜单项 */
const RouteMenuDataItem: React.FC<RouteMenuDataItemProps> = React.memo((props) => {
  const { menuItem, isShow, isExpand, onSelect, setSubMenuData, activeMenuId } = props
  const { t, i18nRefresh } = useI18nNamespaces(['yakitRoute'])

  const [visible, setVisible] = useState<boolean>(false)
  const onOpenSecondMenu = useMemoizedFn(() => {
    if (!isExpand) return
    setSubMenuData(menuItem || [])
  })
  const lableUI = useMemo(() => {
    return isEnpriTrace() ? menuItem.label : menuItem.labelUi ? t(menuItem.labelUi) : menuItem.label
  }, [i18nRefresh])

  const popoverContent = (
    <div
      className={classNames(style['heard-menu-item'], style['heard-menu-item-font-weight'], {
        [style['heard-menu-item-none']]: isShow,
        [style['heard-menu-item-flex-start']]: isExpand,
        [style['heard-menu-item-active']]: (isExpand && activeMenuId === menuItem.label) || visible,
      })}
      onClick={() => onOpenSecondMenu()}
    >
      <Tooltip title={lableUI} placement="top">
        <div className={style['heard-menu-item-label']}>{lableUI}</div>
      </Tooltip>
    </div>
  )
  return (
    (isExpand && popoverContent) || (
      <YakitPopover
        placement="bottom"
        content={<SubMenu subMenuData={menuItem.children || []} onSelect={onSelect} />}
        trigger="hover"
        classNames={{
          root: classNames(style['popover'], {
            [style['popover-content']]: menuItem.children && menuItem.children.length <= 1,
          }),
        }}
        onOpenChange={setVisible}
      >
        {popoverContent}
      </YakitPopover>
    )
  )
})
/** 收起状态下鼠标悬浮展示的二级菜单项(带icon和hovericon) */
const SubMenu: React.FC<SubMenuProps> = (props) => {
  const { subMenuData, onSelect } = props
  const { t, i18n } = useI18nNamespaces(['yakitRoute', 'layout'])

  return (
    <div className={style['heard-sub-menu']}>
      {subMenuData.map((subMenuItem) => (
        <div
          className={classNames(style['heard-sub-menu-item'], {
            [style['heard-sub-menu-item-disable']]: !subMenuItem.page,
          })}
          key={`subMenuItem-${subMenuItem.label}`}
          onClick={() => onSelect(subMenuItem)}
        >
          <>
            <span className={style['heard-sub-menu-item-icon']}>{subMenuItem.icon}</span>
            <span className={style['heard-sub-menu-item-hoverIcon']}>{subMenuItem.hoverIcon}</span>
          </>
          {(subMenuItem.page && (
            <div className={style['heard-sub-menu-label']}>
              {subMenuItem.labelUi ? t(subMenuItem.labelUi) : subMenuItem.label}
            </div>
          )) || (
            <Tooltip title={t('Layout.HeardMenu.pluginMissingDownload')} placement="bottom" zIndex={9999}>
              <div className={style['heard-sub-menu-label']}>
                {subMenuItem.labelUi ? t(subMenuItem.labelUi) : subMenuItem.label}
              </div>
            </Tooltip>
          )}
        </div>
      ))}
    </div>
  )
}
/** 宽度影响展示时的更多菜单 */
const CollapseMenu: React.FC<CollapseMenuProp> = React.memo((props) => {
  const { menuData, moreLeft, isExpand, onMenuSelect } = props
  const { t, i18n } = useI18nNamespaces(['yakitRoute', 'yakitUi'])

  const [show, setShow] = useState<boolean>(false)

  const newMenuData: YakitMenuItemProps[] = routeToMenu(menuData, t)

  const menu = (
    <YakitMenu
      isHint={true}
      data={newMenuData}
      width={136}
      onSelect={({ key }) => {
        const data = keyToRouteInfo(key)
        if (data) onMenuSelect(data)
      }}
    ></YakitMenu>
  )

  return (
    <div className={style['heard-menu-more']} style={{ left: moreLeft }}>
      <YakitPopover
        placement={'bottomLeft'}
        content={menu}
        trigger="hover"
        onOpenChange={(visible) => setShow(visible)}
        classNames={{ root: classNames(style['popover'], style['popover-more']) }}
      >
        <div
          className={classNames(style['heard-menu-item'], style['heard-menu-item-font-weight'], {
            [style['heard-menu-item-open']]: show,
            [style['heard-menu-item-flex-start']]: isExpand,
          })}
        >
          {t('YakitButton.more')}
          {(show && <ChevronUpIcon />) || <ChevronDownOutlined size={16} />}
        </div>
      </YakitPopover>
    </div>
  )
})
