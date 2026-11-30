const builder = require('builder-util')

const compressWithProgress = async (file, args, options) => {
  const { execa } = await import('execa')
  const env = options?.env ?? (process.platform === 'win32' ? process.env : builder.stripSensitiveEnvVars(process.env))
  const child = execa(file, args, { ...options, env, extendEnv: false, stderr: 'inherit' })
  const render = (percent) => {
    const filled = Math.floor(percent / 5)
    process.stdout.write(`\r  NSIS 压缩 [${'='.repeat(filled)}${' '.repeat(20 - filled)}] ${percent}%`)
  }

  render(0)
  // 7-Zip starts each update at the beginning of a line or after backspacing.
  let partial = '\n'
  child.stdout.on('data', (chunk) => {
    const output = partial + chunk
    for (const match of output.matchAll(/[\b\r\n][ \t]*(\d{1,3})%/g)) {
      const percent = Number(match[1])
      if (percent < 100) render(percent)
    }
    // Keep a possible update prefix when the percentage spans two chunks.
    partial = /[\b\r\n][ \t]*\d{0,3}$/.exec(output)?.[0] ?? ''
  })
  try {
    const result = await child
    render(100)
    return result.stdout
  } finally {
    process.stdout.write('\n')
  }
}

let installed = false
module.exports = ({ targetPresentableName }) => {
  if (installed || !process.stdout.isTTY || targetPresentableName !== 'nsis') return

  // electron-builder 26.15.3 disables 7-Zip progress with -bd and buffers exec output.
  // Keep its archive arguments and limit live output to the NSIS application payload.
  const exec = builder.exec
  builder.exec = (file, args, options, ...rest) => {
    if (args?.[0] === 'a' && args.includes('-bd') && args.some((arg) => arg.endsWith('.nsis.7z'))) {
      return compressWithProgress(
        file,
        args.flatMap((arg) => (arg === '-bd' ? ['-bsp1', '-bso0'] : [arg])),
        options,
      )
    }
    return exec(file, args, options, ...rest)
  }
  installed = true
}
