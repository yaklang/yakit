import { readFileSync } from 'node:fs'
import { TextDecoder, TextEncoder } from 'node:util'
import classNames from 'classnames'
import ts from 'typescript'
import debounce from 'lodash/debounce'
import isEqual from 'lodash/isEqual'
import React from 'react'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitRoute } from '@/enums/yakitRoute'
import FirstTabRouteMenu from '../FirstTabRouteMenu/FirstTabRouteMenu'
import { setExperimentalCoding } from '@/pages/ai-agent/coding/experimentalCodingStore'
import type { PublicRouteMenuProps } from '@/routes/newRoute'
import emiter from '@/utils/eventBus/eventBus'
import { useConfigManagementTab } from '@/store'
import { useHttpFlowStore } from '@/store/httpFlow'
import { restoreAIAgentTabCache, serializeAIAgentTabCache } from '@/store/aiAgentTabCache'
import { safeParseFuzzerCache } from '@/store/parseFuzzerCache'
import { openWebFuzzerProject as openProject } from '@/store/webFuzzerProject'
import * as handoff from '@/store/webFuzzerHandoff'
import { dedupeCacheNodesById, dedupeMultipleNodeTree, dedupePageNodesByPageId } from '../cacheNodeDedupe'
import { getWebFuzzerNodeKind } from '../webFuzzerNode'
import {
  applyWebFuzzerTabMutation,
  buildWebFuzzerSnapshot,
  countWebFuzzerTabs,
  filterMissingWebFuzzerNodes,
  getChangedWebFuzzerTabIds,
  getWebFuzzerFocusPageId,
} from '../webFuzzerTabPush'

const routeMenuI18n = vi.hoisted(() => ({ t: (key: string) => key }))
const routeMenuSource = vi.hoisted(() => ({ getPublicRouteMenu: vi.fn<(mode?: unknown) => PublicRouteMenuProps[]>() }))
const routeMenuServices = vi.hoisted(() => ({ notify: vi.fn() }))
const routeMenuEdition = vi.hoisted(() => ({ memfit: false }))

vi.mock('@/i18n/useI18nNamespaces', () => ({
  useI18nNamespaces: () => ({ t: (key: string) => routeMenuI18n.t(key) }),
}))
vi.mock('@/routes/newRoute', () => ({ getPublicRouteMenu: routeMenuSource.getPublicRouteMenu }))
vi.mock('@/store/softMode', () => ({
  YakitModeEnum: { Classic: 'classic', SecurityExpert: 'securityExpert' },
}))
vi.mock('@/utils/notification', () => ({ yakitNotify: routeMenuServices.notify }))
vi.mock('@/utils/envfile', () => ({
  isYakitOrEnpriTrace: () => !routeMenuEdition.memfit,
  isMemfit: () => routeMenuEdition.memfit,
}))

// 执行实际初始化 Effect、AI 恢复方法和新开入口；不加载 Electron、Monaco，也不模拟浏览器的 inert 行为。
const source = ts.createSourceFile(
  'MainOperatorContent.tsx',
  readFileSync('app/renderer/src/main/src/pages/layout/mainOperatorContent/MainOperatorContent.tsx', 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
)
const find = (predicate: (node: ts.Node) => boolean) => {
  const matches: ts.Node[] = []
  const visit = (node: ts.Node) => {
    if (predicate(node)) matches.push(node)
    ts.forEachChild(node, visit)
  }
  visit(source)
  return matches
}
const declaration = (name: string) =>
  find(
    (node) =>
      ts.isVariableDeclaration(node) &&
      (node.name.getText(source) === name || node.name.getText(source) === `[${name}, setInitializing]`),
  )[0] as ts.VariableDeclaration | undefined
const effect = find(
  (node) =>
    ts.isExpressionStatement(node) &&
    ts.isCallExpression(node.expression) &&
    node.expression.expression.getText(source) === 'useEffect' &&
    node.getText(source).includes('const aiReady ='),
)[0].getText(source)
const execute = (code: string, bindings: Record<string, unknown>) => {
  bindings = {
    getWebFuzzerNodeKind,
    rememberInheritedFuzzerSettings: vi.fn(),
    blockWorkspaceEdit: () => false,
    workspacePhase: handoff.workspacePhase,
    buildWebFuzzerSnapshot,
    applyRemoteFuzzerCache: (apply: () => Promise<unknown>) => apply(),
    fuzzerInitializationRef: { current: null },
    webFuzzerFocusEpochRef: { current: 0 },
    ...bindings,
  }
  const js = ts.transpileModule(code, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText
  return new Function(...Object.keys(bindings), js)(...Object.values(bindings))
}
const attribute = (tag: string, name: string, bindings: Record<string, unknown>) => {
  const node = find(
    (node) => ts.isJsxOpeningElement(node) && node.tagName.getText(source) === tag,
  )[0] as ts.JsxOpeningElement
  const attr = node.attributes.properties.find(
    (prop) => ts.isJsxAttribute(prop) && prop.name.getText(source) === name,
  ) as ts.JsxAttribute | undefined
  if (!attr?.initializer || !ts.isJsxExpression(attr.initializer)) return undefined
  return execute(`return ${attr.initializer.expression!.getText(source)}`, bindings)
}
const deferred = <T = string,>() => {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
const settle = () => vi.advanceTimersByTimeAsync(500)

const setupTabActions = () => {
  const fixed = { route: 'ai', routeKey: 'ai' }
  const knowledge = { route: 'knowledge', routeKey: 'knowledge' }
  const first = { route: 'ai', routeKey: 'ai-first' }
  const second = { route: 'ai', routeKey: 'ai-second' }
  const fuzzer = { route: 'wf', routeKey: 'wf' }
  const settings = { route: 'settings', routeKey: 'settings' }
  const tabs = [fixed, knowledge, first, fuzzer, second, settings]
  const aiPage = {
    routeKey: 'ai',
    singleNode: true,
    currentSelectPageId: first.routeKey,
    pageList: [fixed, first, second].map((tab, index) => ({
      pageId: tab.routeKey,
      pageName: tab.routeKey,
      pageParamsInfo: {},
      sortFieId: index,
    })),
  }
  const store = {
    pages: new Map([['ai', aiPage]]),
    setPagesData: vi.fn(),
    removePagesDataCacheById: vi.fn(),
    clearDataByRoute: vi.fn(),
  }
  const destroy = vi.fn()
  const confirm = vi.fn((_options: { onOk: () => void; onCancel?: () => void }) => ({ destroy }))
  const bindings = {
    pageCache: tabs,
    blockWorkspaceEdit: vi.fn(() => false),
    useMemoizedFn: (fn: unknown) => fn,
    usePageInfo: { getState: () => store },
    YakitRoute: { AI_Agent: 'ai', HTTPFuzzer: 'wf' },
    isFixedTab: execute(`return ${declaration('isFixedTab')!.initializer!.getText(source)}`, {
      fixedRoutes: ['ai', 'knowledge'],
      YakitRoute: { AI_Agent: 'ai' },
    }),
    isRouteKeyScopedTab: (route: string) => route === 'ai',
    softMode: 'classic',
    setPageCache: vi.fn(),
    setCurrentTabKey: vi.fn(),
    clearFuzzerSequence: vi.fn(),
    YakitModalConfirm: confirm,
    React: { createElement: vi.fn() },
    ExclamationCircleOutlined: () => null,
    reorder: execute(`return ${declaration('reorder')!.initializer!.getText(source)}`, {}),
  }
  const callback = (name: 'onDragEnd' | 'onRemoveAllTabs' | 'onRemoveOtherTabs') =>
    execute(`return ${declaration(name)!.initializer!.getText(source)}`, bindings)
  return {
    tabs,
    fixed,
    knowledge,
    first,
    second,
    fuzzer,
    settings,
    aiPage,
    store,
    bindings,
    confirm,
    destroy,
    callback,
  }
}

describe('MainOperatorContent first-level tab layout', () => {
  it.each([true, false])('TabContent 按 Memfit 版本选择一级页签组件：%s', (memfit) => {
    const initializer = declaration('TabContent')!.initializer as ts.CallExpression
    const component = initializer.arguments[0] as ts.ArrowFunction
    const markup = (component.body as ts.Block).statements.find(ts.isReturnStatement)!.expression!
    const normal = () => null
    const specialized = () => null
    const tabList = vi.fn((_props: Record<string, unknown>) => null)
    const pageCache = [{ routeKey: 'page' }]
    const onRemove = vi.fn()
    const element = execute(`return ${markup.getText(source)}`, {
      React,
      styles: {},
      classNames,
      ReactResizeDetector: () => null,
      onUpdateMenuBodyHeight: vi.fn(),
      TabList: tabList,
      TabChildren: () => null,
      isMemfit: () => memfit,
      MemfitTabItem: specialized,
      TabItem: normal,
      softMode: 'classic',
      pageCache,
      setPageCache: vi.fn(),
      currentTabKey: 'page',
      setCurrentTabKey: vi.fn(),
      onRemove,
      onDragEnd: vi.fn(),
      openMultipleMenuPage: vi.fn(),
      onSetPageCache: vi.fn(),
      onRestoreHistory: vi.fn(),
      onSaveHistory: vi.fn(),
    })
    renderToStaticMarkup(element)
    expect(tabList.mock.calls[0][0]).toMatchObject({
      ItemComponent: memfit ? specialized : normal,
      pageCache,
      onRemove,
    })
  })

  it.each([
    [0, false],
    [3, false],
    [40, false],
    [40, true],
  ] as const)('keeps the plus outside the scrolling list with %i tabs (Memfit: %s)', (count, memfit) => {
    const initializer = declaration('TabList')!.initializer as ts.CallExpression
    const component = initializer.arguments[0] as ts.ArrowFunction
    const markup = (component.body as ts.Block).statements.find(ts.isReturnStatement)!.expression!
    const pageCache = Array.from({ length: count }, (_, index) => ({
      route: index < 2 ? YakitRoute.AI_Agent : index === 2 ? YakitRoute.AI_REPOSITORY : YakitRoute.DB_HTTPHistory,
      routeKey: index === 0 ? YakitRoute.AI_Agent : `tab-${index}`,
    }))
    const droppable = vi.fn(({ children }) =>
      children({
        droppableProps: { 'data-droppable-id': 'droppable1' },
        innerRef: undefined,
        placeholder: <span data-placeholder="true" />,
      }),
    )
    const element = execute(`return ${markup.getText(source)}`, {
      React,
      styles: new Proxy({}, { get: (_, key) => key }),
      classNames,
      pageCache,
      softMode: 'classic',
      currentTabKey: YakitRoute.AI_Agent,
      onDragEnd: vi.fn(),
      onRemove: vi.fn(),
      setCurrentTabKey: vi.fn(),
      onRightClickOperation: vi.fn(),
      t: (key: string) => key,
      isCommunityEdition: () => true,
      isMemfit: () => memfit,
      MENU_VISIBILITY_GUIDE_TAB_ADD_TARGET: 'menu-visibility-guide-tab-add',
      isMenuVisible: false,
      routeMenuOpen: false,
      setRouteMenuOpen: vi.fn(),
      YakitPopover: ({ children }: { children: ReactNode }) => children,
      FirstTabRouteMenu: () => null,
      DragDropContext: ({ children }: { children: ReactNode }) => children,
      Droppable: droppable,
      ItemComponent: ({
        item,
        className,
        isFixed,
      }: {
        item: { routeKey: string }
        className: string
        isFixed: boolean
      }) => <span data-tab={item.routeKey} className={className} data-fixed={isFixed} />,
      isFixedTab: execute(`return ${declaration('isFixedTab')!.initializer!.getText(source)}`, {
        fixedRoutes: [YakitRoute.AI_Agent, YakitRoute.AI_REPOSITORY],
        YakitRoute,
      }),
      getTabSizeClass: execute(`return ${declaration('getTabSizeClass')!.initializer!.getText(source)}`, {}),
      YakitRoute,
      PlusSmOutlined: ({ size }: { size: number }) => <svg width={size} height={size} />,
      YakitButton: ({
        children,
        className,
        'aria-label': label,
      }: {
        children: ReactNode
        className: string
        'aria-label': string
      }) => (
        <button type="button" className={className} aria-label={label}>
          {children}
        </button>
      ),
    })
    const container = document.createElement('div')
    container.innerHTML = renderToStaticMarkup(element)
    const list = container.querySelector('.tab-menu-first')!
    const plus = container.querySelector('.tab-menu-first-add')!

    expect(list.nextElementSibling).toBe(plus)
    expect(plus.parentElement).toHaveClass('tab-menu-first-bar')
    expect(list.contains(plus)).toBe(false)
    expect(plus.querySelector('button')).toHaveAttribute('aria-label', 'YakitButton.add')
    expect(plus.querySelector('svg')).toHaveAttribute('width', memfit ? '16' : '12')
    expect(plus.querySelector('svg')).toHaveAttribute('height', memfit ? '16' : '12')
    expect(Array.from(list.querySelectorAll('[data-tab]'), (tab) => tab.getAttribute('data-tab'))).toEqual(
      pageCache.map((tab) => tab.routeKey),
    )
    if (count) {
      const tabs = list.querySelectorAll('[data-tab]')
      expect(tabs[0]).toHaveClass('tab-size-active')
      expect(tabs[0]).not.toHaveClass('tab-size-fixed')
      expect(tabs[0]).toHaveAttribute('data-fixed', 'true')
      expect(tabs[1]).toHaveClass('tab-size')
      expect(tabs[1]).not.toHaveClass('tab-size-fixed', 'tab-size-active')
      expect(tabs[1]).toHaveAttribute('data-fixed', 'false')
      expect(tabs[2]).toHaveClass('tab-size-fixed')
      expect(tabs[2]).not.toHaveClass('tab-size-active')
    }
    expect(list.lastElementChild).toHaveAttribute('data-placeholder', 'true')
    expect(droppable.mock.calls[0][0]).toMatchObject({ droppableId: 'droppable1', direction: 'horizontal' })
  })
})

const extraRouteLabels = {
  zh: ['字典管理', '代理管理', '热加载管理', 'Yak Runner', '靶场'],
  en: ['Payload', 'Proxy Management', 'HotPatch Management', 'Yak Runner', 'Vulinbox'],
}
const zhCatalog = ['智能助手', '工具', ...extraRouteLabels.zh]
const enCatalog = ['AI Agent', 'Tools', ...extraRouteLabels.en]

describe('MainOperatorContent route picker', () => {
  afterEach(() => {
    routeMenuEdition.memfit = false
    cleanup()
    vi.restoreAllMocks()
    useConfigManagementTab.setState({ configManagementActiveTab: 'payload' })
  })

  const setupPicker = (community = true, menuVisible = false, softMode = 'classic') => {
    routeMenuServices.notify.mockReset()
    let language = 'zh'
    let currentMenuVisible = menuVisible
    const translations: Record<string, Record<string, string>> = {
      zh: {
        'YakitRoute.agent': '智能助手',
        'YakitRoute.tools': '工具',
        'YakitRoute.plugins': '插件',
        'YakitRoute.Payload': '字典管理',
        'Layout.ExtraMenu.proxyManagement': '代理管理',
        'Layout.ExtraMenu.hotPatchManagement': '热加载管理',
        'YakitRoute.YakRunner': 'Yak Runner',
        'YakitRoute.WebFuzzer': 'WebFuzzer',
        'YakitRoute.range': '靶场',
      },
      en: {
        'YakitRoute.agent': 'AI Agent',
        'YakitRoute.tools': 'Tools',
        'YakitRoute.plugins': 'Plugins',
        'YakitRoute.Payload': 'Payload',
        'Layout.ExtraMenu.proxyManagement': 'Proxy Management',
        'Layout.ExtraMenu.hotPatchManagement': 'HotPatch Management',
        'YakitRoute.YakRunner': 'Yak Runner',
        'YakitRoute.range': 'Vulinbox',
      },
    }
    routeMenuI18n.t = (key: string) => translations[language][key] || key
    const agent = { page: YakitRoute.AI_Agent, label: '智能助手', labelUi: 'YakitRoute.agent' }
    const tools = { page: YakitRoute.AI_Tool, label: '工具', labelUi: 'YakitRoute.tools' }
    const getPublicRouteMenu = routeMenuSource.getPublicRouteMenu
    getPublicRouteMenu.mockReset().mockReturnValue([{ page: undefined, label: 'AI', children: [agent, tools] }])
    const Component = execute(`return ${declaration('TabList')!.initializer!.getText(source)}`, {
      React,
      getDefaultFixedTabs: () => [],
      useState: React.useState,
      useI18nNamespaces: () => ({ t: routeMenuI18n.t }),
      useMenuHeight: (select: (state: { isMenuVisible: boolean }) => unknown) =>
        select({ isMenuVisible: currentMenuVisible }),
      useFuzzerSequence: () => ({ clearFuzzerSequence: vi.fn() }),
      shallow: () => true,
      useMemoizedFn: (fn: unknown) => fn,
      isCommunityEdition: () => community,
      isMemfit: () => routeMenuEdition.memfit,
      MENU_VISIBILITY_GUIDE_TAB_ADD_TARGET: 'menu-visibility-guide-tab-add',
      styles: new Proxy({}, { get: (_, key) => key }),
      classNames,
      DragDropContext: ({ children }: { children: ReactNode }) => children,
      Droppable: ({ children }: { children: (provided: unknown) => ReactNode }) =>
        children({ droppableProps: {}, innerRef: undefined, placeholder: null }),
      TabItem: () => null,
      YakitPopover,
      FirstTabRouteMenu,
      YakitButton,
      PlusSmOutlined: () => <svg />,
    })
    const props = {
      ItemComponent: () => null,
      softMode,
      pageCache: [],
      setPageCache: vi.fn(),
      currentTabKey: '',
      setCurrentTabKey: vi.fn(),
      onDragEnd: vi.fn(),
      onRemove: vi.fn(),
    }
    const view = render(<Component {...props} />)
    const open = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'YakitButton.add' }))
      await screen.findByRole('textbox', { name: 'YakitInput.search' })
    }
    return {
      view,
      open,
      getPublicRouteMenu,
      changeLanguage: (next: string) => {
        language = next
        view.rerender(<Component {...props} pageCache={[]} />)
      },
      setMenuVisible: (visible: boolean) => {
        currentMenuVisible = visible
        view.rerender(<Component {...props} pageCache={[]} />)
      },
      changeMode: (next: string) => {
        props.softMode = next
        view.rerender(<Component {...props} pageCache={[]} />)
      },
    }
  }

  const attachMenuNavigation = (openedRoutes: YakitRoute[] = []) => {
    const openMenuPage = vi.fn()
    const openMultipleMenuPage = vi.fn()
    const setCurrentTabKey = vi.fn()
    const addBugTest = vi.fn()
    const addYakRunnerAuditCodePage = vi.fn()
    const extraOpenMenuPage = execute(`return ${declaration('extraOpenMenuPage')!.initializer!.getText(source)}`, {
      useMemoizedFn: (fn: unknown) => fn,
      YakitRoute,
      isIndependentTabRoute: (route: YakitRoute) => route === YakitRoute.Plugin_OP,
      SingletonPageRoute: [YakitRoute.YakRunner_Audit_Code],
      pageCache: openedRoutes.map((route) => ({ route })),
      openMenuPage,
      openMultipleMenuPage,
      setCurrentTabKey,
      openAIAgentPage: vi.fn(),
    })
    const menuOpenPage = execute(`return ${declaration('menuOpenPage')!.initializer!.getText(source)}`, {
      useMemoizedFn: (fn: unknown) => fn,
      JSONParseLog: JSON.parse,
      yakitNotify: routeMenuServices.notify,
      extraOpenMenuPage,
    })
    const onOpenPage = execute(`return ${declaration('onOpenPage')!.initializer!.getText(source)}`, {
      useMemoizedFn: (fn: unknown) => fn,
      JSONParseLog: JSON.parse,
      YakitRoute,
      YakitRouteToPageInfo: { [YakitRoute.DataCompare]: { label: '数据对比' } },
      extraOpenMenuPage,
      addBugTest,
      addPoC: vi.fn(),
      addYakRunnerAuditCodePage,
    })
    emiter.on('menuOpenPage', menuOpenPage)
    emiter.on('openPage', onOpenPage)
    return {
      openMenuPage,
      openMultipleMenuPage,
      setCurrentTabKey,
      addBugTest,
      addYakRunnerAuditCodePage,
      dispose: () => {
        emiter.off('menuOpenPage', menuOpenPage)
        emiter.off('openPage', onOpenPage)
      },
    }
  }

  it('navigates to PoC through the normal menu initialization instead of its URL command', async () => {
    const app = setupPicker()
    app.getPublicRouteMenu.mockReturnValue([
      { page: undefined, label: '工具', children: [{ page: YakitRoute.PoC, label: '专项漏洞检测' }] },
    ])
    const navigation = attachMenuNavigation()
    try {
      await app.open()
      fireEvent.click(screen.getByText('专项漏洞检测'))
      expect(navigation.openMultipleMenuPage).toHaveBeenCalledExactlyOnceWith({ route: YakitRoute.PoC })
      expect(navigation.addBugTest).not.toHaveBeenCalled()
    } finally {
      navigation.dispose()
    }
  })

  it('focuses an existing audit page without sending new audit parameters or resetting it', async () => {
    const app = setupPicker()
    app.getPublicRouteMenu.mockReturnValue([
      { page: undefined, label: '审计', children: [{ page: YakitRoute.YakRunner_Audit_Code, label: '代码审计' }] },
    ])
    const navigation = attachMenuNavigation([YakitRoute.YakRunner_Audit_Code])
    try {
      await app.open()
      fireEvent.click(screen.getByText('代码审计'))
      expect(navigation.setCurrentTabKey).toHaveBeenCalledExactlyOnceWith(YakitRoute.YakRunner_Audit_Code)
      expect(navigation.addYakRunnerAuditCodePage).not.toHaveBeenCalled()
      expect(navigation.openMenuPage).not.toHaveBeenCalled()
    } finally {
      navigation.dispose()
    }
  })

  it('clears comparison data before navigating to a fresh data comparison page', async () => {
    const app = setupPicker()
    app.getPublicRouteMenu.mockReturnValue([
      { page: undefined, label: '工具', children: [{ page: YakitRoute.DataCompare, label: '数据对比' }] },
    ])
    const previous = useHttpFlowStore.getState()
    useHttpFlowStore.setState({
      token: 'old-comparison',
      flag: 'left',
      dataMap: new Map([['old-comparison', { type: 1, left: { content: 'old', language: 'http' } }]]),
    })
    const navigation = attachMenuNavigation()
    let comparisonAtOpen: { token: string; dataMapSize: number } | undefined
    navigation.openMultipleMenuPage.mockImplementation(() => {
      const { token, dataMap } = useHttpFlowStore.getState()
      comparisonAtOpen = { token, dataMapSize: dataMap.size }
    })
    try {
      await app.open()
      fireEvent.click(screen.getByText('数据对比'))
      expect(navigation.openMultipleMenuPage).toHaveBeenCalledExactlyOnceWith({ route: YakitRoute.DataCompare })
      expect(comparisonAtOpen).toEqual({ token: '', dataMapSize: 0 })
      expect(useHttpFlowStore.getState().flag).toBe('')
    } finally {
      navigation.dispose()
      useHttpFlowStore.setState(previous)
    }
  })

  it('opens the clicked route through the menu navigation event', async () => {
    const app = setupPicker()
    const emit = vi.spyOn(emiter, 'emit')
    await app.open()
    const item = screen.getAllByRole('listitem')[0]
    expect(item.tagName).toBe('DIV')
    fireEvent.click(item)
    expect(emit).toHaveBeenCalledExactlyOnceWith('menuOpenPage', JSON.stringify({ route: YakitRoute.AI_Agent }))
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
  })

  it('opens the route associated with a translated search result', async () => {
    const app = setupPicker()
    const emit = vi.spyOn(emiter, 'emit')
    await app.open()
    app.changeLanguage('en')
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'tool' } })
    await waitFor(() => expect(screen.getByRole('listitem')).toHaveTextContent('Tools'))
    fireEvent.click(screen.getByRole('listitem'))
    expect(emit).toHaveBeenCalledExactlyOnceWith('menuOpenPage', JSON.stringify({ route: YakitRoute.AI_Tool }))
  })

  it('excludes individual plugin entries while keeping ordinary routes available', async () => {
    const app = setupPicker()
    const emit = vi.spyOn(emiter, 'emit')
    app.getPublicRouteMenu.mockReturnValue([
      {
        page: undefined,
        label: '插件',
        children: [
          { page: YakitRoute.Plugin_OP, label: '子域名收集', yakScripName: 'subdomain' },
          { page: YakitRoute.Plugin_OP, label: '基础爬虫', yakScripName: 'crawler', yakScriptId: 1 },
          { page: YakitRoute.Codec, label: 'Codec' },
        ],
      },
    ])
    await app.open()
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Codec', ...extraRouteLabels.zh])
    expect(screen.queryByText('子域名收集')).toBeNull()
    expect(screen.queryByText('基础爬虫')).toBeNull()
    fireEvent.click(screen.getByText('Codec'))
    expect(emit).toHaveBeenCalledExactlyOnceWith('menuOpenPage', JSON.stringify({ route: YakitRoute.Codec }))
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
  })

  it('hides individual plugins and still lists the top-bar pages', async () => {
    const app = setupPicker()
    const emit = vi.spyOn(emiter, 'emit')
    app.getPublicRouteMenu.mockReturnValue([
      {
        page: undefined,
        label: '插件',
        children: [{ page: YakitRoute.Plugin_OP, label: '基础爬虫', yakScripName: 'crawler' }],
      },
    ])
    await app.open()
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(extraRouteLabels.zh)
    expect(screen.queryByText('基础爬虫')).toBeNull()
    expect(screen.queryByText('YakitEmpty.noData')).toBeNull()
    expect(emit).not.toHaveBeenCalled()
  })

  it('opens only on click and filters the displayed labels in the current language', async () => {
    const app = setupPicker()
    expect(screen.queryByRole('textbox')).toBeNull()
    fireEvent.mouseEnter(app.view.container.querySelector('.tab-menu-first-add')!)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 150))
    })
    expect(screen.queryByRole('textbox')).toBeNull()
    await app.open()
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(zhCatalog)
    const input = screen.getByRole('textbox', { name: 'YakitInput.search' })
    fireEvent.change(input, { target: { value: '助手' } })
    await waitFor(() => expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['智能助手']))
    app.changeLanguage('en')
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByText('YakitEmpty.noData')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'aGe' } })
    await waitFor(() =>
      expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'AI Agent',
        'Proxy Management',
        'HotPatch Management',
      ]),
    )
    fireEvent.change(input, { target: { value: '' } })
    await waitFor(() => expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(enCatalog))
  })

  it('reuses flattened routes while searching and translating, and rebuilds only when the route mode changes', async () => {
    const app = setupPicker()
    const readChildren = vi.fn(() => [
      { page: YakitRoute.AI_Agent, label: '智能助手', labelUi: 'YakitRoute.agent' },
      { page: YakitRoute.AI_Tool, label: '工具', labelUi: 'YakitRoute.tools' },
    ])
    app.getPublicRouteMenu.mockReturnValue([
      {
        page: undefined,
        label: 'AI',
        get children() {
          return readChildren()
        },
      },
    ])
    await app.open()
    expect(app.getPublicRouteMenu).toHaveBeenCalledTimes(1)
    expect(readChildren).toHaveBeenCalledTimes(1)

    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: '助手' } })
    await waitFor(() => expect(screen.getByRole('listitem')).toHaveTextContent('智能助手'))
    app.changeLanguage('en')
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    fireEvent.change(input, { target: { value: 'aGe' } })
    await waitFor(() =>
      expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
        'AI Agent',
        'Proxy Management',
        'HotPatch Management',
      ]),
    )
    app.changeMode('securityExpert')
    expect(app.getPublicRouteMenu).toHaveBeenCalledTimes(1)
    expect(readChildren).toHaveBeenCalledTimes(1)

    app.changeMode('scan')
    expect(app.getPublicRouteMenu).toHaveBeenCalledTimes(2)
    expect(app.getPublicRouteMenu).toHaveBeenLastCalledWith('scan')
    expect(readChildren).toHaveBeenCalledTimes(2)
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'AI Agent',
      'Proxy Management',
      'HotPatch Management',
    ])
  })

  it('updates input immediately and waits 300ms after the latest change before filtering', () => {
    setupPicker()
    vi.useFakeTimers()
    try {
      const view = render(<FirstTabRouteMenu softMode={undefined} />)
      const input = screen.getByRole('textbox', { name: 'YakitInput.search' })
      fireEvent.change(input, { target: { value: '助手' } })
      expect(input).toHaveValue('助手')
      act(() => vi.advanceTimersByTime(299))
      expect(screen.getAllByRole('listitem')).toHaveLength(zhCatalog.length)

      fireEvent.change(input, { target: { value: '工具' } })
      expect(input).toHaveValue('工具')
      act(() => vi.advanceTimersByTime(299))
      expect(screen.getAllByRole('listitem')).toHaveLength(zhCatalog.length)
      act(() => vi.advanceTimersByTime(1))
      expect(screen.getByRole('listitem')).toHaveTextContent('工具')

      fireEvent.change(input, { target: { value: '' } })
      act(() => vi.advanceTimersByTime(300))
      expect(screen.getAllByRole('listitem')).toHaveLength(zhCatalog.length)
      view.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('filters immediately after idle and debounces subsequent input for 300ms', () => {
    setupPicker()
    vi.useFakeTimers()
    const view = render(<FirstTabRouteMenu softMode={undefined} />)
    try {
      const input = screen.getByRole('textbox', { name: 'YakitInput.search' })
      act(() => vi.advanceTimersByTime(300))

      fireEvent.change(input, { target: { value: '助手' } })
      expect(input).toHaveValue('助手')
      expect(screen.getByRole('listitem')).toHaveTextContent('智能助手')

      act(() => vi.advanceTimersByTime(200))
      fireEvent.change(input, { target: { value: '工具' } })
      expect(input).toHaveValue('工具')
      expect(screen.getByRole('listitem')).toHaveTextContent('智能助手')
      act(() => vi.advanceTimersByTime(299))
      expect(screen.getByRole('listitem')).toHaveTextContent('智能助手')
      act(() => vi.advanceTimersByTime(1))
      expect(screen.getByRole('listitem')).toHaveTextContent('工具')

      act(() => vi.advanceTimersByTime(300))
      fireEvent.change(input, { target: { value: '' } })
      expect(input).toHaveValue('')
      expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(zhCatalog)
    } finally {
      view.unmount()
      vi.useRealTimers()
    }
  })

  it('hides AI_Worktrees until experimental Coding Agent is enabled', () => {
    const app = setupPicker()
    app.getPublicRouteMenu.mockReturnValue([
      {
        page: undefined,
        label: 'AI',
        children: [
          { page: YakitRoute.AI_Agent, label: '智能助手', labelUi: 'YakitRoute.agent' },
          { page: YakitRoute.AI_Worktrees, label: '工作树', labelUi: 'YakitRoute.ai-worktrees' },
        ],
      },
    ])
    setExperimentalCoding(false)
    const view = render(<FirstTabRouteMenu softMode={undefined} />)
    try {
      expect(screen.getAllByRole('listitem').map((item) => item.textContent)).not.toContain('YakitRoute.ai-worktrees')
      act(() => setExperimentalCoding(true))
      expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toContain('YakitRoute.ai-worktrees')
      act(() => setExperimentalCoding(false))
      expect(screen.getAllByRole('listitem').map((item) => item.textContent)).not.toContain('YakitRoute.ai-worktrees')
    } finally {
      setExperimentalCoding(false)
      view.unmount()
    }
  })

  it('keeps the popup open after mouse leave and resets search when toggled closed and reopened', async () => {
    const app = setupPicker()
    await app.open()
    const popup = document.querySelector('.tab-route-popover')!
    const trigger = app.view.container.querySelector('.tab-menu-first-add')!
    fireEvent.mouseLeave(trigger)
    fireEvent.mouseLeave(popup)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350))
    })
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '助手' } })
    await waitFor(() => expect(screen.getByRole('listitem')).toHaveTextContent('智能助手'))
    fireEvent.click(screen.getByRole('button', { name: 'YakitButton.add' }))
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull())
    await app.open()
    expect(screen.getByRole('textbox')).toHaveValue('')
    expect(screen.getAllByRole('listitem')).toHaveLength(zhCatalog.length)
  })

  it.each([
    [true, false, true],
    [true, true, true],
    [false, false, false],
    [false, true, false],
  ])('shows the plus only for community=%s with menuVisible=%s', (community, menuVisible, expected) => {
    setupPicker(community, menuVisible)
    expect(screen.queryByRole('button', { name: 'YakitButton.add' }) !== null).toBe(expected)
  })

  it('keeps the plus and search state when menu visibility changes', async () => {
    const app = setupPicker(true, true)
    expect(screen.getByRole('button', { name: 'YakitButton.add' })).toBeInTheDocument()
    await app.open()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '助手' } })
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1))
    app.setMenuVisible(false)
    expect(screen.getByRole('button', { name: 'YakitButton.add' })).toBeInTheDocument()
    expect(screen.getByRole('textbox')).toHaveValue('助手')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    app.setMenuVisible(true)
    expect(screen.getByRole('button', { name: 'YakitButton.add' })).toBeInTheDocument()
    expect(screen.getByRole('textbox')).toHaveValue('助手')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('Memfit 从「+」搜索并打开 WebFuzzer', async () => {
    routeMenuEdition.memfit = true
    const app = setupPicker()
    const emit = vi.spyOn(emiter, 'emit')
    await app.open()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'webfuzzer' } })
    await waitFor(() => expect(screen.getByRole('listitem')).toHaveTextContent('WebFuzzer'))
    fireEvent.click(screen.getByRole('listitem'))
    expect(emit).toHaveBeenCalledExactlyOnceWith('menuOpenPage', JSON.stringify({ route: YakitRoute.HTTPFuzzer }))
  })

  it('opens payload, proxy, hot patch, Yak Runner and the range from the route menu', async () => {
    const app = setupPicker()
    const emit = vi.spyOn(emiter, 'emit')
    await app.open()

    fireEvent.change(screen.getByRole('textbox'), { target: { value: '字典' } })
    await waitFor(() => expect(screen.getByRole('listitem')).toHaveTextContent('字典管理'))
    fireEvent.click(screen.getByRole('listitem'))
    expect(useConfigManagementTab.getState().configManagementActiveTab).toBe('payload')
    expect(emit).toHaveBeenCalledExactlyOnceWith('menuOpenPage', JSON.stringify({ route: YakitRoute.ConfigManagement }))

    await app.open()
    emit.mockClear()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '代理' } })
    await waitFor(() => expect(screen.getByRole('listitem')).toHaveTextContent('代理管理'))
    fireEvent.click(screen.getByRole('listitem'))
    expect(useConfigManagementTab.getState().configManagementActiveTab).toBe('proxy')
    expect(emit).toHaveBeenCalledExactlyOnceWith('menuOpenPage', JSON.stringify({ route: YakitRoute.ConfigManagement }))

    await app.open()
    emit.mockClear()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '热加载' } })
    await waitFor(() => expect(screen.getByRole('listitem')).toHaveTextContent('热加载管理'))
    fireEvent.click(screen.getByRole('listitem'))
    expect(useConfigManagementTab.getState().configManagementActiveTab).toBe('hotPatch')

    await app.open()
    emit.mockClear()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Yak' } })
    await waitFor(() => expect(screen.getByRole('listitem')).toHaveTextContent('Yak Runner'))
    fireEvent.click(screen.getByRole('listitem'))
    expect(emit).toHaveBeenCalledExactlyOnceWith('menuOpenPage', JSON.stringify({ route: YakitRoute.YakScript }))

    await app.open()
    emit.mockClear()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '靶场' } })
    await waitFor(() => expect(screen.getByRole('listitem')).toHaveTextContent('靶场'))
    fireEvent.click(screen.getByRole('listitem'))
    expect(emit).toHaveBeenCalledExactlyOnceWith(
      'menuOpenPage',
      JSON.stringify({ route: YakitRoute.Beta_VulinboxManager }),
    )
    expect(useConfigManagementTab.getState().configManagementActiveTab).toBe('hotPatch')
  })

  it('uses the edition route catalog in security expert mode, which has no grouped menu of its own', async () => {
    const app = setupPicker(true, false, 'securityExpert')
    await app.open()
    expect(app.getPublicRouteMenu).toHaveBeenCalledWith('classic')
  })
})

describe('MainOperatorContent 删除历史会话后的页签', () => {
  const setupDelete = (active: string, hasFixed = true) => {
    const { tabs, fixed, first, second, settings, bindings, store } = setupTabActions()
    const pages = hasFixed ? tabs : tabs.filter((page) => page !== fixed)
    const pageStore = {
      ...store,
      getCurrentSelectPageId: () => first.routeKey,
      setCurrentSelectPageId: vi.fn(),
    }
    const close = execute(`return ${declaration('onCloseDeletedAISessionTabs')!.initializer!.getText(source)}`, {
      ...bindings,
      getPageCache: () => pages,
      usePageInfo: { getState: () => pageStore },
      setCurrentTabKey: (select: (key: string) => string) => {
        active = select(active)
      },
    })
    close([first.routeKey, second.routeKey, fixed.routeKey, settings.routeKey, first.routeKey])
    return { active, pages, fixed, first, second, bindings, pageStore }
  }

  it('批量关闭指定会话并选中原固定欢迎页，保留其他路由和固定页内容', () => {
    const { active, pages, fixed, first, second, bindings, pageStore } = setupDelete('ai-second')
    expect(active).toBe(fixed.routeKey)
    expect(bindings.setPageCache).toHaveBeenCalledExactlyOnceWith(pages.filter((p) => p !== first && p !== second))
    expect(pageStore.removePagesDataCacheById.mock.calls).toEqual([
      ['ai', first.routeKey],
      ['ai', second.routeKey],
    ])
    expect(pageStore.setCurrentSelectPageId).toHaveBeenCalledWith('ai', fixed.routeKey)
  })

  it('后台删除时保留删除完成时正在浏览的页签', () => {
    expect(setupDelete('settings').active).toBe('settings')
  })

  it('没有固定欢迎页时回到最近的前一个存活页签', () => {
    expect(setupDelete('ai-second', false).active).toBe('wf')
  })
})

describe('MainOperatorContent openPage dispatch', () => {
  const setupDispatch = () => {
    const extraOpenMenuPage = vi.fn()
    const openAIAgentPage = vi.fn()
    const catalogRoutes = [
      YakitRoute.AI_REPOSITORY,
      YakitRoute.AI_Memory,
      YakitRoute.AI_Tool,
      YakitRoute.AI_Forge,
      YakitRoute.HTTPFuzzer,
      YakitRoute.Codec,
      YakitRoute.DB_HTTPHistory,
    ]
    const open = execute(`return ${declaration('onOpenPage')!.initializer!.getText(source)}`, {
      useMemoizedFn: (fn: unknown) => fn,
      JSONParseLog: JSON.parse,
      YakitRoute,
      YakitRouteToPageInfo: Object.fromEntries(catalogRoutes.map((route) => [route, { label: route }])),
      extraOpenMenuPage,
      openAIAgentPage,
    })
    return { open, extraOpenMenuPage, openAIAgentPage, catalogRoutes }
  }

  it('does not treat parameterized commands without dedicated handlers as menu navigation', () => {
    const app = setupDispatch()
    app.catalogRoutes.forEach((route) => app.open(JSON.stringify({ route, params: {} })))
    expect(app.extraOpenMenuPage).not.toHaveBeenCalled()
  })

  it('keeps dedicated route initialization and its parameters', () => {
    const app = setupDispatch()
    const params = { id: 'new-session' }
    app.open(JSON.stringify({ route: YakitRoute.AI_Agent, params }))
    expect(app.openAIAgentPage).toHaveBeenCalledExactlyOnceWith(params)
    expect(app.extraOpenMenuPage).not.toHaveBeenCalled()
  })

  it('ignores missing or unknown routes', () => {
    const app = setupDispatch()
    app.open('{}')
    app.open(JSON.stringify({ route: 'unknown-route', params: {} }))
    expect(app.extraOpenMenuPage).not.toHaveBeenCalled()
  })
})

describe('MainOperatorContent first-level tab actions', () => {
  it('persists AI ordering from the actual drag result while preserving page metadata', () => {
    const app = setupTabActions()
    app.callback('onDragEnd')({
      source: { droppableId: 'droppable1', index: 4 },
      destination: { droppableId: 'droppable1', index: 2 },
    })

    expect(app.bindings.setPageCache).toHaveBeenCalledExactlyOnceWith([
      app.fixed,
      app.knowledge,
      app.second,
      app.first,
      app.fuzzer,
      app.settings,
    ])
    expect(app.store.setPagesData).toHaveBeenCalledExactlyOnceWith('ai', {
      ...app.aiPage,
      pageList: app.aiPage.pageList.map((node, index) => ({ ...node, sortFieId: [0, 3, 2][index] })),
    })
    expect(app.aiPage.pageList.map((node) => node.sortFieId)).toEqual([0, 1, 2])
  })

  it.each([undefined, { droppableId: 'droppable2', index: 0 }])(
    'does not update tabs or cache for a cancelled or unrelated drag: %s',
    (destination) => {
      const app = setupTabActions()
      app.callback('onDragEnd')({ source: { droppableId: 'droppable1', index: 2 }, destination })
      expect(app.bindings.setPageCache).not.toHaveBeenCalled()
      expect(app.store.setPagesData).not.toHaveBeenCalled()
    },
  )

  it.each(['onRemoveAllTabs', 'onRemoveOtherTabs'] as const)(
    'blocks %s even when confirmation predates the lock',
    (name) => {
      const app = setupTabActions()
      const close = app.callback(name)
      close(app.first, 2)
      app.bindings.blockWorkspaceEdit.mockReturnValue(true)
      close(app.first, 2)
      expect(app.confirm).toHaveBeenCalledOnce()
      app.confirm.mock.calls[0][0].onOk()
      expect(app.bindings.setPageCache).not.toHaveBeenCalled()
      expect(app.store.clearDataByRoute).not.toHaveBeenCalled()
      expect(app.bindings.clearFuzzerSequence).not.toHaveBeenCalled()
    },
  )

  it('closes all optional tabs and retains both fixed Memfit pages', () => {
    const app = setupTabActions()
    app.callback('onRemoveAllTabs')(app.first, 2)
    app.confirm.mock.calls[0][0].onOk()

    expect(app.bindings.setPageCache).toHaveBeenCalledExactlyOnceWith([app.fixed, app.knowledge])
    expect(app.bindings.setCurrentTabKey).toHaveBeenCalledExactlyOnceWith('knowledge')
    expect(app.store.removePagesDataCacheById.mock.calls).toEqual([
      ['ai', 'ai-first'],
      ['ai', 'ai-second'],
    ])
    expect(app.store.clearDataByRoute.mock.calls).toEqual([['wf'], ['settings']])
    expect(app.bindings.clearFuzzerSequence).toHaveBeenCalledTimes(1)
    expect(app.destroy).toHaveBeenCalledTimes(1)
  })

  it.each(['first', 'fixed', 'fuzzer'] as const)(
    'closes other tabs while retaining the selected %s and fixed pages without duplicates',
    (selection) => {
      const app = setupTabActions()
      const selected = app[selection]
      app.callback('onRemoveOtherTabs')(selected)
      app.confirm.mock.calls[0][0].onOk()

      const expectedTabs = selection === 'fixed' ? [app.knowledge, app.fixed] : [app.fixed, app.knowledge, selected]
      expect(app.bindings.setPageCache).toHaveBeenCalledExactlyOnceWith(expectedTabs)
      expect(app.bindings.setCurrentTabKey).toHaveBeenCalledExactlyOnceWith(selected.routeKey)
      expect(app.store.removePagesDataCacheById.mock.calls).toEqual(
        selection === 'first'
          ? [['ai', 'ai-second']]
          : [
              ['ai', 'ai-first'],
              ['ai', 'ai-second'],
            ],
      )
      expect(app.store.clearDataByRoute.mock.calls).toEqual(
        selection === 'fuzzer' ? [['settings']] : [['wf'], ['settings']],
      )
      expect(app.bindings.clearFuzzerSequence).toHaveBeenCalledTimes(selection === 'fuzzer' ? 0 : 1)
      expect(app.destroy).toHaveBeenCalledTimes(1)
    },
  )

  it.each(['onRemoveAllTabs', 'onRemoveOtherTabs'] as const)(
    '%s leaves tabs and persisted state untouched when confirmation is cancelled',
    (name) => {
      const app = setupTabActions()
      app.callback(name)(app.first, 2)
      expect(app.confirm).toHaveBeenCalledTimes(1)
      app.confirm.mock.calls[0][0].onCancel?.()

      expect(app.bindings.setPageCache).not.toHaveBeenCalled()
      expect(app.bindings.setCurrentTabKey).not.toHaveBeenCalled()
      expect(app.store.removePagesDataCacheById).not.toHaveBeenCalled()
      expect(app.store.clearDataByRoute).not.toHaveBeenCalled()
      expect(app.bindings.clearFuzzerSequence).not.toHaveBeenCalled()
    },
  )
})

// 拖拽克隆预览是渲染函数，无法像回调那样直接执行：按组件源码原位转译，替换 React.createElement 后收集 JSX 结构。
const setupDragClone = (subPage: any, draggableId: string, selectSubMenu?: { id: string }) => {
  const nodes: any[] = []
  const createElement = (type: unknown, props: Record<string, any> | null, ...children: unknown[]) => {
    const node = {
      type,
      props: props || {},
      children: children.filter((child) => typeof child !== 'boolean'),
    }
    nodes.push(node)
    return node
  }
  // CSS Modules key 经 Proxy 原样返回为类名字符串，可直接断言
  const styles = new Proxy({}, { get: (_target, key: string) => key }) as Record<string, string>
  const bindings = {
    classNames,
    getPageItemById: execute(`return ${declaration('getPageItemById')!.initializer!.getText(source)}`, {}),
    useWebFuzzerGroupColorStyle: (color?: string) => (color ? { 'group-color': color } : {}),
    React: { createElement, memo: (fn: unknown) => fn },
    XSolid: 'XSolid',
    styles,
  }
  const DroppableClone = execute(`return (${declaration('DroppableClone')!.initializer!.getText(source)})`, bindings)
  DroppableClone({ subPage, selectSubMenu, draggableId })
  const classesOf = (node: any) => `${node.props.className || ''}`.split(' ').filter(Boolean)
  const container = () => nodes.find((node) => classesOf(node).includes('tab-menu-sub-item'))
  const line = () => nodes.find((node) => classesOf(node).includes('tab-menu-sub-item-line'))
  const verbose = () => nodes.find((node) => node.props.className === 'content-ellipsis')
  return { nodes, classesOf, container, line, verbose }
}

describe('MainOperatorContent drag clone preview', () => {
  const subPage = [
    {
      id: 'wf-group',
      verbose: '分组',
      groupId: 'wf-group',
      color: '#F49E4C',
      groupChildren: [
        { id: 'wf-1', verbose: '请求一', groupId: 'wf-group', sortFieId: 1 },
        { id: 'wf-2', verbose: '请求二', groupId: 'wf-group', sortFieId: 2 },
      ],
    },
  ]

  it('renders the dragged tab label with active styling while the tab is selected', () => {
    const { classesOf, container, line, verbose } = setupDragClone(subPage, 'wf-2', { id: 'wf-2' })

    expect(classesOf(container())).toEqual(
      expect.arrayContaining([
        'tab-menu-sub-item',
        'tab-menu-sub-item-active',
        'tab-menu-sub-item-dragging',
        'tab-menu-sub-item-combine-custom-color',
      ]),
    )
    expect(container().props.style).toEqual({ 'group-color': '#F49E4C' })
    expect(classesOf(line())).toContain('tab-menu-sub-item-line')
    expect(verbose().children).toEqual(['请求二'])
    // 预览内容只含标签名文本，回归引入文档图标时此断言与源断言同时失败
    expect(source.text).not.toContain('SolidDocumentTextIcon')
  })

  it('renders the dragged tab label without active styling while another tab is selected', () => {
    const { classesOf, container, line, verbose } = setupDragClone(subPage, 'wf-2', { id: 'wf-1' })

    expect(classesOf(container())).not.toContain('tab-menu-sub-item-active')
    expect(classesOf(container())).toContain('tab-menu-sub-item-combine-custom-color')
    expect(line()).toBeUndefined()
    expect(verbose().children).toEqual(['请求二'])
  })

  it('falls back to the empty placeholder when the dragged id is missing', () => {
    const empty = [{ id: 'wf-group', verbose: '分组', groupId: 'wf-group', groupChildren: [] }]
    const { classesOf, container, verbose } = setupDragClone(empty, 'missing')

    expect(classesOf(container())).not.toContain('tab-menu-sub-item-active')
    expect(classesOf(container())).not.toContain('tab-menu-sub-item-combine-custom-color')
    expect(container().props.style).toEqual({})
    expect(verbose().children).toEqual([''])
  })
})

describe('MainOperatorContent within-group tab reorder', () => {
  it.each([
    { from: 1, to: 0, order: ['wf-2', 'wf-1', 'wf-3'] },
    { from: 0, to: 2, order: ['wf-2', 'wf-3', 'wf-1'] },
  ])('applies the new order and refreshes tab state with store sorting ($from->$to)', ({ from, to, order }) => {
    const subPage = [
      {
        id: 'wf-group',
        verbose: '分组',
        groupId: 'wf-group',
        groupChildren: [
          { id: 'wf-1', verbose: '请求一', groupId: 'wf-group', sortFieId: 1 },
          { id: 'wf-2', verbose: '请求二', groupId: 'wf-group', sortFieId: 2 },
          { id: 'wf-3', verbose: '请求三', groupId: 'wf-group', sortFieId: 3 },
        ],
      },
    ]
    const setSubPage = vi.fn()
    const onUpdatePageCache = vi.fn()
    const onUpdateSorting = vi.fn()
    const emiter = { emit: vi.fn() }
    const movingWithinSameGroup = execute(
      `return (${declaration('movingWithinSameGroup')!.initializer!.getText(source)})`,
      {
        useMemoizedFn: (fn: unknown) => fn,
        reorder: execute(`return ${declaration('reorder')!.initializer!.getText(source)}`, {}),
        subPage,
        setSubPage,
        onUpdatePageCache,
        onUpdateSorting,
        emiter,
        pageRouteKey: 'wf',
      },
    )

    // 事件在 200ms 延迟后发出：先启用 fake timers 再触发拖拽，setTimeout 才会注册到 fake timer 上
    vi.useFakeTimers()
    movingWithinSameGroup({
      draggableId: 'wf-1',
      source: { droppableId: 'wf-group', index: from },
      destination: { droppableId: 'wf-group', index: to },
    })

    // 数据层：组内顺序已重排
    expect(subPage[0].groupChildren.map((item: any) => item.id)).toEqual(order)
    // 渲染层：原地赋值不改变引用，必须以新数组触发 SubTabList 重渲染，否则拖拽会被弹回原位
    expect(setSubPage).toHaveBeenCalledOnce()
    expect(setSubPage.mock.calls[0][0]).not.toBe(subPage)
    expect((setSubPage.mock.calls[0][0] as any[])[0].groupChildren.map((item: any) => item.id)).toEqual(order)
    expect(onUpdatePageCache).toHaveBeenCalledOnce()
    // 持久化：全量重排 sortFieId，而非只交换两个端点项
    expect(onUpdateSorting).toHaveBeenCalledExactlyOnceWith(subPage, 'wf')
    // 通知订阅方（记事本/SimpleDetect 等同步 tab 名）
    vi.advanceTimersByTime(200)
    vi.useRealTimers()
    expect(emiter.emit).toHaveBeenCalledExactlyOnceWith('secondMenuTabDataChange', '')
  })
})

describe('MainOperatorContent loose-tab reorder', () => {
  it('renumbers store sorting for a cross-distance move among loose tabs', () => {
    const subPage = [
      { id: 'wf-1', verbose: '请求一', groupId: '0', sortFieId: 1 },
      { id: 'wf-2', verbose: '请求二', groupId: '0', sortFieId: 2 },
      { id: 'wf-3', verbose: '请求三', groupId: '0', sortFieId: 3 },
    ]
    const setSubPage = vi.fn()
    const onUpdatePageCache = vi.fn()
    const onUpdateSorting = vi.fn()
    const emiter = { emit: vi.fn() }
    const movingBetweenOutsideGroups = execute(
      `return (${declaration('movingBetweenOutsideGroups')!.initializer!.getText(source)})`,
      {
        useMemoizedFn: (fn: unknown) => fn,
        reorder: execute(`return ${declaration('reorder')!.initializer!.getText(source)}`, {}),
        subPage,
        setSubPage,
        onUpdatePageCache,
        onUpdateSorting,
        emiter,
        pageRouteKey: 'wf',
      },
    )

    // 事件在 200ms 延迟后发出：先启用 fake timers 再触发拖拽，setTimeout 才会注册到 fake timer 上
    vi.useFakeTimers()
    movingBetweenOutsideGroups({
      draggableId: 'wf-1',
      source: { droppableId: 'droppable2', index: 0 },
      destination: { droppableId: 'droppable2', index: 2 },
    })

    // 渲染层顺序与持久化全量重排均以重排后的列表为准
    expect(setSubPage).toHaveBeenCalledOnce()
    expect(setSubPage.mock.calls[0][0]).not.toBe(subPage)
    expect((setSubPage.mock.calls[0][0] as any[]).map((item: any) => item.id)).toEqual(['wf-2', 'wf-3', 'wf-1'])
    expect(onUpdateSorting).toHaveBeenCalledExactlyOnceWith(setSubPage.mock.calls[0][0], 'wf')
    expect(onUpdatePageCache).toHaveBeenCalledOnce()
    // 通知订阅方（记事本/SimpleDetect 等同步 tab 名）
    vi.advanceTimersByTime(200)
    vi.useRealTimers()
    expect(emiter.emit).toHaveBeenCalledExactlyOnceWith('secondMenuTabDataChange', '')
  })
})

describe('MainOperatorContent onUpdateSorting', () => {
  it('replaces only pageList and keeps the persisted selected page id', () => {
    const subPage = [
      { id: 'wf-1', verbose: '请求一', groupId: '0', sortFieId: 1 },
      { id: 'wf-2', verbose: '请求二', groupId: '0', sortFieId: 2 },
    ]
    const wfPage = {
      routeKey: 'wf',
      singleNode: false,
      currentSelectPageId: 'wf-2',
      pageList: [
        {
          pageId: 'wf-1',
          pageName: '请求一',
          pageParamsInfo: {},
          sortFieId: 1,
          id: 'wf-1',
          routeKey: 'wf',
          pageGroupId: '0',
        },
        {
          pageId: 'wf-2',
          pageName: '请求二',
          pageParamsInfo: {},
          sortFieId: 2,
          id: 'wf-2',
          routeKey: 'wf',
          pageGroupId: '0',
        },
      ],
    }
    const setPagesData = vi.fn()
    const store = {
      pages: new Map([['wf', wfPage]]),
      queryPagesDataById: (key: string, pageId: string) =>
        store.pages.get(key)!.pageList.find((ele) => ele.pageId === pageId),
    }
    const onUpdateSorting = execute(`return (${declaration('onUpdateSorting')!.initializer!.getText(source)})`, {
      useMemoizedFn: (fn: unknown) => fn,
      usePageInfo: { getState: () => store },
      queryPagesDataById: store.queryPagesDataById,
      setPagesData,
      cloneDeep: (value: unknown) => JSON.parse(JSON.stringify(value)),
      defPage: { pageList: [], routeKey: '', singleNode: false, currentSelectPageId: '' },
      dedupePageNodesByPageId,
    })

    onUpdateSorting(subPage, 'wf')

    expect(setPagesData).toHaveBeenCalledExactlyOnceWith('wf', {
      ...wfPage,
      pageList: [
        { ...wfPage.pageList[0], sortFieId: 1, pageGroupId: '0' },
        { ...wfPage.pageList[1], sortFieId: 2, pageGroupId: '0' },
      ],
    })
    // 选中非首个标签时，排序持久化不得丢失选中页，否则后台推送刷新后会回退到首个标签
    expect(setPagesData.mock.calls[0][1].currentSelectPageId).toBe('wf-2')
  })
})

describe('MainOperatorContent 固定 AI 欢迎页', () => {
  const setupWelcome = (hasFixed = true, initializing = false) => {
    const fixed = {
      route: 'ai',
      routeKey: 'ai',
      verbose: '旧会话',
      pageParams: { aiAgentPageInfo: { session: { SessionID: 'old' } } },
    }
    const other = { route: 'ai', routeKey: 'ai-chat', verbose: '进行中的会话' }
    let pages: { route: string; routeKey: string; verbose: string; pageParams?: unknown }[] = hasFixed
      ? [fixed, other]
      : [other]
    const node = {
      pageId: 'ai',
      pageName: '旧会话',
      pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 'old' } } },
    }
    const store = {
      queryPagesDataById: vi.fn(() => node),
      updatePagesDataCacheById: vi.fn(),
    }
    const bindings = {
      initializing,
      useMemoizedFn: (fn: unknown) => fn,
      YakitRoute: { AI_Agent: 'ai' },
      YakitRouteToPageInfo: { ai: { label: 'AI Agent' } },
      ReActChatEventEnum: { NEW_CHAT: 'new-chat' },
      usePageInfo: { getState: () => store },
      getPageCache: () => pages,
      setPageCache: vi.fn((update) => {
        pages = update(pages)
      }),
      setCurrentTabKey: vi.fn(),
      openMenuPage: vi.fn(),
      emiter: { emit: vi.fn() },
    }
    const open = execute(`return ${declaration('openAIAgentWelcomePage')!.initializer!.getText(source)}`, bindings)
    return { open, bindings, store, getPages: () => pages, other }
  }

  it('新建复用固定标签，先清空缓存再通知欢迎页重置', () => {
    const { open, bindings, store, getPages, other } = setupWelcome()
    open()
    expect(store.updatePagesDataCacheById).toHaveBeenCalledExactlyOnceWith('ai', {
      pageId: 'ai',
      pageName: 'AI Agent',
      pageParamsInfo: { aiAgentPageInfo: undefined },
    })
    expect(getPages()).toEqual([
      {
        route: 'ai',
        routeKey: 'ai',
        verbose: 'AI Agent',
        pageParams: { id: 'ai', groupId: '0' },
      },
      other,
    ])
    expect(bindings.setCurrentTabKey).toHaveBeenCalledExactlyOnceWith('ai')
    expect(bindings.emiter.emit).toHaveBeenCalledExactlyOnceWith(
      'onReActChatEvent',
      JSON.stringify({ type: 'new-chat', pageId: 'ai' }),
    )
    expect(store.updatePagesDataCacheById.mock.invocationCallOrder[0]).toBeLessThan(
      bindings.emiter.emit.mock.invocationCallOrder[0],
    )
    expect(bindings.openMenuPage).not.toHaveBeenCalled()
  })

  it('固定标签未挂载时也更新缓存，保留这次传入的资料', () => {
    const { open, store, getPages } = setupWelcome()
    const params = { aiAgentPageInfo: { defualtAIMentionCommandParams: [{ mentionId: 'skill' }] } }
    open(params)
    expect(store.updatePagesDataCacheById.mock.calls[0][1].pageParamsInfo).toEqual({
      aiAgentPageInfo: params.aiAgentPageInfo,
    })
    expect(getPages()[0].pageParams).toEqual({ ...params, id: 'ai', groupId: '0' })
  })

  it('不存在固定标签时创建菜单固定页，而非额外会话页', () => {
    const { open, bindings } = setupWelcome(false)
    open()
    expect(bindings.openMenuPage).toHaveBeenCalledExactlyOnceWith({ route: 'ai' }, { pageParams: undefined })
    expect(bindings.setPageCache).not.toHaveBeenCalled()
    expect(bindings.emiter.emit).toHaveBeenCalledExactlyOnceWith(
      'onReActChatEvent',
      JSON.stringify({ type: 'new-chat', pageId: 'ai' }),
    )
  })

  it('缓存初始化期间不创建或重置页面', () => {
    const { open, bindings, store } = setupWelcome(true, true)
    open()
    expect(store.updatePagesDataCacheById).not.toHaveBeenCalled()
    expect(bindings.setPageCache).not.toHaveBeenCalled()
    expect(bindings.setCurrentTabKey).not.toHaveBeenCalled()
    expect(bindings.emiter.emit).not.toHaveBeenCalled()
  })
})

const setup = ({ mode = 'classic', savedKey = '', memfit = true, enterprise = false } = {}) => {
  const ai = deferred()
  const wf = deferred()
  const fixed = { route: 'ai', routeKey: 'ai', verbose: 'AI' }
  let pages = [fixed]
  let initializing = declaration('initializing')
    ? execute(`return ${declaration('initializing')!.initializer!.getText(source)}[0]`, {
        useState: (v: unknown) => [v],
      })
    : false
  let cleanup = () => {}
  const storedPages = new Map<string, unknown>()
  const store = {
    pages: storedPages,
    clearAllData: vi.fn(() => storedPages.clear()),
    clearOtherDataByRoute: vi.fn((routes: string | string[]) => {
      const kept = Array.isArray(routes) ? routes : [routes]
      for (const route of storedPages.keys()) if (!kept.includes(route)) storedPages.delete(route)
    }),
  }
  const setInitializing = vi.fn((value: boolean) => {
    initializing = value
  })
  const bindings = {
    _: { isEqual },
    useEffect: (fn: () => () => void) => {
      cleanup = fn()
    },
    useMemoizedFn: (fn: unknown) => fn,
    clearAllData: store.clearAllData,
    clearOtherDataByRoute: store.clearOtherDataByRoute,
    setInitializing,
    softMode: mode,
    currentTabKey: 'ai',
    YakitRoute: { AI_Agent: 'ai', HTTPFuzzer: 'wf', Settings: 'settings' },
    YakitModeEnum: { SecurityExpert: 'expert', Classic: 'classic', Scan: 'scan' },
    usePageInfo: {
      getState: () => store,
      subscribe: vi.fn((_selector: unknown, _listener: unknown) => vi.fn()),
    },
    isEnterpriseEdition: () => enterprise,
    clearFuzzerSequence: vi.fn(),
    isMemfit: () => memfit,
    isWFCacheEdition: () => true,
    getPageCache: () => pages,
    getInitPageCache: () =>
      memfit ? [fixed] : mode === 'expert' ? [{ route: 'wf', routeKey: 'wf', verbose: 'Web Fuzzer' }] : [],
    getInitActiveTabKey: () => 'default-page',
    setPageCache: vi.fn((value) => {
      pages = typeof value === 'function' ? value(pages) : value
    }),
    aiCacheLoaded: { current: false },
    defPage: {},
    YakitRouteToPageInfo: { ai: { label: 'AI' } },
    saveAIAgentCache: Object.assign(vi.fn(), { cancel: vi.fn(), flush: vi.fn() }),
    saveFuzzerCache: Object.assign(vi.fn(), { cancel: vi.fn() }),
    // AI 恢复读 AIAgentTabs 走 deferred；WF 自愈读 FuzzerCache 直接返回空数组
    getRemoteProjectValue: vi.fn((key: string) => (key === 'ai-tabs' ? ai.promise : Promise.resolve('[]'))),
    setRemoteProjectValue: vi.fn(async () => {}),
    FuzzerRemoteGV: { FuzzerCache: 'fuzzer-list-cache' },
    safeParseFuzzerCache: JSON.parse,
    dedupeCacheNodesById,
    dedupePageNodesByPageId,
    dedupeMultipleNodeTree,
    debugToPrintLogs: vi.fn(),
    grpcQueryAISession: vi.fn().mockResolvedValue({ Data: [] }),
    mergeAIAgentPageTabs: vi.fn((current) => current),
    restoreAIAgentTabCache,
    RemoteAIAgentGV: { AIAgentTabs: 'ai-tabs' },
    RemoteGV: { SelectFirstMenuTabKey: 'selected' },
    JSONParseLog: JSON.parse,
    setPagesData: vi.fn(),
    setCurrentTabKey: vi.fn(),
    yakitNotify: vi.fn(),
    showYakitModal: vi.fn((_props: Record<string, any>) => ({ destroy: vi.fn() })),
    onInitFuzzer: vi.fn(() => wf.promise),
    isSecurityExpert: mode === 'expert',
    getRemoteValue: vi.fn(async () => savedKey),
    getAIAgentNextTabIndex: () => 2,
    generateTabIdentity: () => ({ tabId: 'new-ai' }),
    routeConvertKey: () => 'ai',
    onSetPageInfoDataOfSingle: vi.fn(),
    globalSessionEngine: { registerDraftSession: vi.fn(), discardClosedPageDrafts: vi.fn() },
    t: (key: string) => key,
  }
  const locked = () => attribute('Content', 'inert', { initializing }) === true
  const spinning = () => attribute('YakitSpin', 'spinning', { initializing, loading: false })
  const open = (pageParams?: { aiAgentPageInfo: { session: { SessionID: string; isDraftSession: boolean } } }) =>
    execute(`return (${declaration('openAIAgentExtraTab')!.initializer!.getText(source)})(pageParams)`, {
      ...bindings,
      pageCache: pages,
      initializing,
      pageParams,
    })
  const mount = () => execute(`const ${declaration('onInitAIAgent')!.getText(source)};\n${effect}`, bindings)
  return { ai, wf, bindings, locked, spinning, open, mount, dispose: () => cleanup() }
}

describe('MainOperatorContent initial cache loading', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it.each(['unmount', 'switch-project'] as const)('preserves final AI caches on %s', async (action) => {
    // 执行生产保存函数，保留真实的 500ms 防抖，仅替换项目缓存的读写边界。
    const cacheSource = ts.createSourceFile(
      'pageInfo.ts',
      readFileSync('app/renderer/src/main/src/store/pageInfo.ts', 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    )
    const saver = cacheSource.statements
      .filter(ts.isVariableStatement)
      .flatMap((statement) => [...statement.declarationList.declarations])
      .find((node) => node.name.getText(cacheSource) === 'saveAIAgentCache')!
    const targetCache = JSON.stringify([
      { pageId: 'target-ai', pageName: 'Target conversation', pageParamsInfo: {}, sortFieId: 1 },
    ])
    const projectCaches = new Map([
      ['original', '[]'],
      ['target', targetCache],
    ])
    let activeProject = 'original'
    let cacheAtSwitch: string | undefined
    const write = vi.fn(async (_key: string, value: string) => {
      const project = activeProject
      await new Promise<void>((resolve) => setTimeout(resolve, 100))
      projectCaches.set(project, value)
    })
    const app = setup()
    Object.assign(app.bindings, {
      saveAIAgentCache: execute(`return ${saver.initializer!.getText(cacheSource)}`, {
        debounce,
        isMemfit: app.bindings.isMemfit,
        serializeAIAgentTabCache,
        setRemoteProjectValue: write,
        RemoteAIAgentGV: app.bindings.RemoteAIAgentGV,
        yakitNotify: app.bindings.yakitNotify,
        tOriginal: app.bindings.t,
      }),
    })
    app.bindings.getRemoteProjectValue.mockImplementation(async () => projectCaches.get(activeProject)!)
    app.mount()
    app.wf.resolve('[]')
    await settle()

    const sync = app.bindings.usePageInfo.subscribe.mock.calls[0][1] as (page: unknown) => void
    const removed = { pageId: 'removed-ai', pageName: 'Old conversation', pageParamsInfo: {}, sortFieId: 1 }
    const added = {
      pageId: 'new-ai',
      pageName: 'New conversation',
      pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 'new-session', Title: 'New conversation' } } },
      sortFieId: 2,
    }
    const updated = {
      ...added,
      pageName: 'Final title',
      pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 'new-session', Title: 'Final title' } } },
    }
    sync({ pageList: [removed] })
    sync({ pageList: [removed, added] })
    sync({ pageList: [added] })
    sync({ pageList: [updated] })
    expect(projectCaches.get('original')).toBe('[]')
    await vi.advanceTimersByTimeAsync(100)
    expect(write).toHaveBeenCalledOnce()
    expect(JSON.parse(projectCaches.get('original')!)).toEqual({ version: 1, pageList: [removed] })

    let switching: Promise<void> | undefined
    if (action === 'switch-project') {
      const layoutSource = ts.createSourceFile(
        'UILayout.tsx',
        readFileSync('app/renderer/src/main/src/components/layout/UILayout.tsx', 'utf8'),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      )
      let switchProjectDeclaration: ts.VariableDeclaration | undefined
      const visit = (node: ts.Node) => {
        if (ts.isVariableDeclaration(node) && node.name.getText(layoutSource) === 'onOkEnterProjectMag') {
          switchProjectDeclaration = node
        }
        ts.forEachChild(node, visit)
      }
      visit(layoutSource)
      // 执行真实切库入口；模拟切库请求先完成，随后页面提交触发卸载的合法顺序。
      const switchProject = execute(`return ${switchProjectDeclaration!.initializer!.getText(layoutSource)}`, {
        useMemoizedFn: (fn: unknown) => fn,
        saveAIAgentCache: app.bindings.saveAIAgentCache,
        flushWebFuzzerBeforeProjectSwitch: vi.fn(async () => {}),
        yakitProject: {
          setCurrentProject: vi.fn(async () => {
            cacheAtSwitch = projectCaches.get('original')
            activeProject = 'target'
          }),
        },
        getEnvTypeByProjects: () => 'project',
        setYakitMode: vi.fn(),
        showProjectManage: false,
        emiter: { emit: vi.fn() },
        setShowProjectManage: (visible: boolean) => {
          if (visible) app.dispose()
        },
        setCurrentProject: vi.fn(),
        setNowProjectDescription: vi.fn(),
      })
      switching = switchProject()
    } else {
      app.dispose()
    }
    await vi.advanceTimersByTimeAsync(100)
    await switching
    if (action === 'switch-project')
      expect.soft(JSON.parse(cacheAtSwitch!)).toEqual({ version: 1, pageList: [updated] })
    expect(write).toHaveBeenCalledTimes(2)
    expect.soft(JSON.parse(projectCaches.get('original')!)).toEqual({ version: 1, pageList: [updated] })
    expect.soft(projectCaches.get('target')).toBe(targetCache)

    const restored = setup()
    restored.bindings.getRemoteProjectValue.mockImplementation(async () => projectCaches.get('original')!)
    restored.mount()
    restored.wf.resolve('[]')
    await settle()
    expect
      .soft(restored.bindings.setPagesData)
      .toHaveBeenCalledExactlyOnceWith(
        'ai',
        expect.objectContaining({ pageList: [expect.objectContaining({ pageId: 'ai' }), updated] }),
      )
    expect(write).toHaveBeenCalledTimes(2)
    restored.dispose()
  })

  it.each([false, true])('restores limits in KB (versioned cache=%s)', async (versioned) => {
    const app = setup()
    const page = {
      pageId: 'cached-ai',
      sortFieId: 1,
      pageParamsInfo: {
        aiAgentPageInfo: {
          session: {
            SessionID: 'cached-session',
            StartParams: {
              RuntimeContextSizeLimit: versioned ? 300 : 307200,
              AICallTokenLimit: versioned ? 40 : 40960,
              EnablePlan: true,
            },
          },
        },
      },
    }
    const pageList = [page]
    app.mount()
    app.ai.resolve(JSON.stringify(versioned ? { version: 1, pageList } : pageList))
    app.wf.resolve('[]')
    await settle()

    const restored = app.bindings.setPagesData.mock.calls[0][1].pageList[1]
    expect(restored.pageParamsInfo.aiAgentPageInfo.session).toEqual({
      SessionID: 'cached-session',
      StartParams: { AICallTokenLimit: 40, EnablePlan: true },
    })
    app.dispose()
  })

  it('locks the default Memfit page before the restore effect runs', () => {
    const app = setup()
    expect(app.locked()).toBe(true)
    expect(app.spinning()).toBe(true)
  })

  it.each(['ai', 'wf'] as const)('keeps the page locked when only %s has finished', async (first) => {
    const app = setup()
    app.mount()
    app[first].resolve('[]')
    await settle()
    expect(app.locked()).toBe(true)
    expect(app.spinning()).toBe(true)
    app[first === 'ai' ? 'wf' : 'ai'].resolve('[]')
    await settle()
    expect(app.locked()).toBe(false)
    expect(app.spinning()).toBe(false)
    app.dispose()
  })

  it('blocks external new-tab requests until restored tabs are installed', async () => {
    const app = setup()
    app.mount()
    app.open()
    expect(app.bindings.onSetPageInfoDataOfSingle).not.toHaveBeenCalled()
    const cached = { pageId: 'restored-ai', pageParamsInfo: {}, sortFieId: 1 }
    app.ai.resolve(JSON.stringify([cached]))
    app.wf.resolve('[]')
    await settle()
    expect(app.bindings.setPagesData).toHaveBeenCalledWith(
      'ai',
      expect.objectContaining({
        pageList: expect.arrayContaining([cached]),
      }),
    )
    app.open()
    expect(app.bindings.onSetPageInfoDataOfSingle).toHaveBeenCalledOnce()
    app.dispose()
  })

  it('同一批打开请求复用已写入但尚未渲染的会话标签', async () => {
    const app = setup()
    app.mount()
    app.ai.resolve('[]')
    app.wf.resolve('[]')
    await settle()
    const params = { aiAgentPageInfo: { session: { SessionID: 'same-session', isDraftSession: false } } }
    app.bindings.usePageInfo.getState().pages.set('ai', {
      pageList: [{ pageId: 'just-opened', pageParamsInfo: params }],
    })
    app.open(params)
    expect(app.bindings.setCurrentTabKey).toHaveBeenLastCalledWith('just-opened')
    expect(app.bindings.onSetPageInfoDataOfSingle).not.toHaveBeenCalled()
    app.dispose()
  })

  it('恢复时同一会话只保留最后一个标签，同名的不同会话和空白页互不影响', async () => {
    const app = setup()
    const tab = (pageId: string, sessionId?: string) => ({
      pageId,
      pageName: '相同标题',
      pageParamsInfo: sessionId ? { aiAgentPageInfo: { session: { SessionID: sessionId } } } : {},
      sortFieId: 1,
    })
    const pageList = [tab('old', 's1'), tab('blank1'), tab('other', 's2'), tab('blank2'), tab('latest', 's1')]
    app.mount()
    app.ai.resolve(JSON.stringify({ version: 1, pageList }))
    app.wf.resolve('[]')
    await settle()
    expect(app.bindings.setPagesData.mock.calls[0][1].pageList.slice(1)).toEqual(pageList.slice(1))
    expect(app.bindings.setCurrentTabKey).toHaveBeenLastCalledWith('latest')
    app.dispose()
  })

  it('新标签在发布前接管首问草稿，并按仍打开的 AI Agent 标签清理草稿', async () => {
    const app = setup()
    app.mount()
    app.ai.resolve('[]')
    app.wf.resolve('[]')
    await settle()
    app.open({ aiAgentPageInfo: { session: { SessionID: 'draft', isDraftSession: true } } })

    const { registerDraftSession, discardClosedPageDrafts } = app.bindings.globalSessionEngine
    expect(registerDraftSession).toHaveBeenCalledExactlyOnceWith('draft', 'new-ai')
    expect(registerDraftSession.mock.invocationCallOrder[0]).toBeLessThan(
      app.bindings.onSetPageInfoDataOfSingle.mock.invocationCallOrder[0],
    )

    const cleanupEffect = find(
      (node) =>
        ts.isExpressionStatement(node) &&
        node.getText(source).startsWith('useEffect(') &&
        node.getText(source).includes('globalSessionEngine.discardClosedPageDrafts('),
    )[0].getText(source)
    execute(cleanupEffect, {
      ...app.bindings,
      pageCache: [
        { route: 'ai', routeKey: 'ai' },
        { route: 'ai', routeKey: 'other-ai', pageParams: { id: 'other-page' } },
        { route: 'wf', routeKey: 'wf' },
      ],
      useEffect: (callback: () => void) => callback(),
    })
    expect(discardClosedPageDrafts).toHaveBeenCalledExactlyOnceWith(new Set(['ai', 'other-page']))
    app.dispose()
  })

  it.each(['ai', 'wf'] as const)('releases interaction after %s fails and the other task finishes', async (failed) => {
    const app = setup()
    app.mount()
    await settle()
    app[failed].reject(new Error('read failed'))
    await settle()
    expect(app.bindings.yakitNotify).toHaveBeenCalledOnce()
    expect(app.locked()).toBe(true)
    app[failed === 'ai' ? 'wf' : 'ai'].resolve('[]')
    await settle()
    expect(app.locked()).toBe(false)
    expect(app.spinning()).toBe(false)
    app.open()
    expect(app.bindings.onSetPageInfoDataOfSingle).toHaveBeenCalledOnce()
    if (failed === 'ai') {
      expect(app.bindings.setPagesData).not.toHaveBeenCalled()
      expect(app.bindings.aiCacheLoaded.current).toBe(false)
      expect(app.bindings.showYakitModal).toHaveBeenCalledOnce()
    }
    app.dispose()
  })

  it('releases interaction when both restore tasks fail', async () => {
    const app = setup()
    app.mount()
    await settle()
    app.ai.reject(new Error('AI read failed'))
    app.wf.reject(new Error('WF read failed'))
    await settle()
    expect(app.bindings.yakitNotify).toHaveBeenCalledTimes(2)
    expect(app.locked()).toBe(false)
    expect(app.spinning()).toBe(false)
    app.open()
    expect(app.bindings.onSetPageInfoDataOfSingle).toHaveBeenCalledOnce()
    app.dispose()
  })

  it('preserves the saved cache after read failure while allowing local title sync', async () => {
    const app = setup()
    app.bindings.setPagesData.mockImplementation((route, page) => {
      app.bindings.usePageInfo.getState().pages.set(route, page)
      const sync = app.bindings.usePageInfo.subscribe.mock.calls[0][1] as (page: unknown) => void
      sync(page)
    })
    app.mount()
    app.ai.reject(new Error('read failed'))
    app.wf.resolve('[]')
    await settle()
    expect(app.bindings.setPagesData).not.toHaveBeenCalled()
    expect(app.bindings.saveAIAgentCache).not.toHaveBeenCalled()
    expect(app.bindings.showYakitModal).toHaveBeenCalledOnce()
    expect(app.locked()).toBe(false)

    const sync = app.bindings.usePageInfo.subscribe.mock.calls[0][1] as (page: unknown) => void
    const local = { pageId: 'local', pageName: 'New title', sortFieId: 1, pageParamsInfo: {} }
    sync({ pageList: [local] })
    expect(app.bindings.mergeAIAgentPageTabs).toHaveBeenLastCalledWith(expect.any(Array), { pageList: [local] })
    expect(app.bindings.saveAIAgentCache).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(6000)
    expect(app.bindings.getRemoteProjectValue).toHaveBeenCalledWith('ai-tabs')
    app.dispose()
  })

  it.each(['{', '{}', '{"version":2,"pageList":[]}'])(
    'aborts restoration and opens recovery for invalid cache data: %s',
    async (raw) => {
      const app = setup()
      app.mount()
      app.ai.resolve(raw)
      app.wf.resolve('[]')
      await settle()
      expect(app.bindings.setPagesData).not.toHaveBeenCalled()
      expect(app.bindings.aiCacheLoaded.current).toBe(false)
      expect(app.bindings.saveAIAgentCache).not.toHaveBeenCalled()
      expect(app.bindings.showYakitModal).toHaveBeenCalledOnce()
      expect(app.locked()).toBe(false)
      expect(app.bindings.yakitNotify).toHaveBeenCalledOnce()
      app.dispose()
    },
  )

  it('skips AI recovery and saves subsequent local tab changes', async () => {
    const app = setup()
    app.mount()
    app.ai.reject(new Error('read failed'))
    await settle()

    const modal = app.bindings.showYakitModal.mock.calls[0][0]
    modal.onCancel()
    await modal.onOk()
    expect(app.bindings.getRemoteProjectValue.mock.calls.filter(([key]) => key === 'ai-tabs')).toHaveLength(1)
    expect(app.bindings.setPagesData).not.toHaveBeenCalled()
    expect(app.bindings.saveAIAgentCache).not.toHaveBeenCalled()
    expect(app.locked()).toBe(true)

    app.wf.resolve('[]')
    await settle()
    expect(app.locked()).toBe(false)

    const sync = app.bindings.usePageInfo.subscribe.mock.calls[0][1] as (page: unknown) => void
    const localPage = { pageList: [{ pageId: 'local', sortFieId: 1, pageParamsInfo: {} }] }
    sync(localPage)
    expect(app.bindings.saveAIAgentCache).toHaveBeenCalledExactlyOnceWith(localPage)
    app.dispose()
  })

  it('retries AI recovery without losing local tabs or unlocking while WF is pending', async () => {
    const app = setup()
    app.bindings.setPagesData.mockImplementation((route, page) => {
      app.bindings.usePageInfo.getState().pages.set(route, page)
      const sync = app.bindings.usePageInfo.subscribe.mock.calls[0][1] as (page: unknown) => void
      sync(page)
    })
    app.mount()
    app.ai.reject(new Error('read failed'))
    await settle()
    const local = { pageId: 'local', pageName: 'Local title', sortFieId: 2, pageParamsInfo: {} }
    app.bindings.usePageInfo.getState().pages.set('ai', { pageList: [local] })
    const cached = { pageId: 'cached', sortFieId: 1, pageParamsInfo: {} }
    app.bindings.getRemoteProjectValue.mockResolvedValue(JSON.stringify([cached]))
    const modal = app.bindings.showYakitModal.mock.calls[0][0]
    expect(modal.title((key: string) => key)).toBe('MainOperatorContent.restoreTab')
    const retry = modal.onOk()
    await settle()
    expect(app.locked()).toBe(true)
    expect(app.bindings.saveAIAgentCache).toHaveBeenCalledWith(
      expect.objectContaining({ pageList: [expect.objectContaining({ pageId: 'ai' }), cached, local] }),
    )
    app.wf.resolve('[]')
    await retry
    expect(app.locked()).toBe(false)
    expect(app.bindings.aiCacheLoaded.current).toBe(true)
    app.dispose()
  })

  it('keeps interaction locked if WF finishes before the AI retry', async () => {
    const app = setup()
    const pending = deferred()
    app.mount()
    app.ai.reject(new Error('read failed'))
    await settle()
    app.bindings.getRemoteProjectValue.mockReturnValue(pending.promise)
    const retry = app.bindings.showYakitModal.mock.calls[0][0].onOk()
    app.wf.resolve('[]')
    await settle()
    expect(app.locked()).toBe(true)
    pending.resolve('[]')
    await retry
    expect(app.locked()).toBe(false)
    app.dispose()
  })

  it('preserves live title updates received while an AI retry is pending', async () => {
    const app = setup()
    const pending = deferred()
    app.mount()
    app.ai.reject(new Error('read failed'))
    app.wf.resolve('[]')
    await settle()
    const local = { pageId: 'local', pageName: 'Initial title', sortFieId: 1, pageParamsInfo: {} }
    app.bindings.usePageInfo.getState().pages.set('ai', { pageList: [local] })
    app.bindings.getRemoteProjectValue.mockReturnValue(pending.promise)
    const retry = app.bindings.showYakitModal.mock.calls[0][0].onOk()
    const updated = { ...local, pageName: 'Live title' }
    app.bindings.usePageInfo.getState().pages.set('ai', { pageList: [updated] })
    pending.resolve('[]')
    await retry
    expect(app.bindings.setPagesData).toHaveBeenCalledWith(
      'ai',
      expect.objectContaining({ pageList: [expect.objectContaining({ pageId: 'ai' }), updated] }),
    )
    app.dispose()
  })

  it('ignores an AI retry response after unmount', async () => {
    const app = setup()
    const pending = deferred()
    app.mount()
    app.ai.reject(new Error('read failed'))
    app.wf.resolve('[]')
    await settle()
    app.bindings.getRemoteProjectValue.mockReturnValue(pending.promise)
    const retry = app.bindings.showYakitModal.mock.calls[0][0].onOk()
    app.dispose()
    app.bindings.setInitializing.mockClear()
    pending.resolve('[]')
    await retry
    expect(app.bindings.setInitializing).not.toHaveBeenCalled()
    expect(app.bindings.setPagesData).not.toHaveBeenCalled()
    expect(app.bindings.saveAIAgentCache).not.toHaveBeenCalled()
  })

  it('keeps cache writes disabled when a retry also fails and closes recovery on unmount', async () => {
    const app = setup()
    app.mount()
    app.ai.reject(new Error('read failed'))
    app.wf.resolve('[]')
    await settle()
    await app.bindings.showYakitModal.mock.calls[0][0].onOk()
    expect(app.bindings.showYakitModal).toHaveBeenCalledTimes(2)
    expect(app.bindings.saveAIAgentCache).not.toHaveBeenCalled()
    expect(app.bindings.aiCacheLoaded.current).toBe(false)
    const modal = app.bindings.showYakitModal.mock.results[1].value
    app.dispose()
    expect(modal.destroy).toHaveBeenCalled()
    await app.bindings.showYakitModal.mock.calls[1][0].onOk()
    // AI 恢复失败重试共 2 次；WF 缓存自愈的读取不计入
    expect(app.bindings.getRemoteProjectValue.mock.calls.filter(([key]) => key === 'ai-tabs')).toHaveLength(2)
  })

  it('appends a new AI tab after surviving tabs with larger historical sort values', () => {
    const existing = { pageId: 'C', sortFieId: 8 }
    const added = { id: 'D', verbose: 'D', groupId: '0', pageParams: {} }
    const addPagesDataCache = vi.fn()
    execute(`return (${declaration('onSetYakAIAgent')!.initializer!.getText(source)})(node)`, {
      useMemoizedFn: (fn: unknown) => fn,
      getPageCache: () => [{ routeKey: 'C' }],
      usePageInfo: { getState: () => ({ pages: new Map([['ai', { pageList: [existing] }]]) }) },
      YakitRoute: { AI_Agent: 'ai' },
      randomString: () => 'random',
      addPagesDataCache,
      node: added,
    })
    const created = addPagesDataCache.mock.calls[0][1]
    expect(created.sortFieId).toBeGreaterThan(existing.sortFieId)
    expect([existing, created].sort((a, b) => a.sortFieId - b.sortFieId).map((node) => node.pageId)).toEqual(['C', 'D'])
  })

  it.each([false, true])(
    'migrates the fixed session without restoring the stale store copy (retry=%s)',
    async (retry) => {
      const app = setup()
      const old = {
        id: 'ai',
        pageId: 'ai',
        pageName: 'Old chat',
        sortFieId: 0,
        pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 'old-session' } } },
      }
      app.bindings.usePageInfo.getState().pages.set('ai', { pageList: [old] })
      app.mount()
      app.wf.resolve('[]')
      if (retry) {
        app.ai.reject(new Error('read failed'))
        await settle()
        app.bindings.getRemoteProjectValue.mockResolvedValue(JSON.stringify([old]))
        await app.bindings.showYakitModal.mock.calls[0][0].onOk()
      } else {
        app.ai.resolve(JSON.stringify([old]))
        await settle()
      }
      const restored = app.bindings.setPagesData.mock.calls[0][1].pageList
      expect(restored).toHaveLength(2)
      expect(restored.find((node: any) => node.pageId === 'ai').pageParamsInfo).toEqual({})
      expect(restored.filter((node: any) => node.pageParamsInfo.aiAgentPageInfo?.session)).toHaveLength(1)
      app.dispose()
    },
  )

  it('moves the cached fixed-page session into a separate tab and keeps the default page blank', async () => {
    const app = setup()
    const session = { SessionID: 'old-default-session' }
    app.mount()
    app.ai.resolve(
      JSON.stringify([
        {
          id: 'ai',
          pageId: 'ai',
          pageName: 'Existing chat',
          pageParamsInfo: { aiAgentPageInfo: { session } },
          sortFieId: 5,
        },
      ]),
    )
    app.wf.resolve('[]')
    await settle()
    const restored = app.bindings.setPagesData.mock.calls[0][1].pageList
    expect(restored).toHaveLength(2)
    expect(restored[0]).toMatchObject({ pageId: 'ai', pageParamsInfo: {} })
    expect(restored[1]).toMatchObject({ pageName: 'Existing chat', pageParamsInfo: { aiAgentPageInfo: { session } } })
    expect(restored[1].pageId).toBe('new-ai')
    expect(restored[1].id).toBe(restored[1].pageId)
    expect(app.bindings.setCurrentTabKey).toHaveBeenLastCalledWith(restored[1].pageId)
    app.dispose()
  })

  it.each([{ cached: [] }, { cached: [{ pageId: 'ai', pageParamsInfo: {}, sortFieId: 0 }] }])(
    'restores exactly one blank default page when no session tabs were cached ($cached)',
    async ({ cached }) => {
      const app = setup()
      app.mount()
      app.ai.resolve(JSON.stringify(cached))
      app.wf.resolve('[]')
      await settle()
      expect(app.bindings.setPagesData).toHaveBeenCalledWith(
        'ai',
        expect.objectContaining({
          pageList: [expect.objectContaining({ pageId: 'ai', pageParamsInfo: {} })],
        }),
      )
      expect(app.bindings.setCurrentTabKey).toHaveBeenLastCalledWith('ai')
      expect(app.bindings.grpcQueryAISession).not.toHaveBeenCalled()
      app.dispose()
    },
  )

  it('restores connected tabs from cache and skips stale drafts without querying sessions', async () => {
    const app = setup()
    const connected = {
      pageId: 'connected',
      pageName: 'Cached title',
      sortFieId: 2,
      pageParamsInfo: {
        aiAgentPageInfo: { session: { SessionID: 'connected', Title: 'Cached title', isDraftSession: false } },
      },
    }
    const draft = {
      pageId: 'draft',
      sortFieId: 1,
      pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 'draft', isDraftSession: true } } },
    }
    app.mount()
    app.ai.resolve(JSON.stringify([draft, connected]))
    app.wf.resolve('[]')
    await settle()
    expect(app.bindings.setPagesData.mock.calls[0][1].pageList.slice(1)).toEqual([connected])
    expect(app.bindings.grpcQueryAISession).not.toHaveBeenCalled()
    expect(app.bindings.aiCacheLoaded.current).toBe(true)
    app.dispose()
  })

  it('sorts cached tabs and selects the final restored tab', async () => {
    const app = setup()
    const cached = [
      { pageId: 'later', sortFieId: 10, pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 's1' } } } },
      { pageId: 'earlier', sortFieId: 2, pageParamsInfo: { aiAgentPageInfo: { session: { SessionID: 's2' } } } },
    ]
    app.mount()
    app.ai.resolve(JSON.stringify(cached))
    app.wf.resolve('[]')
    await settle()
    expect(app.bindings.setPagesData.mock.calls[0][1].pageList).toEqual([
      expect.objectContaining({ pageId: 'ai' }),
      cached[1],
      cached[0],
    ])
    expect(app.bindings.setCurrentTabKey).toHaveBeenLastCalledWith('later')
    expect(app.bindings.grpcQueryAISession).not.toHaveBeenCalled()
    app.dispose()
  })

  it('syncs already loaded AI state without reading project cache again', async () => {
    const app = setup()
    const page = { routeKey: 'ai', pageList: [] }
    app.bindings.aiCacheLoaded.current = true
    app.bindings.usePageInfo.getState().pages.set('ai', page)
    app.mount()
    app.wf.resolve('[]')
    await settle()
    // 仍会读一次 WF 缓存做自愈，但不应再读 AI 缓存
    expect(app.bindings.getRemoteProjectValue).not.toHaveBeenCalledWith('ai-tabs')
    expect(app.bindings.saveAIAgentCache).toHaveBeenCalledExactlyOnceWith(page)
    expect(app.bindings.yakitNotify).not.toHaveBeenCalled()
    expect(app.locked()).toBe(false)
    app.dispose()
  })

  it.each(['success', 'failure'])('ignores late cache %s after unmount', async (result) => {
    const app = setup()
    app.mount()
    app.dispose()
    app.bindings.setInitializing.mockClear()
    if (result === 'success') app.ai.resolve('[]')
    else app.ai.reject(new Error('read failed'))
    app.wf.resolve('[]')
    await settle()
    expect(app.bindings.setPagesData).not.toHaveBeenCalled()
    expect(app.bindings.setInitializing).not.toHaveBeenCalled()
    expect(app.bindings.onInitFuzzer).not.toHaveBeenCalled()
    expect(app.bindings.yakitNotify).not.toHaveBeenCalled()
  })

  it('resets both AI and WF tabs to the mode defaults before restoring caches', () => {
    const app = setup({ mode: 'scan', memfit: false })
    app.bindings.setPageCache([
      { route: 'ai', routeKey: 'ai-extra', verbose: 'chat' },
      { route: 'wf', routeKey: 'wf', verbose: 'Web Fuzzer' },
    ])
    app.mount()
    expect(app.bindings.getPageCache()).toEqual(app.bindings.getInitPageCache())
    app.dispose()
  })

  it.each([false, true])('cleans AI and WF store data with the same edition rule (enterprise=%s)', (enterprise) => {
    const app = setup({ enterprise })
    const store = app.bindings.usePageInfo.getState()
    for (const route of ['ai', 'wf', 'other']) store.pages.set(route, { pageList: [] })
    app.mount()
    expect([...store.pages.keys()]).toEqual(enterprise ? [] : ['ai', 'wf'])
    expect(app.bindings.clearFuzzerSequence).toHaveBeenCalledTimes(enterprise ? 1 : 0)
    app.dispose()
  })

  it.each([false, true])('syncs AI tabs only in memory outside Memfit (enterprise=%s)', async (enterprise) => {
    const app = setup({ enterprise, memfit: false })
    app.mount()
    app.wf.resolve('[]')
    await settle()

    const sync = app.bindings.usePageInfo.subscribe.mock.calls[0][1] as (page: unknown) => void
    const page = { pageList: [{ pageId: 'local', pageName: 'Local conversation' }] }
    sync(page)
    expect(app.bindings.mergeAIAgentPageTabs).toHaveBeenLastCalledWith(expect.any(Array), page)
    expect(app.bindings.getRemoteProjectValue).not.toHaveBeenCalledWith('ai-tabs')
    expect(app.bindings.saveAIAgentCache).not.toHaveBeenCalled()
    expect(app.bindings.setPagesData).not.toHaveBeenCalled()
    expect(app.locked()).toBe(false)
    app.dispose()
  })

  it.each(['classic', 'scan'])('selects the %s default and skips WF for another saved route', async (mode) => {
    const app = setup({ mode, savedKey: 'other-route', memfit: false })
    app.mount()
    expect(app.bindings.setCurrentTabKey).toHaveBeenCalledWith('default-page')
    app.ai.resolve('[]')
    await settle()
    expect(app.bindings.getRemoteValue).toHaveBeenCalledWith('selected')
    expect(app.bindings.onInitFuzzer).not.toHaveBeenCalled()
    expect(app.locked()).toBe(false)
    app.dispose()
  })

  it.each(['', 'wf'])('delays WF restore for an empty or WF selection (%s)', async (savedKey) => {
    const app = setup({ savedKey, memfit: false })
    app.mount()
    await vi.advanceTimersByTimeAsync(499)
    expect(app.bindings.onInitFuzzer).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(app.bindings.onInitFuzzer).toHaveBeenCalledExactlyOnceWith(false)
    app.dispose()
  })

  it('forces WF restoration after 500ms in security expert mode', async () => {
    const app = setup({ mode: 'expert', savedKey: 'other-route', memfit: false })
    app.mount()
    await vi.advanceTimersByTimeAsync(499)
    expect(app.bindings.onInitFuzzer).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(app.bindings.onInitFuzzer).toHaveBeenCalledExactlyOnceWith(true)
    expect(app.bindings.getRemoteValue).not.toHaveBeenCalled()
    app.dispose()
  })

  it('does not cancel pending WF cache writes during effect cleanup', () => {
    const app = setup()
    app.mount()
    app.dispose()
    expect(app.bindings.saveFuzzerCache.cancel).not.toHaveBeenCalled()
  })

  it('skips unchanged empty WF routes and saves populated WF updates', () => {
    const app = setup()
    app.mount()
    const [select, listener] = app.bindings.usePageInfo.subscribe.mock.calls[1] as [
      (state: { pages: Map<string, unknown> }) => unknown,
      (next: unknown, previous: unknown) => void,
    ]
    expect(select({ pages: new Map() })).toEqual([])
    listener([], [])
    expect(app.bindings.saveFuzzerCache).not.toHaveBeenCalled()
    const page = { routeKey: 'wf', pageList: [{ pageId: 'request' }] }
    listener(page, [])
    expect(app.bindings.saveFuzzerCache).toHaveBeenCalledExactlyOnceWith(page)
    app.dispose()
  })

  it.each([false, true])(
    'preserves AI tabs restored while WF config is pending (existing WF=%s)',
    async (existingWF) => {
      let resolveConfig!: (value: object) => void
      const config = new Promise<object>((resolve) => {
        resolveConfig = resolve
      })
      const initial = existingWF ? [{ routeKey: 'wf', menuName: 'Web Fuzzer' }] : []
      let currentTabs: any[] = initial
      const updates: any[] = []
      const cached = [{ id: 'wf-1', groupId: '0', verbose: 'WF', sortFieId: 1, pageParams: {} }]
      const notify = vi.fn()
      const restore = execute(
        `return (${declaration('fetchFuzzerList')!.initializer!.getText(source)})(cached, false)`,
        {
          cached,
          useMemoizedFn: (fn: unknown) => fn,
          getFuzzerCacheData: () => config,
          clearDataByRoute: vi.fn(),
          clearFuzzerSequence: vi.fn(),
          YakitRoute: { HTTPFuzzer: 'wf' },
          YakitRouteToPageInfo: { wf: { label: 'Web Fuzzer' } },
          routeConvertKey: () => 'wf',
          routeKeyToLabel: new Map(),
          cloneDeep: structuredClone,
          defPage: { pageList: [] },
          getCurrentSelectPageId: () => '',
          adoptOrphanCacheTabs: (value: unknown) => value,
          dedupeCacheNodesById,
          dedupePageNodesByPageId,
          dedupeMultipleNodeTree,
          debugToPrintLogs: vi.fn(),
          saveFuzzerCache: vi.fn(),
          randomString: () => 'random',
          defaultAdvancedConfigValue: {},
          sanitizeFuzzerCachePageParams: (value: unknown) => value,
          defaultPostTemplate: 'request',
          HotPatchDefaultContent: '',
          compareAsc: (a: any, b: any, key: string) => a[key] - b[key],
          pageCache: initial,
          getPageCache: () => currentTabs,
          setPagesData: vi.fn(),
          setPageCache: (value: any) => updates.push(value),
          isSecurityExpert: true,
          yakitNotify: notify,
          t: (key: string) => key,
        },
      )
      const ai = { routeKey: 'restored-ai', verbose: 'Saved AI conversation' }
      // 模拟 React 同批次排队：AI 已提交更新，但 getter 在渲染前仍返回旧值。
      updates.push((current: any[]) => [...current, ai])
      resolveConfig({})
      await restore
      for (const update of updates) currentTabs = typeof update === 'function' ? update(currentTabs) : update
      expect(notify).not.toHaveBeenCalled()
      expect(currentTabs.find((page) => page.routeKey === 'restored-ai')).toEqual(ai)
      expect(currentTabs.filter((page) => page.routeKey === 'wf')).toHaveLength(1)
      expect(currentTabs.find((page) => page.routeKey === 'wf').multipleNode[0].id).toBe('wf-1')
    },
  )

  it('dedupes duplicated cache nodes and heals the project cache', async () => {
    const groupId = '[dup]-1-group'
    const cached = [
      { id: groupId, groupId: '0', verbose: '漏洞328复测', sortFieId: 2, pageParams: {} },
      { id: 'child-a', groupId, verbose: '328-对照', sortFieId: 1, pageParams: {} },
      { id: 'child-b', groupId, verbose: '328-回读', sortFieId: 2, pageParams: {} },
      { id: groupId, groupId: '0', verbose: '未命名[恢复1]', sortFieId: 1, pageParams: {} },
      { id: groupId, groupId: '0', verbose: '未命名[恢复1]', sortFieId: 1, pageParams: {} },
    ]
    const setPagesData = vi.fn()
    const saveFuzzerCache = vi.fn()
    const restore = execute(`return (${declaration('fetchFuzzerList')!.initializer!.getText(source)})(cached, false)`, {
      cached,
      useMemoizedFn: (fn: unknown) => fn,
      getFuzzerCacheData: async () => ({}),
      clearDataByRoute: vi.fn(),
      clearFuzzerSequence: vi.fn(),
      YakitRoute: { HTTPFuzzer: 'wf' },
      YakitRouteToPageInfo: { wf: { label: 'Web Fuzzer' } },
      routeConvertKey: () => 'wf',
      routeKeyToLabel: new Map(),
      cloneDeep: structuredClone,
      defPage: { pageList: [] },
      getCurrentSelectPageId: () => '',
      adoptOrphanCacheTabs: (value: unknown) => value,
      dedupeCacheNodesById,
      dedupePageNodesByPageId,
      dedupeMultipleNodeTree,
      debugToPrintLogs: vi.fn(),
      saveFuzzerCache,
      randomString: () => 'random',
      defaultAdvancedConfigValue: {},
      sanitizeFuzzerCachePageParams: (value: unknown) => value,
      defaultPostTemplate: 'request',
      HotPatchDefaultContent: '',
      compareAsc: (a: any, b: any, key: string) => a[key] - b[key],
      pageCache: [],
      getPageCache: () => [],
      setPagesData,
      setPageCache: vi.fn(),
      setCurrentTabKey: vi.fn(),
      setSelectGroupId: vi.fn(),
      isSecurityExpert: false,
      yakitNotify: vi.fn(),
      t: (key: string) => key,
    })
    await restore

    const pageList = setPagesData.mock.calls[0][1].pageList as { pageId: string }[]
    // 3 个同 id 分组去重成 1 个，子页签各挂一次
    expect(pageList).toHaveLength(3)
    expect(new Set(pageList.map((item) => item.pageId))).toEqual(new Set([groupId, 'child-a', 'child-b']))
    // 检测到重复后立刻写回，不等 500ms 防抖
    expect(saveFuzzerCache).toHaveBeenCalledTimes(1)
    expect(saveFuzzerCache.mock.calls[0][0].pageList).toHaveLength(3)
  })

  it('restores WF with the default page selection behavior', async () => {
    const fetchFuzzerList = vi.fn(async () => {})
    const code = `return (${declaration('onInitFuzzer')!.initializer!.getText(source)})(false)`
    const cache = [{ pageId: 'wf-cached' }]
    await execute(code, {
      useMemoizedFn: (fn: unknown) => fn,
      isWFCacheEdition: () => true,
      pageCache: [],
      YakitRoute: { HTTPFuzzer: 'wf' },
      FuzzerRemoteGV: { FuzzerCache: 'wf-cache' },
      setLoading: vi.fn(),
      getRemoteProjectValue: async () => JSON.stringify(cache),
      safeParseFuzzerCache: JSON.parse,
      fetchFuzzerList,
      getFuzzerSequenceCache: vi.fn(async () => {}),
      getPageCache: () => [],
      yakitNotify: vi.fn(),
      onRestoreHistory: vi.fn(),
    })
    expect(fetchFuzzerList).toHaveBeenCalledExactlyOnceWith(cache, false)
    await vi.advanceTimersByTimeAsync(300)
  })

  it('shares an unfinished restore between startup and the first MCP push', async () => {
    const read = deferred()
    const getRemoteProjectValue = vi.fn(() => read.promise)
    const fetchFuzzerList = vi.fn(async () => {})
    let pages: unknown[] = []
    const initialize = execute(`return ${declaration('onInitFuzzer')!.initializer!.getText(source)}`, {
      useMemoizedFn: (fn: unknown) => fn,
      isWFCacheEdition: () => true,
      YakitRoute: { HTTPFuzzer: 'wf' },
      FuzzerRemoteGV: { FuzzerCache: 'wf-cache' },
      getPageCache: () => pages,
      getRemoteProjectValue,
      safeParseFuzzerCache: JSON.parse,
      fetchFuzzerList,
      getFuzzerSequenceCache: vi.fn(async () => {}),
      setLoading: vi.fn(),
      yakitNotify: vi.fn(),
      onRestoreHistory: vi.fn(),
    })
    const startup = initialize(false)
    const push = initialize(false)
    expect(getRemoteProjectValue).toHaveBeenCalledTimes(1)
    read.resolve('[]')
    await Promise.all([startup, push])
    expect(fetchFuzzerList).toHaveBeenCalledTimes(1)
    pages = [{ route: 'wf' }]
    await initialize(false)
    expect(getRemoteProjectValue).toHaveBeenCalledTimes(1)
  })
})

describe('WebFuzzer new tab header visibility', () => {
  const setup = () => {
    const addPagesDataCache = vi.fn()
    const getHotPatchCodeInfo = vi.fn(async () => ({ hotPatchCode: '', hotPatchOpen: false }))
    const bindings = {
      YakitRoute,
      useMemoizedFn: (fn: unknown) => fn,
      pageCache: [{ route: YakitRoute.HTTPFuzzer }],
      onInitFuzzer: vi.fn(),
      getFuzzerCacheData: vi.fn(async () => ({})),
      DefFuzzerTableMaxData: 100,
      defaultPostTemplate: 'POST / HTTP/1.1\r\nHost: example.com\r\n\r\n',
      defaultAdvancedConfigValue: {},
      defaultAdvancedConfigShow: {},
      JSONParseLog: JSON.parse,
      getHotPatchCodeInfo,
      systemRef: { current: 'test' },
      yakitNotify: vi.fn(),
      t: (key: string) => key,
      randomString: () => 'random',
      addPagesDataCache,
    }
    const addFuzzerList = execute(`return ${declaration('addFuzzerList')!.initializer!.getText(source)}`, bindings)
    const openMenuPage = vi.fn((_route, options) => {
      addFuzzerList('wf', { id: 'page', groupId: '0', pageParams: options.pageParams }, 1)
    })
    const addFuzzer = execute(`return ${declaration('addFuzzer')!.initializer!.getText(source)}`, {
      ...bindings,
      openMenuPage,
    })
    const registration = find(
      (node) =>
        ts.isCallExpression(node) &&
        node.expression.getText(source) === 'ipcRenderer.on' &&
        node.arguments[0]?.getText(source) === "'fetch-send-to-tab'",
    )[0] as ts.CallExpression
    const receive = execute(`return ${registration.arguments[1].getText(source)}`, { YakitRoute, addFuzzer })
    const page = () => addPagesDataCache.mock.calls.at(-1)?.[1].pageParamsInfo.webFuzzerPageInfo
    return { addFuzzer, receive, page, notify: bindings.yakitNotify, getHotPatchCodeInfo }
  }

  it.each([true, false, undefined])('applies sent visibility (%s) without changing the packet', async (hidden) => {
    const context = setup()
    const packet = 'GET / HTTP/1.1\r\nAccept: */*\r\n\r\n'
    context.receive(undefined, { type: 'fuzzer', data: { request: packet, requestHeadersHidden: hidden } })
    await vi.waitFor(() => expect(context.page()).toBeDefined())
    expect(context.page()).toMatchObject({
      request: packet,
      requestHeadersHidden: hidden ?? false,
      responseHeadersHidden: false,
    })
    expect(context.notify).not.toHaveBeenCalled()
  })

  it('expands both sides for new tabs, including send-to-tab without a packet', async () => {
    const context = setup()
    await context.addFuzzer({})
    expect(context.page()).toMatchObject({ requestHeadersHidden: false, responseHeadersHidden: false })
    await context.addFuzzer({ request: 'GET /template HTTP/1.1' })
    expect(context.page()).toMatchObject({ requestHeadersHidden: false, responseHeadersHidden: false })
  })

  it('keeps the source tab setting when forwarding a request with its configuration', async () => {
    const context = setup()
    const packet = 'POST /shared HTTP/1.1\r\nAccept: */*\r\n\r\nbody'
    context.receive(undefined, {
      type: 'fuzzer',
      data: {
        requestHeadersHidden: true,
        shareContent: JSON.stringify({ request: packet, advancedConfiguration: { isHttps: true } }),
      },
    })
    await vi.waitFor(() => expect(context.page()).toBeDefined())
    expect(context.page()).toMatchObject({
      request: packet,
      requestHeadersHidden: true,
      responseHeadersHidden: false,
      advancedConfigValue: { isHttps: true },
    })
    expect(context.notify).not.toHaveBeenCalled()
  })

  it('follows shared hot patch for single-packet imports', async () => {
    const context = setup()
    context.getHotPatchCodeInfo.mockResolvedValue({ hotPatchCode: 'OWNER_HOT_PATCH', hotPatchOpen: true })
    await context.addFuzzer({
      isCache: false,
      request: 'POST / HTTP/1.1\r\nHost: example.com\r\n\r\n',
      advancedConfigValue: {},
    })
    expect(context.page()).toMatchObject({
      hotPatchCode: 'OWNER_HOT_PATCH',
      advancedConfigValue: { disableHotPatch: false },
    })
  })
})

describe('WebFuzzer sequence import hot patch defaults', () => {
  it('falls back to hot patch disabled with the default template code', () => {
    const pageCache = [{ route: YakitRoute.HTTPFuzzer, multipleNode: [] as any[] }]
    const setPageCache = vi.fn()
    const setPagesData = vi.fn()
    const addFuzzerSequenceCacheData = vi.fn()
    const yakitFailed = vi.fn()
    const bindings = {
      YakitRoute,
      useMemoizedFn: (fn: unknown) => fn,
      pageCache,
      getGroupLength: () => 0,
      pickWebFuzzerGroupColor: () => 'red',
      theme: 'light',
      setPageCache,
      pages: new Map([[YakitRoute.HTTPFuzzer, { pageList: [] }]]),
      defPage: {},
      cloneDeep: (value: unknown) => value,
      setPagesData,
      addFuzzerSequenceCacheData,
      defaultAdvancedConfigValue: { disableHotPatch: true },
      randomString: () => 'random',
      JSONParseLog: JSON.parse,
      yakitFailed,
      HotPatchDefaultContent: 'DEFAULT_HOT_PATCH',
      dedupeCacheNodesById,
      dedupePageNodesByPageId,
    }
    const onFuzzerSequenceImportUpdateMenu = execute(
      `return ${declaration('onFuzzerSequenceImportUpdateMenu')!.initializer!.getText(source)}`,
      bindings,
    )

    onFuzzerSequenceImportUpdateMenu(
      JSON.stringify({
        groupId: 'group',
        id: 'group-page',
        verbose: '',
        sortFieId: 1,
        groupChildren: [
          {
            id: 'tab-1',
            groupId: 'group',
            verbose: 'WF-1',
            sortFieId: 1,
            pageParams: { advancedConfigValue: {} },
          },
        ],
      }),
    )

    expect(yakitFailed).not.toHaveBeenCalled()
    expect(setPagesData).toHaveBeenCalledOnce()
    const pageList = setPagesData.mock.calls[0][1].pageList as any[]
    const child = pageList.find((item) => item.pageId === 'tab-1')
    expect(child.pageParamsInfo.webFuzzerPageInfo).toMatchObject({
      hotPatchCode: 'DEFAULT_HOT_PATCH',
      advancedConfigValue: { disableHotPatch: true },
    })
  })
})

const wfTab = (id: string, groupId: string, sortFieId = 1, verbose = id) => ({
  id,
  groupId,
  verbose,
  sortFieId,
  pageParams: {},
})
const wfGroup = (id: string, sortFieId = 1, children: ReturnType<typeof wfTab>[] = []) => ({
  id,
  groupId: '0',
  verbose: id,
  sortFieId,
  groupChildren: children,
})

it('records the selected Web Fuzzer tab before idle work and never restores a closed tab from that work', () => {
  const selectionEffect = find(
    (node) =>
      ts.isExpressionStatement(node) &&
      ts.isCallExpression(node.expression) &&
      node.expression.expression.getText(source) === 'useEffect' &&
      node.getText(source).includes('consumeSkipTailScroll()'),
  )[0]
  const idle: Array<() => void> = []
  const setCurrentSelectPageId = vi.fn()
  execute(selectionEffect.getText(source), {
    useEffect: (fn: () => void) => fn(),
    YakitRoute,
    pageItem: { route: YakitRoute.HTTPFuzzer },
    pageRouteKey: YakitRoute.HTTPFuzzer,
    selectSubMenu: { id: 'last-member', groupId: 'closing-group' },
    isPageRouteActive: () => true,
    consumeSkipTailScroll: () => true,
    onFocusPage: vi.fn(),
    addFuzzerSequenceList: vi.fn(),
    setSelectGroupId: vi.fn(),
    setCurrentSelectPageId,
    scheduleIdleTask: (fn: () => void) => idle.push(fn),
  })
  expect(setCurrentSelectPageId).toHaveBeenCalledExactlyOnceWith(YakitRoute.HTTPFuzzer, 'last-member')
  setCurrentSelectPageId(YakitRoute.HTTPFuzzer, 'fallback')
  idle.forEach((job) => job())
  expect(setCurrentSelectPageId).toHaveBeenLastCalledWith(YakitRoute.HTTPFuzzer, 'fallback')
})

it('skips initialization, restore and external tab actions while the workspace is busy', async () => {
  const read = vi.fn()
  const action = (name: string) =>
    execute(`return ${declaration(name)!.initializer!.getText(source)}`, {
      useMemoizedFn: (fn: unknown) => fn,
      isWFCacheEdition: () => true,
      workspacePhase: () => 'syncing',
      blockWorkspaceEdit: () => true,
      pageRouteKey: YakitRoute.HTTPFuzzer,
      YakitRoute,
      applyRemoteFuzzerCache: read,
      apiQueryFuzzerConfig: read,
    })
  await action('onInitFuzzer')(true)
  await expect(action('onRestoreHTTPFuzzer')({})).resolves.toBeNull()
  action('onAddGroup')(null, { pageId: 'p', type: 'sequence' })
  action('onRemoveSecondPageByFocusFun')('p')
  expect(read).not.toHaveBeenCalled()
})

it('tracks the full sequence history save with project metadata', async () => {
  const project = openProject('project')
  const write = vi.fn(async () => {})
  const save = execute(`return ${declaration('onSaveHTTPFuzzer')!.initializer!.getText(source)}`, {
    useMemoizedFn: (fn: unknown) => fn,
    loading: false,
    pages: new Map(),
    YakitRoute,
    getFuzzerProcessedCacheData: () => [],
    setLoading: vi.fn(),
    currentWebFuzzerProject: () => project,
    trackWorkspaceHistory: handoff.trackWorkspaceHistory,
    apiSaveFuzzerConfig: async () => {},
    getRemoteProjectValue: async () => '[{"groupId":"g"}]',
    FuzzerRemoteGV: { FuzzerSequenceCacheHistoryList: 'history' },
    JSONParseLog: JSON.parse,
    setRemoteProjectValue: write,
    yakitNotify: vi.fn(),
    t: (key: string) => key,
  })
  const pending = save()
  expect(project.historyWrites.size).toBe(1)
  await pending
  expect(write).toHaveBeenCalledExactlyOnceWith('history', '[[{"groupId":"g"}]]', 'project')
  expect(project.historyWrites.size).toBe(0)
})

it('replaces a stale workspace with the committed snapshot while retaining mounted editor IDs', () => {
  const oldPage = {
    currentSelectPageId: 'removed',
    pageList: [
      { pageId: 'removed', id: 'gone', pageParamsInfo: {} },
      {
        pageId: 'kept',
        id: 'mounted-editor',
        pageParamsInfo: {
          webFuzzerPageInfo: {
            request: 'old',
            hotPatchCode: 'old',
            browserTransformSelection: 'old',
            advancedConfigValue: { proxy: ['old'] },
          },
        },
      },
    ],
  }
  const setPagesData = vi.fn()
  const setPageCache = vi.fn()
  const setCurrentTabKey = vi.fn()
  const emit = vi.fn()
  const schedulePendingSubMenuItem = vi.fn()
  const setFuzzerSequenceCacheData = vi.fn()
  const setFuzzerSequenceList = vi.fn()
  const sequences = {
    fuzzerSequenceList: [{ groupId: 'g-group' }, { groupId: 'removed-group' }],
    fuzzerSequenceCacheData: [{ groupId: 'removed-group', cacheData: [] }],
  }
  const apply = execute(`return (${declaration('applyWorkspaceSnapshot')!.initializer!.getText(source)})`, {
    useMemoizedFn: (fn: unknown) => fn,
    YakitRoute,
    applyWebFuzzerTabMutation,
    countWebFuzzerTabs,
    safeParseFuzzerCache,
    JSONParseLog: (text: string, option?: { throwOnError?: boolean }) => {
      try {
        return JSON.parse(text)
      } catch (error) {
        if (option?.throwOnError !== false) throw error
      }
    },
    sanitizeFuzzerCachePageParams: (v: unknown) => v,
    usePageInfo: { getState: () => ({ pages: new Map([[YakitRoute.HTTPFuzzer, oldPage]]) }) },
    _: { isEqual },
    YakitRouteToPageInfo: { [YakitRoute.HTTPFuzzer]: { label: 'WF' } },
    routeConvertKey: () => YakitRoute.HTTPFuzzer,
    routeKeyToLabel: new Map(),
    setPagesData,
    setPageCache,
    setCurrentTabKey,
    acceptFuzzerSnapshot: vi.fn(),
    getWebFuzzerFocusPageId,
    useFuzzerSequence: { getState: () => sequences },
    setFuzzerSequenceList,
    setFuzzerSequenceCacheData,
    emiter: { emit },
    schedulePendingSubMenuItem,
    isSecurityExpert: false,
  })
  const cache = JSON.stringify([
    wfGroup('g-group'),
    { ...wfTab('kept', 'g-group'), pageParams: { request: 'new' } },
    wfTab('added', 'g-group', 2),
  ])
  apply({ cache, sequence: '[]', profile: { proxy: ['profile'], dnsServers: ['dns'] } })
  const page = setPagesData.mock.calls[0][1]
  expect(page.pageList.map((node) => node.pageId)).toEqual(['g-group', 'kept', 'added'])
  expect(page.pageList[1].id).toBe('mounted-editor')
  expect(page.pageList[1].pageParamsInfo.webFuzzerPageInfo.request).toBe('new')
  expect(page.pageList[1].pageParamsInfo.webFuzzerPageInfo.hotPatchCode).toBe('')
  expect(page.pageList[1].pageParamsInfo.webFuzzerPageInfo.browserTransformSelection).toBeUndefined()
  for (const tab of page.pageList.slice(1)) {
    expect(tab.pageParamsInfo.webFuzzerPageInfo.advancedConfigValue).toMatchObject({
      proxy: ['profile'],
      dnsServers: ['dns'],
    })
  }
  expect(emit).toHaveBeenCalledWith('onRefreshWebFuzzerPage', 'kept')
  expect(setCurrentTabKey).not.toHaveBeenCalled()
  expect(schedulePendingSubMenuItem).toHaveBeenCalledWith('kept')
  const next = setPageCache.mock.calls[0][0]([{ route: YakitRoute.HTTPFuzzer, multipleNode: [wfTab('removed', '0')] }])
  expect(next[0].multipleNode).toHaveLength(1)
  expect(next[0].multipleLength).toBe(2)
  expect(setFuzzerSequenceCacheData).toHaveBeenCalledWith([])
  expect(setFuzzerSequenceList).toHaveBeenCalledExactlyOnceWith([{ groupId: 'g-group' }])

  // An updated group targets its current member without closing the sequence view.
  oldPage.currentSelectPageId = 'added'
  sequences.fuzzerSequenceList = [{ groupId: 'g-group' }]
  sequences.fuzzerSequenceCacheData = []
  schedulePendingSubMenuItem.mockClear()
  apply({ cache, sequence: '[]' }, 'g-group')
  expect(setPagesData.mock.calls[1][1].currentSelectPageId).toBe('added')
  expect(setCurrentTabKey).toHaveBeenCalledWith(YakitRoute.HTTPFuzzer)
  expect(schedulePendingSubMenuItem).not.toHaveBeenCalled()
  expect(setFuzzerSequenceList).toHaveBeenCalledTimes(1)
  expect(setFuzzerSequenceCacheData).toHaveBeenCalledTimes(1)

  // 截断的 tab 缓存也能经 safeParseFuzzerCache 修复，不触发无限 recovering。
  const truncatedCache = `[${JSON.stringify(wfTab('kept', '0'))},{"id":"broken","groupId":"0","sortFieId":2,"verbose":"broken","pageParams":{"request":"GET /unterminated`
  apply({ cache: truncatedCache, sequence: '[]' })
  expect(setPagesData.mock.calls[2][1].pageList.map((node) => node.pageId)).toEqual(['kept', 'broken'])

  // 损坏的序列缓存降级为空序列，仍应用标签快照而不是整份失败。
  sequences.fuzzerSequenceCacheData = [{ groupId: 'g-group', cacheData: [] }]
  apply({ cache, sequence: '{"broken"' })
  expect(setPagesData.mock.calls[3][1].pageList.map((node) => node.pageId)).toEqual(['g-group', 'kept', 'added'])
  expect(setFuzzerSequenceCacheData).toHaveBeenLastCalledWith([])
})

it('keeps a mounted sequence view and selects its group when snapshot carries sequence focus', () => {
  const oldPage = {
    currentSelectPageId: 'other-tab',
    pageList: [
      { pageId: 'g-group', id: 'g-node', pageParamsInfo: {} },
      { pageId: 'kept', id: 'k-node', pageParamsInfo: {} },
    ],
  }
  const setPagesData = vi.fn()
  const setPageCache = vi.fn()
  const setCurrentTabKey = vi.fn()
  const emit = vi.fn()
  const schedulePendingSubMenuItem = vi.fn()
  const cancelPendingSubMenuItem = vi.fn()
  const setSelectGroupId = vi.fn()
  const setFuzzerSequenceCacheData = vi.fn()
  const setFuzzerSequenceList = vi.fn()
  const sequences = { fuzzerSequenceList: [{ groupId: 'removed-group' }], fuzzerSequenceCacheData: [] }
  const apply = execute(`return (${declaration('applyWorkspaceSnapshot')!.initializer!.getText(source)})`, {
    useMemoizedFn: (fn: unknown) => fn,
    YakitRoute,
    applyWebFuzzerTabMutation,
    countWebFuzzerTabs,
    safeParseFuzzerCache,
    JSONParseLog: (text: string, option?: { throwOnError?: boolean }) => {
      try {
        return JSON.parse(text)
      } catch (error) {
        if (option?.throwOnError !== false) throw error
      }
    },
    sanitizeFuzzerCachePageParams: (v: unknown) => v,
    usePageInfo: { getState: () => ({ pages: new Map([[YakitRoute.HTTPFuzzer, oldPage]]) }) },
    _: { isEqual },
    YakitRouteToPageInfo: { [YakitRoute.HTTPFuzzer]: { label: 'WF' } },
    routeConvertKey: () => YakitRoute.HTTPFuzzer,
    routeKeyToLabel: new Map(),
    setPagesData,
    setPageCache,
    setCurrentTabKey,
    acceptFuzzerSnapshot: vi.fn(),
    getWebFuzzerFocusPageId,
    useFuzzerSequence: { getState: () => sequences },
    setFuzzerSequenceList,
    setFuzzerSequenceCacheData,
    emiter: { emit },
    schedulePendingSubMenuItem,
    cancelPendingSubMenuItem,
    setSelectGroupId,
    isSecurityExpert: true,
  })
  const cache = JSON.stringify([wfGroup('g-group'), wfTab('kept', 'g-group'), wfTab('second', 'g-group', 2)])
  const sequence = [{ groupId: 'g-group', cacheData: [{ id: 'step-1', name: 'Step [1]', pageId: 'kept' }] }]
  apply({ cache, sequence: JSON.stringify(sequence) }, undefined, { groupId: 'g-group', stepId: 'step-1' })
  expect(setPagesData.mock.calls[0][1].currentSelectPageId).toBe('kept')
  expect(cancelPendingSubMenuItem).toHaveBeenCalledTimes(1)
  expect(setSelectGroupId).toHaveBeenCalledExactlyOnceWith(YakitRoute.HTTPFuzzer, 'g-group')
  expect(setFuzzerSequenceList).toHaveBeenCalledExactlyOnceWith([{ groupId: 'g-group' }])
  expect(setFuzzerSequenceCacheData).toHaveBeenCalledExactlyOnceWith(sequence)
  expect(schedulePendingSubMenuItem).not.toHaveBeenCalled()
  expect(setCurrentTabKey).toHaveBeenCalledWith(YakitRoute.HTTPFuzzer)
})

describe('MainOperatorContent Web Fuzzer create push', () => {
  const setupCreate = ({
    openFlag = true,
    pageCacheNodes = [] as ReturnType<typeof wfTab>[],
    pageInfoPageList = [] as { pageId: string; pageGroupId: string; pageName: string; sortFieId: number }[],
  } = {}) => {
    const fetchFuzzerList = vi.fn(async () => {})
    const setCurrentTabKey = vi.fn()
    const emit = vi.fn()
    const schedulePendingSubMenuItem = vi.fn()
    const filterMissing = vi.fn(filterMissingWebFuzzerNodes)
    const handler = execute(`return (${declaration('handleCreateWebFuzzerTabAction')!.initializer!.getText(source)})`, {
      useMemoizedFn: (fn: unknown) => fn,
      ensureHTTPFuzzerPageInitialized: vi.fn(async () => {}),
      JSONParseLog: JSON.parse,
      getPageCache: () => [{ route: YakitRoute.HTTPFuzzer, multipleNode: pageCacheNodes }],
      YakitRoute,
      usePageInfo: {
        getState: () => ({ pages: new Map([[YakitRoute.HTTPFuzzer, { pageList: pageInfoPageList }]]) }),
      },
      filterMissingWebFuzzerNodes: filterMissing,
      fetchFuzzerList,
      isSecurityExpert: false,
      setCurrentTabKey,
      routeConvertKey: (route: string, key: string) => `${route}${key}`,
      getWebFuzzerFocusPageId,
      schedulePendingSubMenuItem,
      emiter: { emit },
    })
    const push = (nodes: unknown[], flag = openFlag) =>
      handler({ openFlag: flag, data: nodes.map((node) => ({ Config: JSON.stringify(node) })) })
    return { push, fetchFuzzerList, setCurrentTabKey, emit, filterMissing, schedulePendingSubMenuItem }
  }

  it('dedupes against pageCache and pageInfo together, then focuses the created tab', async () => {
    const ctx = setupCreate({
      pageCacheNodes: [wfTab('existing-tab', '0', 1)],
      pageInfoPageList: [{ pageId: 'group-1-group', pageGroupId: '0', pageName: '组1', sortFieId: 3 }],
    })
    await ctx.push([
      wfTab('existing-tab', '0', 1),
      wfTab('group-1-group', '0', 3, '组1'),
      wfTab('new-tab', 'group-1-group', 5),
    ])

    // pageInfo.pageList 映射为节点后与 pageCache 一起参与过滤
    expect(ctx.filterMissing.mock.calls[0][0]).toEqual([
      wfTab('existing-tab', '0', 1),
      { id: 'group-1-group', groupId: '0', verbose: '组1', sortFieId: 3 },
    ])
    // 只创建本地缺失的标签，并保留服务端 id
    expect(ctx.fetchFuzzerList).toHaveBeenCalledExactlyOnceWith(
      [expect.objectContaining({ id: 'new-tab', groupId: 'group-1-group' })],
      true,
      false,
      true,
    )
    // 新标签在已有分组内，焦点也必须落在它上面
    expect(ctx.schedulePendingSubMenuItem).toHaveBeenCalledExactlyOnceWith('new-tab')
  })

  it('does not focus an existing tab that the create push repeats', async () => {
    const ctx = setupCreate({
      pageInfoPageList: [{ pageId: 'existing-tab', pageGroupId: '0', pageName: '已有标签', sortFieId: 1 }],
    })
    await ctx.push([wfTab('existing-tab', '0', 1)])

    expect(ctx.fetchFuzzerList).not.toHaveBeenCalled()
    expect(ctx.setCurrentTabKey).toHaveBeenCalledExactlyOnceWith(YakitRoute.HTTPFuzzer)
    // 全部节点已存在时只切到 Web Fuzzer 顶层页，不抢用户当前的二级选中
    expect(ctx.schedulePendingSubMenuItem).not.toHaveBeenCalled()
  })

  it('focuses the newly created tab instead of an existing tab earlier in the batch', async () => {
    const ctx = setupCreate({
      pageInfoPageList: [{ pageId: 'existing-tab', pageGroupId: '0', pageName: '已有标签', sortFieId: 1 }],
    })
    await ctx.push([wfTab('existing-tab', '0', 1), wfTab('new-tab', '0', 2)])

    expect(ctx.schedulePendingSubMenuItem).toHaveBeenCalledExactlyOnceWith('new-tab')
  })

  it('does not switch or focus tabs when openFlag is false', async () => {
    const ctx = setupCreate({ openFlag: false })
    await ctx.push([wfTab('new-tab', '0', 1)])

    expect(ctx.fetchFuzzerList).toHaveBeenCalledExactlyOnceWith(
      [expect.objectContaining({ id: 'new-tab' })],
      true,
      false,
      true,
    )
    expect(ctx.setCurrentTabKey).not.toHaveBeenCalled()
    expect(ctx.schedulePendingSubMenuItem).not.toHaveBeenCalled()
    expect(ctx.emit).not.toHaveBeenCalled()
  })
})

describe('Web Fuzzer execute wins over an older create awaiting IPC', () => {
  const setup = ({
    wfCacheEdition = true,
    project = wfCacheEdition ? openProject('project') : undefined,
    remoteProject = 'project',
  } = {}) => {
    const restore = deferred()
    const idleCallbacks: (() => void)[] = []
    const emit = vi.fn()
    const queueMcpWebFuzzerExecution = vi.fn()
    const currentWebFuzzerProject = vi.fn(() => project)
    const fetchFuzzerList = vi.fn(() => restore.promise)
    const names = [
      'webFuzzerFocusEpochRef',
      'pendingSubMenuItemCancelRef',
      'schedulePendingSubMenuItem',
      'cancelPendingSubMenuItem',
      'handleCreateWebFuzzerTabAction',
      'onServerPushExecuteWebFuzzerTab',
    ]
    const api = execute(
      `return (() => { ${names.map((name) => `const ${name} = ${declaration(name)!.initializer!.getText(source)}`).join(';\n')};
      return { create: handleCreateWebFuzzerTabAction, execute: onServerPushExecuteWebFuzzerTab } })()`,
      {
        useRef: (current: unknown) => ({ current }),
        useMemoizedFn: (fn: unknown) => fn,
        // 即使浏览器已取出回调、cancel 无法阻止它，执行时的代际检查仍要挡住。
        scheduleIdleTask: (fn: () => void) => {
          idleCallbacks.push(fn)
          return vi.fn()
        },
        ensureHTTPFuzzerPageInitialized: async () => {},
        JSONParseLog: JSON.parse,
        getPageCache: () => [],
        usePageInfo: { getState: () => ({ pages: new Map() }) },
        YakitRoute,
        filterMissingWebFuzzerNodes,
        getWebFuzzerFocusPageId,
        fetchFuzzerList,
        isSecurityExpert: false,
        isWFCacheEdition: () => wfCacheEdition,
        setCurrentTabKey: vi.fn(),
        routeConvertKey: (route: string) => route,
        assertValidMcpWebFuzzerExecution: vi.fn(),
        currentWebFuzzerProject,
        workspacePhase: handoff.workspacePhase,
        waitForWorkspaceIdle: handoff.waitForWorkspaceIdle,
        getRemoteProjectValue: async () => remoteProject,
        queueMcpWebFuzzerExecution,
        emiter: { emit },
        yakitNotify: vi.fn(),
        t: (key: string) => key,
      },
    )
    return {
      ...api,
      restore,
      idleCallbacks,
      emit,
      fetchFuzzerList,
      queueMcpWebFuzzerExecution,
      currentWebFuzzerProject,
    }
  }

  it('recovers an empty binding only when the engine confirms the execution project', async () => {
    const project = openProject(async () => '')
    const ctx = setup({ project })
    await ctx.execute(JSON.stringify({ pageId: 'tab', projectId: 'stale', expiresAt: Date.now() + 5000 }))
    expect(await project.identity).toBe('')
    await ctx.execute(JSON.stringify({ pageId: 'tab', projectId: 'project', expiresAt: Date.now() + 5000 }))
    expect(await project.identity).toBe('project')
    expect(ctx.queueMcpWebFuzzerExecution).toHaveBeenCalledOnce()
  })

  it.each(['released', 'expired', 'switched'])('waits for release before dispatching execute (%s)', async (state) => {
    vi.useFakeTimers()
    const ctx = setup()
    const frame = { operationId: 'op', projectId: 'project' }
    const session = handoff.createWorkspaceHandoff({
      initialize: vi.fn(),
      flush: vi.fn(),
      read: vi.fn(),
      apply: vi.fn(),
      reply: vi.fn(async () => {}),
      report: vi.fn(),
    })
    try {
      await session.receive({ ...frame, phase: 'prepare' })
      const projectId = state === 'switched' ? undefined : 'project'
      const pending = ctx.execute(JSON.stringify({ pageId: 'tab', projectId, expiresAt: Date.now() + 100 }))
      await vi.advanceTimersByTimeAsync(state === 'expired' ? 100 : 1)
      expect(ctx.queueMcpWebFuzzerExecution).not.toHaveBeenCalled()
      expect(ctx.emit).not.toHaveBeenCalled()
      if (state === 'expired') await pending
      if (state === 'switched') ctx.currentWebFuzzerProject.mockReturnValue(openProject('other'))
      await session.receive({ ...frame, phase: 'abort' })
      await pending
      expect(ctx.queueMcpWebFuzzerExecution).toHaveBeenCalledTimes(state === 'released' ? 1 : 0)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      session.dispose()
      vi.useRealTimers()
    }
  })

  it('ignores a tab command from a previous project', async () => {
    const ctx = setup()
    await ctx.execute(JSON.stringify({ pageId: 'executing-tab', projectId: 'stale', expiresAt: Date.now() + 5000 }))
    expect(ctx.emit).not.toHaveBeenCalled()
    expect(ctx.queueMcpWebFuzzerExecution).not.toHaveBeenCalled()
  })

  it('still executes in non-CE/EE editions without an active cache project, while rejecting mismatched projectId', async () => {
    const ctx = setup({ wfCacheEdition: false, project: undefined, remoteProject: 'project' })
    await ctx.execute(JSON.stringify({ pageId: 'stale-tab', projectId: 'other', expiresAt: Date.now() + 5000 }))
    expect(ctx.queueMcpWebFuzzerExecution).not.toHaveBeenCalled()

    await ctx.execute(JSON.stringify({ pageId: 'se-tab', projectId: 'project', expiresAt: Date.now() + 5000 }))
    expect(ctx.queueMcpWebFuzzerExecution).toHaveBeenCalledTimes(1)
    expect(ctx.emit).toHaveBeenCalledWith('onExecuteWebFuzzerTab', 'se-tab')
  })

  it('falls back to legacy queueing when older engines omit projectId', async () => {
    const ctx = setup({ wfCacheEdition: true, project: undefined, remoteProject: '' })
    await ctx.execute(JSON.stringify({ pageId: 'legacy-tab', expiresAt: Date.now() + 5000 }))
    expect(ctx.queueMcpWebFuzzerExecution).toHaveBeenCalledTimes(1)
    expect(ctx.emit).toHaveBeenCalledWith('onExecuteWebFuzzerTab', 'legacy-tab')
  })

  it.each(['during IPC', 'after scheduling'])('keeps execute focused when it arrives %s', async (timing) => {
    const ctx = setup()
    const payload = { openFlag: true, data: [{ Config: JSON.stringify(wfTab('new-tab', '0', 1)) }] }
    const pending = ctx.create(payload)
    await Promise.resolve()
    expect(ctx.fetchFuzzerList).toHaveBeenCalled()
    if (timing === 'after scheduling') {
      ctx.restore.resolve(undefined)
      await pending
    }
    await ctx.execute(JSON.stringify({ pageId: 'executing-tab', projectId: 'project', expiresAt: Date.now() + 5000 }))
    ctx.restore.resolve(undefined)
    await pending
    ctx.idleCallbacks.forEach((fn: () => void) => fn())
    expect(ctx.emit.mock.calls.filter(([event]: string[]) => event === 'switchSubMenuItem')).toEqual([
      ['switchSubMenuItem', JSON.stringify({ pageId: 'executing-tab' })],
    ])
    expect(ctx.fetchFuzzerList).toHaveBeenCalledWith(expect.any(Array), true, false, true)

    // execute 之后新到达的用户命令仍可正常聚焦，并非永久锁定执行页。
    await ctx.create(payload)
    ctx.idleCallbacks.at(-1)!()
    expect(ctx.emit).toHaveBeenLastCalledWith('switchSubMenuItem', JSON.stringify({ pageId: 'new-tab' }))
  })
})

describe('MainOperatorContent Web Fuzzer update/delete push', () => {
  const setupMutation = ({
    multipleNode,
    pageList,
    currentSelectPageId = '',
    sequenceData = [],
  }: {
    multipleNode: unknown[]
    pageList: unknown[]
    currentSelectPageId?: string
    sequenceData?: unknown[]
  }) => {
    const removeFuzzerSequenceList = vi.fn()
    const updateFuzzerSequenceCacheData = vi.fn()
    const setPagesData = vi.fn()
    const setPageCache = vi.fn()
    const emit = vi.fn()
    const schedulePendingSubMenuItem = vi.fn()
    const handler = execute(
      `return (${declaration('handleUpdateDeleteWebFuzzerTabAction')!.initializer!.getText(source)})`,
      {
        useMemoizedFn: (fn: unknown) => fn,
        ensureHTTPFuzzerPageInitialized: vi.fn(async () => {}),
        cloneDeep: structuredClone,
        getPageCache: () => [{ route: YakitRoute.HTTPFuzzer, multipleNode }],
        YakitRoute,
        JSONParseLog: JSON.parse,
        usePageInfo: {
          getState: () => ({
            pages: new Map([[YakitRoute.HTTPFuzzer, { pageList, currentSelectPageId }]]),
          }),
        },
        getChangedWebFuzzerTabIds,
        getWebFuzzerFocusPageId,
        applyWebFuzzerTabMutation,
        countWebFuzzerTabs,
        useFuzzerSequence: {
          getState: () => ({
            fuzzerSequenceCacheData: sequenceData,
            removeFuzzerSequenceList,
            updateFuzzerSequenceCacheData,
          }),
        },
        setPagesData,
        setPageCache,
        emiter: { emit },
        isSecurityExpert: false,
        setCurrentTabKey: vi.fn(),
        routeConvertKey: (route: string, key: string) => `${route}${key}`,
        schedulePendingSubMenuItem,
      },
    )
    return {
      handler,
      removeFuzzerSequenceList,
      updateFuzzerSequenceCacheData,
      setPagesData,
      setPageCache,
      emit,
      schedulePendingSubMenuItem,
    }
  }

  const groupMembers = [
    { pageId: 'child-a', pageGroupId: 'g1-group', pageName: 'child-a', sortFieId: 1, pageParamsInfo: {} },
    { pageId: 'child-b', pageGroupId: 'g1-group', pageName: 'child-b', sortFieId: 2, pageParamsInfo: {} },
    { pageId: 'g1-group', pageGroupId: '0', pageName: 'g1-group', sortFieId: 1, pageParamsInfo: {} },
  ]

  it('prunes deleted group members from the sequence', async () => {
    const ctx = setupMutation({
      multipleNode: [wfGroup('g1-group', 1, [wfTab('child-a', 'g1-group', 1), wfTab('child-b', 'g1-group', 2)])],
      pageList: groupMembers,
      currentSelectPageId: 'child-a',
      sequenceData: [{ groupId: 'g1-group', cacheData: [{ pageId: 'child-a' }, { pageId: 'child-b' }] }],
    })
    await ctx.handler({ openFlag: false, pageIds: ['child-b'] })

    expect(ctx.updateFuzzerSequenceCacheData).toHaveBeenCalledExactlyOnceWith('g1-group', [{ pageId: 'child-a' }])
    expect(ctx.removeFuzzerSequenceList).not.toHaveBeenCalled()
    // 裁剪后的标签树仍写回 pageCache 与 pageInfo
    expect(ctx.setPagesData).toHaveBeenCalledOnce()
    expect(ctx.setPageCache).toHaveBeenCalledOnce()
  })

  it('removes the whole sequence when the group loses every member', async () => {
    const ctx = setupMutation({
      multipleNode: [wfGroup('g1-group', 1, [wfTab('child-a', 'g1-group', 1), wfTab('child-b', 'g1-group', 2)])],
      pageList: groupMembers,
      sequenceData: [{ groupId: 'g1-group', cacheData: [{ pageId: 'child-a' }, { pageId: 'child-b' }] }],
    })
    await ctx.handler({ openFlag: false, pageIds: ['child-a', 'child-b'] })

    expect(ctx.removeFuzzerSequenceList).toHaveBeenCalledExactlyOnceWith({ groupId: 'g1-group' })
    expect(ctx.updateFuzzerSequenceCacheData).not.toHaveBeenCalled()
  })

  it('keeps the sequence untouched when only unrelated tabs change and preserves steps without pageId', async () => {
    const ctx = setupMutation({
      multipleNode: [
        wfGroup('g1-group', 1, [wfTab('child-a', 'g1-group', 1)]),
        wfTab('loose-a', '0', 2),
        wfTab('loose-b', '0', 3),
      ],
      pageList: [
        groupMembers[0],
        groupMembers[2],
        { pageId: 'loose-a', pageGroupId: '0', pageName: 'loose-a', sortFieId: 2, pageParamsInfo: {} },
        { pageId: 'loose-b', pageGroupId: '0', pageName: 'loose-b', sortFieId: 3, pageParamsInfo: {} },
      ],
      sequenceData: [{ groupId: 'g1-group', cacheData: [{ pageId: 'child-a' }, { name: 'step-without-page' }] }],
    })
    await ctx.handler({ openFlag: false, pageIds: ['loose-b'] })

    // 组内成员没有变化：不写序列；无 pageId 的步骤也不能被误删
    expect(ctx.removeFuzzerSequenceList).not.toHaveBeenCalled()
    expect(ctx.updateFuzzerSequenceCacheData).not.toHaveBeenCalled()
  })

  it('keeps the selected group when only its metadata changes', async () => {
    const groupNode = wfGroup('g1-group', 1, [wfTab('child-a', 'g1-group', 1)])
    const ctx = setupMutation({
      multipleNode: [groupNode],
      pageList: groupMembers.filter((item) => item.pageId !== 'child-b'),
      currentSelectPageId: 'g1-group',
    })
    const renamed = { ...groupNode, verbose: '新组名', groupChildren: [] }
    await ctx.handler({ openFlag: true, changedData: [{ Config: JSON.stringify(renamed) }] })

    // 仅改分组属性时保持分组选中，不能把序列视图切到普通标签
    expect(ctx.schedulePendingSubMenuItem).not.toHaveBeenCalled()
    expect(ctx.setPagesData.mock.calls[0][1].currentSelectPageId).toBe('g1-group')
  })

  it.each([false, true])('keeps the member selection and view for group metadata (openFlag=%s)', async (openFlag) => {
    const groupNode = wfGroup('g1-group', 1, [wfTab('child-a', 'g1-group', 1)])
    const ctx = setupMutation({
      multipleNode: [groupNode, wfTab('tail', '0', 2)],
      pageList: [...groupMembers.filter((item) => item.pageId !== 'child-b')],
      // 从成员侧栏进入序列/组并发后，currentSelectPageId 仍然是成员，而非 groupId。
      currentSelectPageId: 'child-a',
    })
    await ctx.handler({
      openFlag,
      changedData: [{ Config: JSON.stringify({ ...groupNode, verbose: '新组名', groupChildren: [] }) }],
    })
    expect(ctx.setPagesData.mock.calls[0][1].currentSelectPageId).toBe('child-a')
    expect(ctx.setPageCache.mock.calls[0][0][0]).toMatchObject({ openFlag: false, selectSubItem: false })
    expect(ctx.schedulePendingSubMenuItem).not.toHaveBeenCalled()
  })
})

describe('MainOperatorContent Web Fuzzer history restore', () => {
  it('dedupes duplicated history tabs before regenerating ids', async () => {
    let sequence = 0
    const rebuildMultipleNodeTree = execute(
      `return (${declaration('rebuildMultipleNodeTree')!.initializer!.getText(source)})`,
      {
        generateGroupId: () => `group-${++sequence}`,
        generateTabIdentity: () => ({ tabId: `tab-${++sequence}` }),
      },
    )
    const cached = [wfTab('dup-tab', '0', 1), wfTab('dup-tab', '0', 1), wfTab('tab-b', '0', 2)]
    const setPagesData = vi.fn()
    const saveFuzzerCache = vi.fn()
    const restore = execute(
      `return (${declaration('fetchFuzzerList')!.initializer!.getText(source)})(cached, true, false, false)`,
      {
        cached,
        useMemoizedFn: (fn: unknown) => fn,
        getFuzzerCacheData: async () => ({}),
        clearDataByRoute: vi.fn(),
        clearFuzzerSequence: vi.fn(),
        YakitRoute,
        YakitRouteToPageInfo: { [YakitRoute.HTTPFuzzer]: { label: 'Web Fuzzer' } },
        routeConvertKey: () => YakitRoute.HTTPFuzzer,
        routeKeyToLabel: new Map(),
        cloneDeep: structuredClone,
        defPage: { pageList: [] },
        getCurrentSelectPageId: () => '',
        adoptOrphanCacheTabs: (value: unknown) => value,
        dedupeCacheNodesById,
        dedupePageNodesByPageId,
        dedupeMultipleNodeTree,
        rebuildMultipleNodeTree,
        debugToPrintLogs: vi.fn(),
        saveFuzzerCache,
        randomString: () => 'random',
        defaultAdvancedConfigValue: {},
        sanitizeFuzzerCachePageParams: (value: unknown) => value,
        defaultPostTemplate: 'request',
        HotPatchDefaultContent: '',
        compareAsc: (a: Record<string, number>, b: Record<string, number>, key: string) => a[key] - b[key],
        pageCache: [],
        getPageCache: () => [],
        setPagesData,
        setPageCache: vi.fn(),
        setCurrentTabKey: vi.fn(),
        setSelectGroupId: vi.fn(),
        isSecurityExpert: false,
        yakitNotify: vi.fn(),
        t: (key: string) => key,
        usePageInfo: { getState: () => ({ pages: new Map() }) },
        countWebFuzzerTabs,
      },
    )
    await restore

    const pageList = setPagesData.mock.calls[0][1].pageList as { pageId: string }[]
    // 重复的历史 tab 只生成一个新标签，而不是原样复制成多个
    expect(pageList).toHaveLength(2)
    expect(new Set(pageList.map((item) => item.pageId)).size).toBe(2)
    // 检测到重复后立刻写回，避免下次恢复继续放大
    expect(saveFuzzerCache).toHaveBeenCalledTimes(1)
  })
})

describe('MainOperatorContent add group reuses an existing page node', () => {
  it('updates metadata for an existing group instead of adding a duplicate pageList entry', () => {
    const existing = { id: 'page-1', pageId: 'group-1-group', pageName: '旧名', pageParamsInfo: {}, sortFieId: 1 }
    const updatePagesDataCacheById = vi.fn()
    const addPagesDataCache = vi.fn()
    const onUpdateSorting = vi.fn()
    const onAddGroupsAndThenSort = execute(
      `return (${declaration('onAddGroupsAndThenSort')!.initializer!.getText(source)})`,
      {
        useMemoizedFn: (fn: unknown) => fn,
        randomString: () => 'random',
        queryPagesDataById: () => existing,
        updatePagesDataCacheById,
        addPagesDataCache,
        onUpdateSorting,
      },
    )
    const newGroup = { id: 'group-1-group', groupId: '0', verbose: '新名', sortFieId: 4, expand: true, color: 'blue' }
    onAddGroupsAndThenSort(newGroup, [], 'wf')

    expect(addPagesDataCache).not.toHaveBeenCalled()
    expect(updatePagesDataCacheById).toHaveBeenCalledExactlyOnceWith('wf', {
      ...existing,
      pageName: '新名',
      pageGroupId: '0',
      sortFieId: 4,
      expand: true,
      color: 'blue',
    })
    expect(onUpdateSorting).toHaveBeenCalledExactlyOnceWith([], 'wf')
  })
})

describe('MainOperatorContent workspace handoff effect', () => {
  const workspaceEffect = find(
    (node) =>
      ts.isExpressionStatement(node) &&
      ts.isCallExpression(node.expression) &&
      node.expression.expression.getText(source) === 'useEffect' &&
      node.getText(source).includes('openWebFuzzerProject'),
  )[0].getText(source)

  const setupWorkspace = (edition = true, initialIdentity = 'project-1') => {
    const project = openProject(async () => initialIdentity)
    const remoteValues: Record<string, string> = { 'web-fuzzer-workspace/project': 'project-1' }
    const getRemoteProjectValue = vi.fn(async (key: string) => remoteValues[key] ?? '')
    let capturedIdentity: (() => Promise<string>) | undefined
    const openWebFuzzerProject = vi.fn((identity: (() => Promise<string>) | string) => {
      if (typeof identity === 'function') capturedIdentity = identity
      return project
    })
    let activeProject: typeof project | undefined = project
    const currentWebFuzzerProject = vi.fn(() => activeProject)
    const session = { receive: vi.fn(), dispose: vi.fn() }
    const workspaceHooks: { current?: Record<string, any> } = {}
    const createWorkspaceHandoff = vi.fn((hooks: Record<string, any>) => {
      workspaceHooks.current = hooks
      return session
    })
    const saveFuzzerCache = { flush: vi.fn(async () => {}), cancel: vi.fn() }
    const flushFuzzerSequenceCache = vi.fn(async () => {})
    const applyWorkspaceSnapshot = vi.fn()
    const sendDuplexConn = vi.fn(async (_payload: unknown) => {})
    const yakitNotify = vi.fn()
    const t = vi.fn((key: string, data?: Record<string, unknown>) => (data ? `${key}:${JSON.stringify(data)}` : key))
    const emiter = { on: vi.fn(), off: vi.fn() }
    const closeWebFuzzerProject = vi.fn()
    const cancelFuzzerSequenceCache = vi.fn()
    const clearMcpWebFuzzerExecutions = vi.fn()
    const consoleWarn = vi.fn()
    const fuzzerInitializationRef = { current: null as Promise<void> | null }
    const deps: unknown[] = []
    const cleanups: Array<() => void> = []
    execute(workspaceEffect, {
      isWFCacheEdition: () => edition,
      openWebFuzzerProject,
      getRemoteProjectValue,
      getFuzzerCacheData: async () => ({ proxy: ['profile'] }),
      currentWebFuzzerProject,
      createWorkspaceHandoff,
      WorkspaceProjectMismatchError: handoff.WorkspaceProjectMismatchError,
      fuzzerInitializationRef,
      saveFuzzerCache,
      flushFuzzerSequenceCache,
      applyWorkspaceSnapshot,
      sendDuplexConn,
      yakitNotify,
      t,
      emiter,
      closeWebFuzzerProject,
      cancelFuzzerSequenceCache,
      clearMcpWebFuzzerExecutions,
      TextEncoder,
      console: { warn: consoleWarn },
      useEffect: (fn: () => unknown, list?: unknown[]) => {
        if (list) deps.push(...list)
        const cleanup = fn()
        if (typeof cleanup === 'function') cleanups.push(cleanup as () => void)
      },
    })
    return {
      project,
      remoteValues,
      session,
      workspaceHooks,
      getRemoteProjectValue,
      openWebFuzzerProject,
      createWorkspaceHandoff,
      capturedIdentity: () => capturedIdentity,
      currentWebFuzzerProject,
      setActiveProject: (value: typeof project | undefined) => {
        activeProject = value
      },
      saveFuzzerCache,
      flushFuzzerSequenceCache,
      applyWorkspaceSnapshot,
      sendDuplexConn,
      yakitNotify,
      t,
      emiter,
      closeWebFuzzerProject,
      cancelFuzzerSequenceCache,
      clearMcpWebFuzzerExecutions,
      consoleWarn,
      fuzzerInitializationRef,
      deps,
      cleanups,
    }
  }

  it('subscribes to workspace frames, replies through duplex and cleans up on unmount', async () => {
    const ctx = setupWorkspace()
    expect(ctx.openWebFuzzerProject).toHaveBeenCalledOnce()
    expect(ctx.capturedIdentity()).toEqual(expect.any(Function))
    ctx.getRemoteProjectValue.mockClear()
    await expect(ctx.capturedIdentity()!()).resolves.toBe('project-1')
    expect(ctx.getRemoteProjectValue).toHaveBeenCalledWith('web-fuzzer-workspace/project')
    expect(ctx.emiter.on).toHaveBeenCalledWith('onWebFuzzerWorkspace', expect.any(Function))
    expect(ctx.deps).toEqual([ctx.applyWorkspaceSnapshot])
    const receive = ctx.emiter.on.mock.calls[0][1]
    const frame = { operationId: 'op-1', projectId: 'project-1', phase: 'prepare' }
    receive(frame)
    expect(ctx.session.receive).toHaveBeenCalledExactlyOnceWith(frame)

    const hooks = ctx.workspaceHooks.current!
    await hooks.flush()
    expect(ctx.saveFuzzerCache.flush).toHaveBeenCalledOnce()
    expect(ctx.flushFuzzerSequenceCache).toHaveBeenCalledOnce()
    const snapshot = { projectId: 'project-1', workspaceRevision: 'project-1/2', cache: '[]', sequence: '[]' }
    ctx.remoteValues['web-fuzzer-workspace/snapshot'] = JSON.stringify(snapshot)
    await expect(hooks.read()).resolves.toEqual({ ...snapshot, profile: { proxy: ['profile'] } })

    const ack = {
      operationId: 'op-1',
      projectId: 'project-1',
      phase: 'synced',
      workspaceRevision: 'project-1/2',
      focusSequence: { groupId: 'group', stepId: 'step' },
    }
    await hooks.reply(ack)
    expect(ctx.sendDuplexConn).toHaveBeenCalledOnce()
    const payload = ctx.sendDuplexConn.mock.calls[0][0] as {
      MessageType: string
      Timestamp: number
      Data: Uint8Array
    }
    expect(payload.MessageType).toBe('web_fuzzer_workspace/ack')
    expect(payload.Timestamp).toEqual(expect.any(Number))
    expect(JSON.parse(new TextDecoder().decode(payload.Data))).toEqual(ack)

    hooks.report(new Error('offline'), 'refresh')
    expect(ctx.yakitNotify).toHaveBeenLastCalledWith('warning', 'MainOperatorContent.workspaceSyncRetrying')
    expect(ctx.consoleWarn).toHaveBeenCalledWith('Web Fuzzer workspace refresh failed, retrying', expect.any(Error))
    hooks.report(new Error('boom'), 'flush')
    expect(ctx.yakitNotify).toHaveBeenLastCalledWith(
      'error',
      `MainOperatorContent.openWFFailed:${JSON.stringify({ error: 'Error: boom' })}`,
    )

    ctx.cleanups.forEach((cleanup) => cleanup())
    expect(ctx.emiter.off).toHaveBeenCalledWith('onWebFuzzerWorkspace', receive)
    expect(ctx.session.dispose).toHaveBeenCalledOnce()
    expect(ctx.closeWebFuzzerProject).toHaveBeenCalledWith(ctx.project)
    expect(ctx.saveFuzzerCache.cancel).toHaveBeenCalledOnce()
    expect(ctx.cancelFuzzerSequenceCache).toHaveBeenCalledOnce()
    expect(ctx.clearMcpWebFuzzerExecutions).toHaveBeenCalledOnce()
  })

  it('binds the confirmed project before flush when startup returned an empty identity', async () => {
    const ctx = setupWorkspace(true, '')
    await ctx.workspaceHooks.current!.initialize('project-1')
    expect(await ctx.project.identity).toBe('project-1')
  })

  it('waits for initialization and verifies the project identity before flush', async () => {
    const ctx = setupWorkspace()
    const hooks = ctx.workspaceHooks.current!
    let release!: () => void
    ctx.fuzzerInitializationRef.current = new Promise<void>((resolve) => {
      release = resolve
    })
    const initialize = hooks.initialize('project-1')
    let settled = false
    void initialize.then(() => {
      settled = true
    })
    await Promise.resolve()
    expect(settled).toBe(false)
    ctx.getRemoteProjectValue.mockClear()
    release()
    await expect(initialize).resolves.toBeUndefined()
    expect(ctx.getRemoteProjectValue).toHaveBeenCalledWith('web-fuzzer-workspace/project')

    await expect(hooks.initialize('stale-project')).rejects.not.toBeInstanceOf(handoff.WorkspaceProjectMismatchError)
    ctx.remoteValues['web-fuzzer-workspace/project'] = ''
    await expect(hooks.initialize('project-1')).rejects.not.toBeInstanceOf(handoff.WorkspaceProjectMismatchError)
    ctx.remoteValues['web-fuzzer-workspace/project'] = 'another-project'
    await expect(hooks.initialize('project-1')).rejects.toBeInstanceOf(handoff.WorkspaceProjectMismatchError)
    await expect(hooks.initialize('another-project')).rejects.toBeInstanceOf(handoff.WorkspaceProjectMismatchError)
    ctx.remoteValues['web-fuzzer-workspace/project'] = 'project-1'

    ctx.setActiveProject(undefined)
    await expect(hooks.initialize('project-1')).rejects.toThrow('Workspace project changed before flush')
    ctx.setActiveProject(ctx.project)
  })

  it('does not register workspace listeners outside Web Fuzzer cache editions', () => {
    const ctx = setupWorkspace(false)
    expect(ctx.openWebFuzzerProject).not.toHaveBeenCalled()
    expect(ctx.createWorkspaceHandoff).not.toHaveBeenCalled()
    expect(ctx.emiter.on).not.toHaveBeenCalled()
    expect(ctx.cleanups).toHaveLength(0)
  })
})

describe('workspace edit lock guards on menu and submenu actions', () => {
  it('blocks addFuzzer before and after its async setup while busy', async () => {
    const addFuzzerSource = declaration('addFuzzer')!.initializer!.getText(source)
    let blockCalls = 0
    const openMenuPage = vi.fn()
    const getFuzzerCacheData = vi.fn(async () => ({
      proxy: [],
      dnsServers: [],
      etcHosts: [],
      advancedConfigShow: null,
      resNumlimit: 2000,
      noSystemProxy: false,
      disableUseConnPool: false,
    }))
    const getHotPatchCodeInfo = vi.fn(async () => ({ hotPatchCode: '', hotPatchOpen: false }))
    const addFuzzer = execute(`return (${addFuzzerSource})`, {
      useMemoizedFn: (fn: unknown) => fn,
      blockWorkspaceEdit: () => {
        blockCalls++
        return blockCalls > 1
      },
      pageCache: [],
      YakitRoute,
      onInitFuzzer: vi.fn(async () => {}),
      getFuzzerCacheData,
      DefFuzzerTableMaxData: 2000,
      defaultPostTemplate: 'GET / HTTP/1.1\r\n\r\n',
      JSONParseLog: JSON.parse,
      proxyRouteOptions: [],
      comparePointUrl: () => '',
      systemRef: { current: '' },
      getHotPatchCodeInfo,
      openMenuPage,
      yakitNotify: vi.fn(),
      t: (key: string) => key,
    })
    await expect(addFuzzer({})).resolves.toBeUndefined()
    expect(blockCalls).toBe(2)
    expect(getFuzzerCacheData).toHaveBeenCalledOnce()
    expect(getHotPatchCodeInfo).toHaveBeenCalledOnce()
    expect(openMenuPage).not.toHaveBeenCalled()

    const early = execute(`return (${addFuzzerSource})`, {
      useMemoizedFn: (fn: unknown) => fn,
      blockWorkspaceEdit: () => true,
    })
    await expect(early({})).resolves.toBeUndefined()
  })

  it('blocks closing the Web Fuzzer page while busy but still closes other routes', () => {
    const build = (busy: boolean) => {
      const pageCache = [
        { route: YakitRoute.HTTPFuzzer, routeKey: YakitRoute.HTTPFuzzer, menuName: 'wf' },
        { route: 'other-route', routeKey: 'other-route', menuName: 'other' },
      ]
      const spies = {
        setCurrentTabKey: vi.fn(),
        setPageCache: vi.fn(),
        removeSubscribeClose: vi.fn(),
        removePagesDataCacheById: vi.fn(),
        clearDataByRoute: vi.fn(),
        clearFuzzerSequence: vi.fn(),
        resetCompareData: vi.fn(),
      }
      const removeMenuPage = execute(`return (${declaration('removeMenuPage')!.initializer!.getText(source)})`, {
        useMemoizedFn: (fn: unknown) => fn,
        YakitRoute,
        blockWorkspaceEdit: () => busy,
        pageCache,
        isRouteKeyScopedTab: () => false,
        getPageCache: () => pageCache,
        currentTabKey: YakitRoute.HTTPFuzzer,
        routeConvertKey: (route: string) => route,
        ...spies,
      })
      return { removeMenuPage, spies }
    }
    const blocked = build(true)
    blocked.removeMenuPage({ route: YakitRoute.HTTPFuzzer, menuName: 'wf' })
    expect(blocked.spies.setPageCache).not.toHaveBeenCalled()
    expect(blocked.spies.setCurrentTabKey).not.toHaveBeenCalled()
    expect(blocked.spies.clearFuzzerSequence).not.toHaveBeenCalled()
    expect(blocked.spies.clearDataByRoute).not.toHaveBeenCalled()

    blocked.removeMenuPage({ route: 'other-route', menuName: 'other' })
    expect(blocked.spies.setPageCache).toHaveBeenCalledOnce()
    expect(blocked.spies.clearDataByRoute).toHaveBeenCalledExactlyOnceWith('other-route')
    expect(blocked.spies.clearFuzzerSequence).not.toHaveBeenCalled()
  })

  it('blocks Web Fuzzer submenu cache writes while busy but allows other routes', () => {
    const build = (busy: boolean) => {
      const pageCache = [
        { route: YakitRoute.HTTPFuzzer, multipleNode: [] as { id: string }[] },
        { route: 'other-route', multipleNode: [] as { id: string }[] },
      ]
      const setPageCache = vi.fn()
      const onSetPageCache = execute(`return (${declaration('onSetPageCache')!.initializer!.getText(source)})`, {
        useMemoizedFn: (fn: unknown) => fn,
        YakitRoute,
        blockWorkspaceEdit: () => busy,
        pageCache,
        setPageCache,
        setCurrentTabKey: vi.fn(),
        routeConvertKey: (route: string) => route,
      })
      return { onSetPageCache, setPageCache, pageCache }
    }
    const blocked = build(true)
    blocked.onSetPageCache([{ id: 'tab' }], 0)
    expect(blocked.setPageCache).not.toHaveBeenCalled()
    expect(blocked.pageCache[0].multipleNode).toEqual([])

    blocked.onSetPageCache([{ id: 'tab' }], 1)
    expect(blocked.pageCache[1].multipleNode).toEqual([{ id: 'tab' }])
    expect(blocked.setPageCache).toHaveBeenCalledOnce()
  })
})

it('selects the focused group member from the handoff focus and switches to sequence mode', () => {
  const focusEffect = find(
    (node) =>
      ts.isExpressionStatement(node) &&
      ts.isCallExpression(node.expression) &&
      node.expression.expression.getText(source) === 'useEffect' &&
      node.getText(source).includes('sequenceFocus.groupId'),
  )[0].getText(source)
  const run = (options: {
    focus?: { groupId: string; stepId: string } | null
    route?: string
    selectedId?: string
    flatSubPage?: Array<{ id: string; groupId: string }>
  }) => {
    const setSelectSubMenu = vi.fn()
    const setType = vi.fn()
    execute(focusEffect, {
      useEffect: (fn: () => void) => fn(),
      pageItem: { route: options.route ?? YakitRoute.HTTPFuzzer },
      YakitRoute,
      sequenceFocus: options.focus ?? null,
      usePageInfo: {
        getState: () => ({
          pages: new Map([[YakitRoute.HTTPFuzzer, { currentSelectPageId: options.selectedId }]]),
        }),
      },
      flatSubPage: options.flatSubPage ?? [],
      setSelectSubMenu,
      setType,
    })
    return { setSelectSubMenu, setType }
  }

  expect(run({}).setSelectSubMenu).not.toHaveBeenCalled()
  expect(run({ focus: { groupId: 'g', stepId: 's' }, route: 'other' }).setSelectSubMenu).not.toHaveBeenCalled()

  const flatSubPage = [
    { id: 'a', groupId: 'g' },
    { id: 'b', groupId: 'g' },
    { id: 'other-selected', groupId: 'other' },
  ]
  const selected = run({
    focus: { groupId: 'g', stepId: 's' },
    selectedId: 'b',
    flatSubPage,
  })
  expect(selected.setType).toHaveBeenCalledExactlyOnceWith('sequence')
  const updater = selected.setSelectSubMenu.mock.calls[0][0]
  const same = { id: 'b', groupId: 'g' }
  expect(updater(same)).toBe(same)
  expect(updater({ id: 'old', groupId: '0' })).toEqual({ id: 'b', groupId: 'g' })

  const fallback = run({
    focus: { groupId: 'g', stepId: 's' },
    selectedId: 'other-selected',
    flatSubPage,
  })
  expect(fallback.setSelectSubMenu.mock.calls[0][0]({ id: 'old', groupId: '0' })).toEqual({ id: 'a', groupId: 'g' })

  const missing = run({
    focus: { groupId: 'missing', stepId: 's' },
    selectedId: 'a',
    flatSubPage,
  })
  expect(missing.setSelectSubMenu).not.toHaveBeenCalled()
  expect(missing.setType).not.toHaveBeenCalled()
})
