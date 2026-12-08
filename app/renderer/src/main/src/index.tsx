import './utils/shims/urlCanParse'
import '@ant-design/v5-patch-for-react-19'
/** 该样式必须放在APP组件的前面，因为里面有antd样式，放后面会把APP组件内的样式覆盖 */
import 'antd/dist/reset.css'
import './styles/index.css'
import NewApp from './newApp/NewApp'
import { ConfigProvider } from 'antd'
import { YakitAntdProvider } from './theme/antdTheme'
import { NotificationProvider } from './utils/notification'
import { HTML5Backend } from 'react-dnd-html5-backend'
import { DndProvider } from 'react-dnd'
import { createRoot, type Root } from 'react-dom/client'
import './theme/yakit.scss'
import './assets/global.scss'
import './theme/scrollbar.scss'
import './theme/globalClass.scss'
import './theme/componentsTheme/formItemHelp.css'
import { Suspense, lazy, useEffect, useLayoutEffect, useState } from 'react'
const ChildNewApp = lazy(() => import('./newApp/ChildNewApp'))
const MarkdownPdfPrintPage = lazy(() => import('./pages/irifyAiCodeAudit/MarkdownPdfPrint/MarkdownPdfPrintPage'))
import { GetMainColor } from './utils/envfile'
import { useTheme } from './hook/useTheme'
import { applyYakitThemeColors } from './utils/applyYakitThemeColors'
import { registerAppSyncHandlers } from '@/auxWindow/utils/messaging'
import { debugToPrintLogs } from './utils/logCollection'

import { observeReactDevTiming } from './utils/reactDevTiming'

if (import.meta.env.DEV && typeof PerformanceObserver !== 'undefined') {
  const disconnect = observeReactDevTiming()
  import.meta.hot?.dispose(disconnect)
}

// 延迟加载并发流桥接，避免首屏同步拉入 AI-agent 会话机制
import('@/pages/ai-agent/components/ConcurrentStreamCard/concurrentStream/concurrentStreamMainBridge')
  .then(({ setupConcurrentStreamMainBridge }) => setupConcurrentStreamMainBridge())
  .catch((err) => {
    // chunk 失败时全局 unhandledrejection 也会记日志；此处显式 catch，避免启动期控制台噪音
    debugToPrintLogs({
      page: 'index',
      fun: 'setupConcurrentStreamMainBridge',
      content: err,
    })
  })

const getQueryParam = (param) => {
  return new URLSearchParams(window.location.search).get(param)
}

const App = () => {
  useLayoutEffect(() => {
    document.getElementById('initial-loading')?.remove()
  }, [])

  const [windowType, setWindowType] = useState(getQueryParam('window'))

  useEffect(() => {
    const onPopState = () => {
      setWindowType(getQueryParam('window'))
    }

    window.addEventListener('popstate', onPopState)

    // 捕获运行中的JS 语法错误及异常
    const onErrorLog = (event: ErrorEvent) => {
      debugToPrintLogs({
        page: 'index',
        fun: 'addEventListener error',
        content: event,
      })
    }
    window.addEventListener('error', onErrorLog)

    // 捕获运行中的Promise未处理的异常
    const onUnhandledrejectionLog = (event: PromiseRejectionEvent) => {
      debugToPrintLogs({
        page: 'index',
        fun: 'addEventListener unhandledrejection',
        content: event,
      })
    }
    window.addEventListener('unhandledrejection', onUnhandledrejectionLog)
    return () => {
      window.removeEventListener('popstate', onPopState)
      window.removeEventListener('error', onErrorLog)
      window.removeEventListener('unhandledrejection', onUnhandledrejectionLog)
    }
  }, [])

  const { theme } = useTheme()
  useEffect(() => {
    applyYakitThemeColors(theme, GetMainColor(theme))
  }, [theme])

  if (windowType === 'markdown-pdf-print') {
    return <MarkdownPdfPrintPage />
  }
  return windowType === 'child' ? <ChildNewApp /> : <NewApp />
}

// 只在子窗口移除 loading
if (window.location.search.includes('window=child') || window.location.search.includes('window=markdown-pdf-print')) {
  const initialLoading = document.getElementById('initial-loading')
  if (initialLoading) {
    initialLoading.remove()
  }
}

const disposeAppSync = registerAppSyncHandlers()
import.meta.hot?.dispose(disposeAppSync)

// antd 5 静态 Modal.confirm / info / error 不吃 React 树上的 ConfigProvider
ConfigProvider.config({
  holderRender: (node) => <YakitAntdProvider>{node}</YakitAntdProvider>,
})

const rootEl = document.getElementById('root')
// 入口模块热更新时复用 React 根，避免脱离 DOM 的旧组件继续响应全局事件。
const root: Root = import.meta.hot?.data.root ?? createRoot(rootEl ?? document.body)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(
  <DndProvider backend={HTML5Backend}>
    <YakitAntdProvider>
      <NotificationProvider>
        <Suspense fallback={<div>loading...</div>}>
          <App />
        </Suspense>
      </NotificationProvider>
    </YakitAntdProvider>
  </DndProvider>,
)
