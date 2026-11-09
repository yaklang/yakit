const {
  app,
  BrowserWindow,
  dialog,
  nativeImage,
  globalShortcut,
  ipcMain,
  protocol,
  Menu,
  crashReporter,
  powerMonitor,
} = require('electron')
const isDev = require('electron-is-dev')
const path = require('path')
const process = require('process')
const { filePathFromAtomUrl } = require('./atomFileUrl')
const { configureE2EEnvironment } = require('./e2eEnvironment')

// This must run before localCache/filePath are loaded: both can resolve and
// create files below Electron's userData directory during module startup.
const e2eEnvironment = configureE2EEnvironment(app)

const { bindOsNotificationRuntime } = require('./utils/osNotification')
bindOsNotificationRuntime()

const { appResourcePath, preloadPath } = require('./runtimePaths')
const { devLinkPort, devMainPort } = require('./devPorts')
const { registerIPC, registerNewIPC } = require('./ipc')
const {
  initExtraLocalCache,
  getExtraLocalCacheValue,
  initLocalCache,
  setCloeseExtraLocalCache,
  setLocalCache,
} = require('./localCache')
const { asyncKillDynamicControl } = require('./handlers/dynamicControlFun')
const { getWindowStatePath, getConfig } = require('./filePath')
const Screenshots = require('./screenshots')
const windowStateKeeper = require('electron-window-state')
const { MenuTemplate } = require('./menu')
const {
  getAllLogHandles,
  closeAllLogHandles,
  initAllLogFolders,
  printLogOutputFile,
  flushAllLogs,
  getCurrentLogFiles,
} = require('./logFile')
const { createRendererDiagnostics, settleWithin } = require('./rendererDiagnostics')
const { createRendererRecovery, sendToWindow } = require('./rendererRecovery')
const { UsageActivityManager } = require('./usageActivity')

const BLOCKED_CHROMIUM_DEBUG_SWITCHES = ['remote-debugging-port', 'remote-debugging-address', 'remote-debugging-pipe']
const BLOCKED_NODE_DEBUG_ARG_PREFIXES = ['--inspect', '--inspect-brk', '--inspect-port']
const MITM_DEBUG_HOOKS_ARGUMENT = '--yakit-mitm-debug-hooks=1'
const mitmDebugHooksEnabled = !app.isPackaged && (isDev || e2eEnvironment.enabled)

const getForbiddenStartupDebugFlags = () => {
  const detected = []

  BLOCKED_CHROMIUM_DEBUG_SWITCHES.forEach((theSwitch) => {
    if (!app.commandLine.hasSwitch(theSwitch)) {
      return
    }

    const value = app.commandLine.getSwitchValue(theSwitch)
    detected.push(value ? `--${theSwitch}=${value}` : `--${theSwitch}`)
  })
  ;[...process.execArgv, ...process.argv].forEach((arg) => {
    if (typeof arg !== 'string') {
      return
    }

    if (
      BLOCKED_NODE_DEBUG_ARG_PREFIXES.some((prefix) => {
        return arg === prefix || arg.startsWith(`${prefix}=`)
      })
    ) {
      detected.push(arg)
    }
  })

  return [...new Set(detected)]
}

const removeForbiddenChromiumDebugSwitches = () => {
  BLOCKED_CHROMIUM_DEBUG_SWITCHES.forEach((theSwitch) => {
    try {
      app.commandLine.removeSwitch(theSwitch)
    } catch (error) {}
  })
}

const forbiddenStartupDebugFlags = app.isPackaged ? getForbiddenStartupDebugFlags() : []
const shouldAbortStartupForDebugFlags = app.isPackaged && forbiddenStartupDebugFlags.length > 0

if (shouldAbortStartupForDebugFlags) {
  removeForbiddenChromiumDebugSwitches()
  const blockedMessage =
    `[Main] blocked packaged startup due to forbidden debug flags: ` + `${forbiddenStartupDebugFlags.join(', ')}`

  console.error(blockedMessage)
  try {
    printLogOutputFile(blockedMessage)
  } catch (error) {}

  app.once('ready', () => {
    try {
      dialog.showErrorBox('Unsupported startup parameters', 'Yakit rejected forbidden debug startup flags.')
    } catch (error) {}
    app.exit(1)
  })
}

/** 获取缓存数据-软件是否需要展示关闭二次确认弹框 */
const UICloseFlag = 'windows-close-flag'

// Without this switch Chromium returns coarse, barely-updating performance.memory values, which
// would feed the renderer-diagnostics heap sampler with another constant fake reading.
if (!shouldAbortStartupForDebugFlags && !app.commandLine.hasSwitch('enable-precise-memory-info')) {
  app.commandLine.appendSwitch('enable-precise-memory-info')
}

/**
 * 诊断收集在除 debug-flag 阻止启动之外的所有环境都启用，方便导出日志、事件和 dump。
 * 恢复对话框在打包生产环境、E2E 测试和开发环境下都会启用。
 * 为避免开发环境因 Vite 编译慢或启动/重连时项目数据加载慢被误判，开发环境下“恢复超时”
 *（窗口 20 秒内未就绪）不弹窗，仅记录事件；渲染进程崩溃、窗口无响应、主框架加载失败
 * 仍会弹出恢复对话框。开发者也可通过快捷键或菜单手动调出恢复对话框。
 * */
const rendererDiagnostics = shouldAbortStartupForDebugFlags
  ? null
  : createRendererDiagnostics({
      app,
      crashReporter,
      writeLog: (message) => {
        printLogOutputFile(message)
      },
      flushLogs: flushAllLogs,
      getLogFiles: getCurrentLogFiles,
    })
const rendererRecovery = shouldAbortStartupForDebugFlags
  ? null
  : createRendererRecovery({
      dialog,
      diagnostics: rendererDiagnostics,
      silentTimeout: !app.isPackaged && !e2eEnvironment.enabled,
      getLanguage: () => getConfig().softLange,
      reload: (target, ignoreCache) => {
        clearRenderMap(target)
        if (target === win && mainParked) {
          mainParked = false
          loadMainWindow()
        } else if (ignoreCache) target.webContents.reloadIgnoringCache()
        else target.webContents.reload()
      },
      backToConnection: () => reloadApplication(false, true),
      exit: exitAfterRendererFailure,
      onGone: (target) => {
        clearRenderMap(target)
        setLocalCache('render-crash-screen', true)
        require('./handlers/logger').saveLogs()
      },
    })

async function exitAfterRendererFailure() {
  rendererRecovery?.stop()
  rendererDiagnostics?.stop()
  // Even a failed disk or an unresponsive renderer must not trap the user in the application.
  await settleWithin(closeAllLogHandles)
  app.exit(0)
}

/** 窗口对象 */
let win = null
let engineLinkWin = null
let mainParked = false
let usageActivity = null

process.on('uncaughtException', (error) => {
  try {
    printLogOutputFile(`[Main] index / uncaughtException => ${error?.message || JSON.stringify(error)}`)
  } catch (error) {}
})

// 性能优化：https://juejin.cn/post/6844904029231775758

// ======= 全局标志（每个窗口保证只注册一次） =======
let ipcRegistered = false

/**
 * ---------------- 创建 yakitEngineLink 窗口 ----------------
 */
let readyEngineLinkShow = false
function createEngineLinkWindow() {
  const state = windowStateKeeper({
    defaultWidth: 900,
    defaultHeight: 600,
    path: getWindowStatePath(),
    file: 'link-window-state.json',
  })
  const hasPos = Number.isFinite(state.x) && Number.isFinite(state.y)

  engineLinkWin = new BrowserWindow({
    x: hasPos ? state.x : undefined,
    y: hasPos ? state.y : undefined,
    width: 900,
    height: 600,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    autoHideMenuBar: true,
    resizable: false,
    webPreferences: {
      preload: preloadPath('engine-link'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
    titleBarStyle: 'hidden',
    show: true,
    skipTaskbar: false,
    fullscreenable: false,
    maximizable: false,
  })

  rendererRecovery.attach(engineLinkWin, 'engineLinkWin')

  if (!hasPos) engineLinkWin.center()
  if (isDev) engineLinkWin.loadURL(`http://127.0.0.1:${devLinkPort()}/engine-link.html`)
  else engineLinkWin.loadFile(appResourcePath('renderer', 'pages', 'link', 'engine-link.html'))

  engineLinkWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (isDev && process.env.YAKIT_E2E !== '1') engineLinkWin.webContents.openDevTools({ mode: 'detach' })

  engineLinkWin.setMenu(null)
  engineLinkWin.setMenuBarVisibility(false)
  if (process.platform === 'darwin') engineLinkWin.setWindowButtonVisibility(false)

  engineLinkWin.webContents.on('will-navigate', (e) => e.preventDefault())

  engineLinkWin.on('show', () => {
    printLogOutputFile(`[engineLinkWin] show event triggered`)
    state.manage(engineLinkWin)
  })

  engineLinkWin.once('ready-to-show', () => {
    readyEngineLinkShow = true
    printLogOutputFile(
      `[engineLinkWin] ready-to-show, isVisible: ${engineLinkWin.isVisible()}, isDestroyed: ${engineLinkWin.isDestroyed()}`,
    )
  })

  engineLinkWin.webContents.on('did-finish-load', () => {
    printLogOutputFile(`[engineLinkWin] did-finish-load, URL: ${engineLinkWin.webContents.getURL()}`)
  })

  engineLinkWin.webContents.on('did-frame-finish-load', (event, isMainFrame) => {
    if (isMainFrame) {
      printLogOutputFile(
        `[engineLinkWin] main frame finished load, isLoadingMainFrame: ${engineLinkWin.webContents.isLoadingMainFrame()}`,
      )
    }
  })

  engineLinkWin.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    printLogOutputFile(`[engineLinkWin] did-fail-load: ${errorCode} - ${errorDescription}, URL: ${validatedURL}`)
  })

  engineLinkWin.webContents.on('did-stop-loading', () => {
    printLogOutputFile('[engineLinkWin] did-stop-loading')
  })

  engineLinkWin.on('close', (e) => {
    state.saveState(engineLinkWin)
    // WDIO owns the isolated Electron process lifecycle. Let its teardown
    // close the window directly instead of opening the user-facing dialog.
    if (e2eEnvironment.enabled) return
    if (rendererRecovery.handleClose(engineLinkWin, e)) return

    e.preventDefault()
    if (engineLinkWin.isVisible()) {
      sendToWindow(engineLinkWin, 'close-engineLinkWin-renderer')
    }
  })

  engineLinkWin.on('closed', () => {
    engineLinkWin = null
  })
}

/**
 * ---------------- 创建主窗口 ----------------
 */
let readyWinShow = false
function loadMainWindow() {
  if (isDev) void win.loadURL(`http://127.0.0.1:${devMainPort()}`).catch(() => {})
  else void win.loadFile(appResourcePath('renderer', 'pages', 'main', 'index.html')).catch(() => {})
}

function createWindow() {
  const minWidth = 900
  const minHeight = 650
  const defaultWidth = 1400
  const defaultHeight = 880
  const state = windowStateKeeper({
    defaultWidth: defaultWidth,
    defaultHeight: defaultHeight,
    path: getWindowStatePath(),
    file: 'yakit-window-state.json',
  })
  const width = Math.max(state.width ?? defaultWidth, minWidth)
  const height = Math.max(state.height ?? defaultHeight, minHeight)

  win = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: width,
    height: height,
    minWidth: minWidth,
    minHeight: minHeight,
    frame: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath('main'),
      additionalArguments: mitmDebugHooksEnabled ? [MITM_DEBUG_HOOKS_ARGUMENT] : [],
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: true,
      backgroundThrottling: false,
    },
    titleBarStyle: 'hidden',
    show: false,
    skipTaskbar: true,
  })
  usageActivity?.registerWindow(win)

  rendererRecovery.attach(win, 'mainWin')

  loadMainWindow()

  if (isDev && process.env.YAKIT_E2E !== '1') win.webContents.openDevTools({ mode: 'detach' })

  win.setMenu(null)
  win.setMenuBarVisibility(false)
  if (process.platform === 'darwin') win.setWindowButtonVisibility(false)

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())

  win.on('show', () => {
    printLogOutputFile(`[mainWin] show event triggered`)
    state.manage(win)
  })

  win.once('ready-to-show', () => {
    readyWinShow = true
    printLogOutputFile(`[mainWin] ready-to-show, isVisible: ${win.isVisible()}, isDestroyed: ${win.isDestroyed()}`)
  })

  // F5 / reload 时清掉 ready 标记，避免刷新过程中误发，并让 markRenderOk 重新走一遍
  win.webContents.on('did-start-loading', () => {
    clearRenderMap(win)
  })

  win.webContents.on('did-finish-load', () => {
    printLogOutputFile(`[mainWin] did-finish-load, URL: ${win.webContents.getURL()}`)
  })

  win.webContents.on('did-frame-finish-load', (event, isMainFrame) => {
    if (isMainFrame) {
      printLogOutputFile(
        `[mainWin] main frame finished load, isLoadingMainFrame: ${win.webContents.isLoadingMainFrame()}`,
      )
    }
  })

  win.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    printLogOutputFile(`[mainWin] did-fail-load: ${errorCode} - ${errorDescription}, URL: ${validatedURL}`)
  })

  win.webContents.on('did-stop-loading', () => {
    printLogOutputFile(`[mainWin] did-stop-loading`)
  })

  win.on('close', (e) => {
    const bounds = win.getBounds()
    if (bounds.width >= minWidth && bounds.height >= minHeight) {
      state.saveState(win)
    }
    // Test runs use a disposable profile and are terminated by the runner.
    // Product startup and close confirmation remain unchanged outside E2E.
    if (e2eEnvironment.enabled) return
    if (rendererRecovery.handleClose(win, e)) return

    e.preventDefault()
    if (win.isVisible()) {
      sendToWindow(win, 'close-windows-renderer')
    }
  })

  win.on('minimize', () => {
    sendToWindow(win, 'refresh-token')
    sendToWindow(win, 'minimize-windows-renderer')
  })

  win.on('maximize', () => {
    sendToWindow(win, 'refresh-token')
  })

  win.on('closed', () => {
    win = null
  })
}

/**
 * ---------------- 通用方法 ----------------
 */
// 窗口render准备好再发送数据
const renderMap = new Map()
const messageQueue = new Map()
// 缓存最近一次 engineLinkWin 推送过来的引擎 credential，供主窗口 F5 刷新后重推，避免白屏
let lastEngineLinkCredential = null
function safeSend(targetWin, channel, data) {
  if (!targetWin || targetWin.isDestroyed()) return

  const id = targetWin.id
  if (!renderMap.get(id)) {
    if (!messageQueue.has(id)) {
      messageQueue.set(id, [])
    }
    messageQueue.get(id).push({ channel, data })
    return
  }
  sendToWindow(targetWin, channel, data)
}
// render真正渲染出来
function markRenderOk(curWin) {
  const id = curWin.id

  renderMap.set(id, true)

  const queue = messageQueue.get(id) || []

  queue.forEach(({ channel, data }) => {
    sendToWindow(curWin, channel, data)
  })
  messageQueue.delete(id)
}
// 关闭、reload清理渲染map
function clearRenderMap(targetWin) {
  if (!targetWin) return
  renderMap.delete(targetWin.id)
  messageQueue.delete(targetWin.id)
}
// 窗口隐藏
function winHide(targetWin) {
  if (targetWin && !targetWin.isDestroyed()) {
    targetWin.hide()
    targetWin.setSkipTaskbar(true)
  }
}
// 窗口显示
function winShow(targetWin, readyShow) {
  if (targetWin && !targetWin.isDestroyed()) {
    let shown = false
    const show = () => {
      if (shown) return
      shown = true
      targetWin.show()
      targetWin.focus()
      targetWin.setSkipTaskbar(false)
    }
    // 确保窗口已经加载完成
    if (targetWin.webContents.isLoading()) {
      printLogOutputFile(`winShow Loading...`)
      if (readyShow) {
        printLogOutputFile(`winShow ready ok`)
        show()
      } else {
        targetWin.webContents.once('did-finish-load', () => {
          show()
        })
      }
    } else {
      printLogOutputFile(`winShow Loading ok`)
      show()
    }
  }
}
// 获取当前窗口
function getActiveWindow() {
  // 优先：当前聚焦窗口
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && !focused.isDestroyed()) {
    return focused
  }

  // 次优：可见窗口
  if (engineLinkWin?.isVisible()) return engineLinkWin
  if (win?.isVisible()) return win

  return null
}

// Returning to the connection flow is also available from the native recovery dialog.
function reloadApplication(ignoreCache = false, parkMain = false) {
  lastEngineLinkCredential = null
  winHide(win)
  for (const target of [win, engineLinkWin]) {
    if (!target || target.isDestroyed()) continue
    if (parkMain && target === win) {
      mainParked = true
      clearRenderMap(win)
      rendererRecovery.park(win)
    } else rendererRecovery.recover(target, ignoreCache)
  }
  winShow(engineLinkWin, readyEngineLinkShow)
}

/**
 * ---------------- 注册 IPC，只执行一次 ----------------
 */
function registerGlobalIPC() {
  if (ipcRegistered) return
  ipcRegistered = true

  // ------------------- 刷新相关 -------------------
  /** 刷新缓存 */
  ipcMain.handle('trigger-reload', () => reloadApplication())
  /** 强制清空刷新缓存 */
  ipcMain.handle('trigger-reload-cache', () => reloadApplication(true))

  /** 设置主窗口缩放比例(类原生应用缩放) */
  ipcMain.handle('set-main-window-zoom-factor', (_e, factor) => {
    const nextFactor = Number(factor)
    if (!Number.isFinite(nextFactor)) return
    const normalizeFactor = Math.min(2, Math.max(0.5, nextFactor))
    win?.webContents?.setZoomFactor(normalizeFactor)
  })

  // ------------------- render已准备好 -------------------
  ipcMain.on('engine-win-render-ok', (event) => {
    if (
      event.sender !== engineLinkWin?.webContents ||
      event.senderFrame !== engineLinkWin.webContents.mainFrame ||
      engineLinkWin.webContents.isCrashed()
    )
      return
    markRenderOk(engineLinkWin)
    rendererRecovery.markReady(engineLinkWin)
  })
  ipcMain.on('main-win-uilayout-render-ok', (event) => {
    if (
      event.sender !== win?.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      win.webContents.isCrashed() ||
      mainParked
    )
      return
    // 队列里已有 credential 时只冲刷，避免与首次入队重复推送
    const hadPending = (messageQueue.get(win.id) || []).some((m) => m.channel === 'from-engineLinkWin')
    markRenderOk(win)
    // F5 后队列为空但仍有缓存时重推，避免白屏
    if (lastEngineLinkCredential && !hadPending) {
      safeSend(win, 'from-engineLinkWin', lastEngineLinkCredential)
    }
    rendererRecovery.markReady(win)
  })

  // ------------------- 窗口发送数据操作 -------------------
  // engineLink 完成操作
  ipcMain.handle('engineLinkWin-done', async (event, data) => {
    // 缓存 credential，供主窗口 F5 刷新后重推
    lastEngineLinkCredential = data
    if (mainParked) rendererRecovery.recover(win)
    winHide(engineLinkWin)
    winShow(win, readyWinShow)
    safeSend(win, 'from-engineLinkWin', data)
  })

  // win 完成操作
  ipcMain.handle('yakitMainWin-done', async (event, data) => {
    // 回到 engineLink 流程，清空缓存，避免主窗误用旧 credential
    lastEngineLinkCredential = null
    winHide(win)
    winShow(engineLinkWin, readyEngineLinkShow)
    safeSend(engineLinkWin, 'from-win', data)
  })

  // win 远程控制通知 engineLink 更新 认证信息
  ipcMain.handle('updateCredential', async (event, data) => {
    // 同步缓存，保证 F5 重推的是最新 credential
    if (data) lastEngineLinkCredential = data
    safeSend(engineLinkWin, 'from-win-updateCredential', data)
  })

  // ------------------- 软件重启逻辑 -------------------
  ipcMain.handle('relaunch', async () => {
    lastEngineLinkCredential = null
    clearRenderMap(engineLinkWin)
    clearRenderMap(win)
    rendererRecovery.stop()
    rendererDiagnostics.stop()
    await settleWithin(closeAllLogHandles)
    app.relaunch()
    app.exit(0)
  })

  // ------------------- 软件退出逻辑 -------------------
  let exitScheduled = false
  ipcMain.handle('app-exit', async (e, params) => {
    if (exitScheduled) return
    const { showCloseMessageBox, isIRify, isMemfit } = params
    const parentWindow = getActiveWindow()

    const exitCleanupOperation = () => {
      if (exitScheduled) return
      exitScheduled = true
      // Linux 原生确认框返回时仍可能处在 X11 激活回调中。
      // 将整个窗口清理移到稍后的任务，避免同步销毁原生窗口宿主。
      setTimeout(finishExit, process.platform === 'linux' ? 100 : 0)
    }
    const finishExit = async () => {
      clearRenderMap(engineLinkWin)
      clearRenderMap(win)
      rendererRecovery.stop()
      rendererDiagnostics.stop()
      await settleWithin(closeAllLogHandles)
      app.exit()
    }
    if (
      !e2eEnvironment.enabled &&
      getExtraLocalCacheValue(UICloseFlag) !== false &&
      showCloseMessageBox &&
      parentWindow
    ) {
      const showIcon = isIRify
        ? '../assets/irify-close.png'
        : isMemfit
          ? '../assets/memfit-close.png'
          : '../assets/yakit-close.png'

      dialog
        .showMessageBox(parentWindow, {
          icon: nativeImage.createFromPath(appResourcePath('assets', path.basename(showIcon))),
          type: 'none',
          title: '提示',
          defaultId: 0,
          cancelId: 3,
          message: '确定要关闭吗？',
          buttons: ['最小化', '直接退出'],
          checkboxLabel: '不再展示关闭二次确认？',
          checkboxChecked: false,
          noLink: true,
        })
        .then(async (res) => {
          await setCloeseExtraLocalCache(UICloseFlag, !res.checkboxChecked)
          await asyncKillDynamicControl()
          if (res.response === 0) {
            e.preventDefault()
            engineLinkWin?.minimize()
            win?.minimize()
          } else if (res.response === 1) {
            await exitCleanupOperation()
          } else {
            e.preventDefault()
          }
        })
    } else {
      await asyncKillDynamicControl()
      await exitCleanupOperation()
    }
  })

  // ------------------- 窗口通信注册 -------------------
  try {
    registerNewIPC(engineLinkWin, 'EngineLink:')
    printLogOutputFile('[engineLinkWin] registerNewIPC completed')
  } catch (err) {
    printLogOutputFile(`[engineLinkWin] registerNewIPC error: ${err}}`)
  }
  try {
    registerIPC(win)
    const auxWindowHandler = require('./handlers/auxWindowManager/index')
    auxWindowHandler.configureBroadcast({ engineLinkWin, safeSend })
    printLogOutputFile('[Main] registerIPC completed')
  } catch (err) {
    printLogOutputFile(`[Main] registerIPC error: ${err}}`)
  }
}

/**
 * set software menu
 */
if (rendererRecovery) {
  const labels = rendererRecovery.labels()
  MenuTemplate.find((item) => item.label === 'View').submenu.unshift(
    {
      label: labels.title,
      accelerator: 'CommandOrControl+Alt+R',
      click: () => rendererRecovery.request(getActiveWindow()),
    },
    {
      label: labels.export,
      click: async () => {
        const target = getActiveWindow()
        if (!target) return
        try {
          await rendererRecovery.exportDiagnostics(target)
        } catch (error) {
          rendererDiagnostics.record('diagnostics-export-failed', { error: String(error?.message || error) }, target)
          dialog.showErrorBox(labels.title, labels.exportError)
        }
      },
    },
    { type: 'separator' },
  )
}
const menu = Menu.buildFromTemplate(MenuTemplate)
Menu.setApplicationMenu(menu)

function handleAtomProtocolRequest(request, callback) {
  try {
    callback(filePathFromAtomUrl(request.url))
  } catch (error) {
    console.error('Failed to resolve atom URL:', request.url, error)
    callback({ error: -2 })
  }
}

/**
 * ---------------- App Ready ----------------
 */
if (!shouldAbortStartupForDebugFlags) {
  app.whenReady().then(async () => {
    /**
     * init-log-folders:
     * 存在则检查文件数量是否超过10个，超过则只保留最近10个文件
     * 不存在则新建文件夹
     */
    initAllLogFolders()

    /** 获取缓存数据并储存于软件内 */
    initLocalCache()

    void getAllLogHandles()

    /** 获取扩展缓存数据并储存于软件内(是否弹出关闭二次确认弹窗) */
    initExtraLocalCache()

    // 截图功能注册
    if (['darwin', 'win32'].includes(process.platform)) {
      const screenshots = new Screenshots({ singleWindow: true })
      ipcMain.handle('activate-screenshot', () => {
        screenshots.startCapture()
        globalShortcut.register('esc', () => {
          screenshots.endCapture()
          globalShortcut.unregister('esc')
        })
      })
      globalShortcut.register('Control+Shift+q', () => {
        screenshots.endCapture()
        globalShortcut.unregister('esc')
      })

      screenshots.on('copied', () => globalShortcut.unregister('esc'))
      screenshots.on('cancel', () => {
        globalShortcut.unregister('esc')
      })
    }

    protocol.registerFileProtocol('atom', handleAtomProtocolRequest)

    void rendererDiagnostics.start().catch((error) => {
      printLogOutputFile(`[renderer-diagnostics] startup failed: ${error?.message || error}`)
    })

    // Windows/Linux hide the application menu. Keep the rescue shortcut active only while this app is focused.
    if (process.platform !== 'darwin') {
      app.on('browser-window-focus', () => {
        globalShortcut.register('CommandOrControl+Alt+R', () => rendererRecovery.request(getActiveWindow()))
      })
      app.on('browser-window-blur', () => globalShortcut.unregister('CommandOrControl+Alt+R'))
    }

    usageActivity = new UsageActivityManager({ ipcMain, powerMonitor })
    require('./handlers/auxWindowManager/index').configureUsageActivity(usageActivity)
    require('./handlers/openNewChildWindow/index').configureUsageActivity(usageActivity)

    createEngineLinkWindow()
    createWindow()

    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) {
        createEngineLinkWindow()
      }
    })

    // IPC
    try {
      registerGlobalIPC()
    } catch (error) {}
  })
}

app.on('child-process-gone', (_event, details) => {
  if (details.reason !== 'clean-exit') rendererDiagnostics?.record('child-process-gone', details)
})

// Native Quit must work even when the renderer cannot acknowledge a close IPC.
app.on('before-quit', (event) => {
  if ([win, engineLinkWin].some((target) => rendererRecovery?.isUnhealthy(target))) {
    event.preventDefault()
    void exitAfterRendererFailure()
  }
})

app.on('will-quit', () => {
  usageActivity?.dispose()
  usageActivity = null
})

/**
 * ---------------- 全局退出逻辑 ----------------
 */
// 这个退出压根执行不到 win.on("close") 阻止了默认行为
app.on('window-all-closed', () => {
  app.quit()
})
