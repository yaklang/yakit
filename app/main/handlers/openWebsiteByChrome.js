const electronFull = require('electron')
const { ipcMain, shell } = electronFull
const { assertTrustedAppSender, normalizeHttpUrl, validateOpenPath } = require('../security')

const { listDirectoryTargets, openCodingDirectory } = require('../openCodingDirectory')

module.exports = (win, getClient) => {
  ipcMain.handle('list-coding-directory-targets', (event) => {
    assertTrustedAppSender(event, 'list-coding-directory-targets')
    return listDirectoryTargets()
  })
  ipcMain.handle('open-coding-directory', (event, id, path) => {
    assertTrustedAppSender(event, 'open-coding-directory')
    return openCodingDirectory(id, path)
  })

  ipcMain.handle('shell-open-external', async (e, url) => {
    assertTrustedAppSender(e, 'shell-open-external')
    await shell.openExternal(normalizeHttpUrl(url))
  })

  ipcMain.handle('shell-open-abs-file', async (e, file) => {
    assertTrustedAppSender(e, 'shell-open-abs-file')
    return shell.openPath(validateOpenPath(file))
  })
}
