import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { readWebFuzzerTabState } from '../../drivers/web-fuzzer.driver.mjs'

export const workspaceWrites = [
  'create_web_fuzzer_tabs',
  'update_web_fuzzer_tab',
  'close_web_fuzzer_tabs',
  'create_web_fuzzer_group',
  'update_web_fuzzer_group',
  'delete_web_fuzzer_group',
  'move_web_fuzzer_tabs',
  'set_web_fuzzer_group_tabs',
  'set_web_fuzzer_sequence',
  'create_web_fuzzer_sequence_draft',
  'add_web_fuzzer_sequence_draft_step',
  'move_web_fuzzer_sequence_draft_step',
  'remove_web_fuzzer_sequence_step',
  'rename_web_fuzzer_sequence_step',
  'clear_web_fuzzer_sequence',
]
const workspaceReads = [
  'get_web_fuzzer_tab',
  'get_web_fuzzer_group',
  'list_web_fuzzer_tabs',
  'list_web_fuzzer_groups',
  'list_web_fuzzer_sequences',
  'get_web_fuzzer_sequence',
  'get_web_fuzzer_workspace',
]
export const requiredTools = [
  ...workspaceReads,
  ...workspaceWrites,
  'http_fuzzer',
  'focus_web_fuzzer_sequence',
  'execute_web_fuzzer_tab',
  'execute_web_fuzzer_sequence',
  'query_web_fuzzer_execution_result',
]

export const createWebFuzzerAcceptance = async (client) => {
  const dir = path.join(process.env.YAKIT_E2E_ARTIFACTS_DIR, 'web-fuzzer-mcp')
  await mkdir(dir, { recursive: true })
  const q = { client, assert, calls: [], cases: [], requests: [], readUI: readWebFuzzerTabState }
  q.persist = () =>
    writeFile(
      path.join(dir, 'acceptance.json'),
      JSON.stringify(
        {
          client: q.client.constructor.name,
          requiredTools,
          calls: q.calls,
          cases: q.cases,
          requests: q.requests,
        },
        null,
        2,
      ),
    )
  // Model the agent's last observation. Never fetch a fresh revision just to make a write pass.
  q.call = async (tool, args = {}, { uiSync = 'synced', omitRevision = false } = {}) => {
    const write = workspaceWrites.includes(tool)
    const focus = tool === 'focus_web_fuzzer_sequence'
    if ((write || focus || tool === 'execute_web_fuzzer_sequence') && !omitRevision) {
      assert.ok(q.revision, 'Read the workspace before editing')
      args = { expectedRevision: q.revision, ...args }
    }
    const entry = { sequence: q.calls.length + 1, tool, arguments: args, startedAt: new Date().toISOString() }
    q.calls.push(entry)
    try {
      entry.result = (await q.client.callTool(tool, args)).value
      if (focus) {
        assert.equal(entry.result.workspaceRevision, q.revision)
        assert.equal(entry.result.persisted, undefined)
        assert.equal(entry.result.uiSync, uiSync)
      }
      if (write) {
        assert.equal(entry.result.persisted, true, tool)
        assert.equal(entry.result.uiSync, uiSync, `${tool} must complete the UI handoff`)
      }
      if (write || workspaceReads.includes(tool)) {
        assert.equal(typeof entry.result.workspaceRevision, 'string', tool)
        assert.ok(entry.result.workspaceRevision, tool)
        q.revision = entry.result.workspaceRevision
      }
      return entry.result
    } catch (error) {
      entry.error = String(error)
      if (error.value) entry.rejection = error.value
      throw error
    }
  }
  q.expectError = async (tool, args, pattern) => {
    let message = ''
    try {
      await q.call(tool, args)
    } catch (error) {
      message = String(error)
    }
    assert.ok(message, `Expected rejection: ${tool}`)
    if (pattern) assert.match(message, pattern)
    return message
  }
  q.waitUI = async (predicate, label) => {
    let latest
    await browser
      .waitUntil(
        async () => {
          latest = await q.readUI()
          return predicate(latest)
        },
        {
          timeout: 20_000,
          interval: 100,
          timeoutMsg: `Web Fuzzer UI: ${label}`,
        },
      )
      .catch((error) => {
        throw new Error(`${label}: ${JSON.stringify(latest)}`, { cause: error })
      })
    return latest
  }
  q.shot = (name) => browser.saveScreenshot(path.join(dir, `${name.replaceAll(/[^a-zA-Z0-9_-]/g, '_')}.png`))
  q.check = async (name, fn) => {
    const entry = { name, firstCall: q.calls.length + 1 }
    q.cases.push(entry)
    try {
      entry.details = await fn()
      entry.status = 'passed'
      return entry.details
    } catch (error) {
      entry.status = 'failed'
      entry.error = String(error.stack || error)
      await q.shot(`failure-${q.cases.length}`)
      throw error
    } finally {
      entry.lastCall = q.calls.length
      entry.ui = await q.readUI()
      await q.persist()
    }
  }
  q.target = http.createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    q.requests.push({ method: req.method, url: req.url, body })
    if (req.url.startsWith('/slow')) await new Promise((resolve) => setTimeout(resolve, 2500))
    res.writeHead(req.url.startsWith('/failure') ? 503 : 200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ qa: 'webfuzzer-local', method: req.method, path: req.url, body }))
  })
  await new Promise((resolve) => q.target.listen(0, '127.0.0.1', resolve))
  q.request = (url = '/status') =>
    `GET ${url} HTTP/1.1\r\nHost: 127.0.0.1:${q.target.address().port}\r\nConnection: close\r\n\r\n`
  q.close = async () => {
    q.target.closeAllConnections()
    await new Promise((resolve) => q.target.close(resolve))
    await q.persist()
  }
  return q
}
