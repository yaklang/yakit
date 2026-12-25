// 开发态渲染端口的唯一解析入口：Vite、start-electron 与主进程必须得到同一个值
const resolveDevPort = (raw, fallback) => {
  const port = Number(raw)
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : fallback
}

const devMainPort = () => resolveDevPort(process.env.YAKIT_DEV_MAIN_PORT, 3000)
const devLinkPort = () => resolveDevPort(process.env.YAKIT_DEV_LINK_PORT, 5173)

module.exports = {
  devLinkPort,
  devMainPort,
}
