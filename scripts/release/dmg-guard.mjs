#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dmgBuildTimeoutSeconds } from './dmg.mjs'

// dmg-builder invokes CUSTOM_DMGBUILD_PATH inside withToolsetLock. Only count
// time spent in this job's dmgbuild, never time queued behind another job.
const tool = process.env.YAK_DMGBUILD_TOOL
const budget = dmgBuildTimeoutSeconds()
if (!isAbsolute(tool || '') || realpathSync(tool) === realpathSync(fileURLToPath(import.meta.url))) {
  throw new Error('[DMG] Invalid dmgbuild executable')
}

const start = Date.now()
const child = spawn(tool, process.argv.slice(2), { detached: true, stdio: 'inherit' })
let stopping = false
let spawnFailed = false
let grace
function signalGroup(signal) {
  if (!(child.pid > 1)) return false
  try {
    process.kill(-child.pid, signal)
    return true
  } catch (error) {
    if (error.code !== 'ESRCH') throw error
    return false
  }
}
function stop(code, reason) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  console.error('[DMG] ' + reason + ' after ' + Math.round((Date.now() - start) / 1000) + 's')
  // dmgbuild can exit first while its hdiutil process is still alive.
  if (signalGroup('SIGTERM')) grace = setTimeout(() => signalGroup('SIGKILL'), 3000)
}
const deadline = setTimeout(() => stop(124, 'dmgbuild exceeded its time limit'), budget * 1000)
const parent = process.ppid
const watch = setInterval(() => {
  if (process.ppid !== parent || process.ppid === 1) stop(143, 'parent exited')
}, 1000)
function clearTimers() {
  clearTimeout(deadline)
  clearInterval(watch)
}
// Repeated cancellation must not interrupt the process group's SIGKILL grace period.
process.on('SIGTERM', () => stop(143, 'cancelled'))
process.on('SIGINT', () => stop(130, 'interrupted'))
child.once('error', (error) => {
  spawnFailed = true
  clearTimers()
  console.error('[DMG] Cannot start dmgbuild', error.code)
  process.exitCode = 1
})
child.once('close', (code) => {
  clearTimers()
  if (stopping && !signalGroup(0)) clearTimeout(grace)
  if (!stopping && !spawnFailed) process.exitCode = code ?? 1
})
