export const randomString = (length: number) => {
  const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
  let result = ''
  for (let i = length; i > 0; --i) result += chars[Math.floor(Math.random() * chars.length)]
  return result
}

export const getRandomInt = (max: number): number => {
  return Math.floor(Math.random() * Math.floor(max))
}

const availableColors = ['magenta', 'error', 'orange', 'warning', 'success', 'cyan', 'blue', 'purple'] as const

export const randomColor = () => {
  return availableColors[getRandomInt(availableColors.length)]
}
