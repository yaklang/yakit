const path = require('path')

// esbuild replaces this constant. Source imports remain usable by unit tests.
const bundled = typeof __YAKIT_BUNDLE__ !== 'undefined' && __YAKIT_BUNDLE__
const appRoot = path.resolve(__dirname, bundled ? '../../..' : '../..')
const appRootPath = (...parts) => path.join(appRoot, ...parts)
const appResourcePath = (...parts) => appRootPath('app', ...parts)
const sourceResources = {
  screenshots: ['screenshots', 'lib'],
  vendor: ['handlers', 'libs'],
}
const resourcePath = (group, ...parts) => {
  if (!Object.hasOwn(sourceResources, group)) throw new Error(`Unknown Electron resource group: ${group}`)
  return bundled
    ? path.join(__dirname, '../resources', group, ...parts)
    : path.join(__dirname, ...sourceResources[group], ...parts)
}
const preloadPath = (name) => {
  const sources = { main: 'preload.js', 'engine-link': 'engineLinkPreload.js', screenshots: 'screenshots/preload.js' }
  if (!Object.hasOwn(sources, name)) throw new Error(`Unknown preload: ${name}`)
  return bundled ? path.join(__dirname, '../preload', `${name}.js`) : path.join(__dirname, sources[name])
}

const workerPath = (name) => {
  // 仅允许已登记的 worker 名称，避免调用方把任意路径带入 utilityProcess。
  if (name !== 'report-export') throw new Error(`Unknown worker: ${name}`)
  return bundled ? path.join(__dirname, '../workers/report-export.js') : path.join(__dirname, 'reportExport/worker.js')
}

module.exports = { appRootPath, appResourcePath, resourcePath, preloadPath, workerPath }
