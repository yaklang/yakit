import assert from 'node:assert/strict'
import {
  confirmStartupWorkspace,
  completeShellHandoff,
  enterDefaultProjectThroughUI,
  waitForMainWindow,
  waitForShellWindows,
} from '../../drivers/application.driver.mjs'
import {
  startMCPServerThroughYakit,
  stopMCPServerThroughYakit,
  StreamableMCPClient,
  InspectorMCPClient,
} from '../../drivers/mcp.driver.mjs'
import { createWebFuzzerAcceptanceUI } from '../../drivers/web-fuzzer-acceptance.driver.mjs'
import { createWebFuzzerAcceptance, requiredTools, workspaceWrites } from '../../fixtures/mcp/web-fuzzer-acceptance.mjs'
import creation from '../../fixtures/mcp/workspace-create.mjs'
import mutation from '../../fixtures/mcp/workspace-mutate.mjs'
import queries from '../../fixtures/mcp/workspace-query.mjs'
import execution from '../../fixtures/mcp/workspace-execution.mjs'
import regressions, { verifyManualPersistence } from '../../fixtures/mcp/workspace-regressions.mjs'
import { verifyFreshProjectImport } from '../../drivers/web-fuzzer-project.driver.mjs'
import { verifyEngineExecution } from '../../fixtures/mcp/engine-execution.mjs'
import { verifySequenceDrafts } from '../../fixtures/mcp/sequence-drafts.mjs'
import { verifySequenceUI } from '../../fixtures/mcp/sequence-ui.mjs'
import { verifyWorkspaceHandoff } from '../../fixtures/mcp/workspace-handoff.mjs'

async function readToolGuide(client, init) {
  assert.ok(init.capabilities.resources)
  assert.match(init.instructions, /resources\/list/)
  assert.match(init.instructions, /resources\/read/)
  assert.doesNotMatch(init.instructions, /Web Fuzzer|web_fuzzer/)
  const { resources } = await client.request('resources/list', {})
  const guide = resources.find(({ uri }) => uri === 'yaklang://docs/toolsets/web_fuzzer.md')
  assert.equal(guide?.mimeType, 'text/markdown')
  const { contents } = await client.request('resources/read', { uri: guide.uri })
  assert.equal(contents[0].uri, guide.uri)
  assert.equal(contents[0].mimeType, guide.mimeType)
  const text = contents[0].text
  assert.match(text, /edit_web_fuzzer_sequence_draft/)
  assert.match(text, /action=add/)
  assert.match(text, /action=move/)
  assert.match(text, /structureStatus/)
  assert.match(text, /nextAfterResponseId/)
  return text
}

describe('Web Fuzzer MCP and live Electron acceptance', function () {
  // Inspector starts an external process per call; the mutation matrix may
  // contain dozens of calls, especially on CI or under Rosetta.
  this.timeout(15 * 60_000)
  let server, client, q, u
  const connectMCP = async () => {
    server = await startMCPServerThroughYakit()
    const inspector = process.env.YAKIT_E2E_MCP_INSPECTOR_CLI
    client = inspector ? new InspectorMCPClient(server.endpoint, inspector) : new StreamableMCPClient(server.endpoint)
    const init = await client.initialize()
    // Inspector owns its handshake and only exposes tools/list.
    if (!inspector) {
      const guide = await readToolGuide(client, init)
      assert.match(guide, /Web Fuzzer \(interactive\)/)
      assert.match(guide, /Standalone HTTP[\s\S]*http_fuzzer/)
      assert.match(guide, /Saved workspace/)
      assert.match(guide, /query_web_fuzzer_execution_result/)
    }
  }
  before(async () => {
    if (process.env.YAKIT_E2E_ENGINE_FIXTURE !== 'external') throw new Error('Run with --with-yak-engine')
    await waitForShellWindows()
    await confirmStartupWorkspace()
    // Startup installation is covered by the shell suite; use its supported
    // handoff to connect this suite to the isolated, real gRPC engine.
    const credentials = {
      Host: process.env.YAKIT_E2E_ENGINE_HOST,
      Port: Number(process.env.YAKIT_E2E_ENGINE_PORT),
      Mode: 'remote',
      IsTLS: false,
      Password: '',
    }
    await browser.execute((credentials) => window.yakitBridge.engine.connectYaklangEngine(credentials), credentials)
    await completeShellHandoff(credentials)
    await waitForMainWindow({ requireFocus: process.env.YAKIT_E2E_BACKGROUND !== '1' })
    await enterDefaultProjectThroughUI()
    await connectMCP()
    const tools = await client.listTools()
    for (const name of requiredTools) {
      const tool = tools.tools.find((tool) => tool.name === name)
      assert.ok(tool, `Missing tool ${name}`)
      assert.match(tool.description, /^Interactive mode\./, name)
    }
    for (const name of [...workspaceWrites, 'focus_web_fuzzer_sequence']) {
      const tool = tools.tools.find((t) => t.name === name)
      assert.equal(tool.inputSchema.properties.expectedRevision?.type, 'string', name)
      assert.ok(tool.inputSchema.required.includes('expectedRevision'), name)
    }
    q = await createWebFuzzerAcceptance(client)
    await q.call('get_web_fuzzer_workspace')
    u = createWebFuzzerAcceptanceUI(q)
    q.restartMCP = async () => {
      await client.close()
      await stopMCPServerThroughYakit(server.token)
      await connectMCP()
      q.client = client
    }
  })
  afterEach(async function () {
    if (q) await q.shot(this.currentTest.title)
  })
  after(async () => {
    try {
      await q?.close()
    } finally {
      try {
        await client?.close()
      } finally {
        await stopMCPServerThroughYakit(server?.token)
      }
    }
  })
  it('keeps descriptions and schemas separate for simultaneous MCP servers', async () => {
    await q.check('同一引擎的两种 MCP 模式分别展示界面能力和版本要求', async () => {
      const second = await startMCPServerThroughYakit({ mode: 'headless' })
      const other = new StreamableMCPClient(second.endpoint)
      try {
        const init = await other.initialize()
        const guide = await readToolGuide(other, init)
        assert.match(guide, /Web Fuzzer \(headless\)/)
        assert.match(guide, /unavailable in headless mode/)
        const headless = (await other.listTools()).tools
        const interactive = (await client.listTools()).tools
        for (const tools of [interactive, headless]) {
          assert.deepEqual(tools.map((tool) => tool.name).sort(), [...requiredTools].sort())
        }
        for (const name of requiredTools) {
          const offline = headless.find((tool) => tool.name === name)
          const shared = interactive.find((tool) => tool.name === name)
          assert.match(offline.description, /^Headless mode\./, name)
          assert.match(shared.description, /^Interactive mode\./, name)
          if (
            workspaceWrites.includes(name) ||
            name === 'focus_web_fuzzer_sequence' ||
            name === 'execute_web_fuzzer_sequence'
          ) {
            assert.ok(!offline.inputSchema.required?.includes('expectedRevision'), name)
            assert.ok(shared.inputSchema.required.includes('expectedRevision'), name)
          }
        }
        await assert.rejects(
          other.callTool('focus_web_fuzzer_sequence', { groupId: 'missing' }),
          /INTERACTIVE_MODE_REQUIRED/,
        )
        const read = await other.callTool('get_web_fuzzer_workspace', {})
        assert.equal(read.value.workspaceRevision, q.revision)
      } finally {
        await other.close()
        await stopMCPServerThroughYakit(second.token)
      }
    })
  })
  it('creates and updates tabs/groups with complete live settings and focus combinations', async () => {
    await q.check('初始完整配置与编辑器', async () => {
      await q.call('create_web_fuzzer_tabs', {
        tabs: [
          {
            tabId: 'e2e-config',
            tabName: 'E2E 初始配置',
            request: q.request('/ui/initial'),
            isHttps: true,
            concurrent: 3,
            minDelaySeconds: 0.1,
            maxDelaySeconds: 0.3,
            proxy: 'http://127.0.0.1:18887',
            actualAddr: '127.0.0.1:18888',
            hotPatchCode: '// E2E-HOT-PATCH-A',
          },
        ],
        openFlag: true,
      })
      await q.waitUI((s) => s.tabs.some((t) => t.id === 'e2e-config' && t.active), 'initial focus')
      await u.controls('e2e-config', {
        actualHost: '127.0.0.1:18888',
        proxy: 'http://127.0.0.1:18887',
        concurrent: 3,
        minDelaySeconds: 0.1,
        maxDelaySeconds: 0.3,
        isHttps: true,
      })
      await u.hotPatch('e2e-config', '// E2E-HOT-PATCH-A')
      await u.request('e2e-config', '/ui/initial')
    })
    for (const step of creation(q, u)) await step.run()
    await q.check('自动生成tab/group ID并保持接口引用可用', async () => {
      const result = await q.call('create_web_fuzzer_tabs', {
        tabs: [{ tabName: 'E2E generated', request: q.request('/ui/generated'), isHttps: false }],
        openFlag: false,
      })
      assert.equal(result.tabIds.length, 1)
      const id = result.tabIds[0]
      await u.tabs([id])
      const group = await q.call('create_web_fuzzer_group', {
        groupName: 'E2E generated group',
        tabIds: [id],
        openFlag: false,
      })
      assert.ok(group.groupId)
      await u.members(group.groupId, [id])
      await q.call('close_web_fuzzer_tabs', { tabIds: [id] })
      await u.absent([id, group.groupId])
    })
  })
  it('moves, orders, closes and deletes groups including the last member', async () => {
    for (const step of mutation(q, u)) await step.run()
  })
  it('queries exact UI membership and rejects invalid parameters without side effects', async () => {
    for (const step of queries(q, u)) await step.run()
    await q.check('MCP服务重启后仍能查询相同工作区，UI不变', async () => {
      const before = await u.state()
      await q.restartMCP()
      const result = await q.call('get_web_fuzzer_workspace', { depth: 2 })
      assert.ok(result.nodes.length > 0)
      await u.same(before)
    })
  })
  it('executes real loopback requests and verifies visible responses, history, timeout and colors', async () => {
    await q.call('create_web_fuzzer_group', {
      groupId: 'e2e-exec-group',
      groupName: 'E2E 执行',
      expand: true,
      openFlag: true,
      initialTabs: ['e2e-exec', 'e2e-exec-other'].map((tabId) => ({
        tabId,
        tabName: tabId,
        request: q.request('/ui/' + tabId),
        isHttps: false,
        concurrent: 2,
        minDelaySeconds: 0.15,
        maxDelaySeconds: 0.15,
      })),
    })
    await u.members('e2e-exec-group', ['e2e-exec', 'e2e-exec-other'])
    for (const step of execution(q, u)) await step.run()
  })
  it('checks saved Sequence drafts and confirmed focus', async () => {
    await verifySequenceDrafts(q, u)
  })
  it('executes headless tabs and sequences with a synchronized live editor', async () => {
    const service = await startMCPServerThroughYakit({ mode: 'headless', toolSets: ['web_fuzzer'] })
    const headless = new StreamableMCPClient(service.endpoint)
    try {
      await headless.initialize()
      await verifyEngineExecution(q, u, headless)
    } finally {
      await headless.close()
      await stopMCPServerThroughYakit(service.token)
    }
  })
  it('preserves sequence views, reload state and first execution', async () => {
    for (const step of regressions(q, u)) await step.run()
    const called = new Set(q.calls.filter((call) => !call.error && call.result !== undefined).map((call) => call.tool))
    assert.deepEqual(
      requiredTools.filter((tool) => !called.has(tool)),
      [],
    )
  })
  it('persists manual edits after MCP updates and reloads', async () => {
    await verifyManualPersistence(q, u)
  })
  it('serializes workspace edits and recovers from stale revisions, delayed delivery and failed saves', async () => {
    await q.call('get_web_fuzzer_workspace')
    await verifyWorkspaceHandoff(q, u)
  })
  it('checks Sequence UI results, focus and the editor lock with coexisting tabs', async () => {
    await verifySequenceUI(q, u)
  })
  it('imports a supplied project into a fresh isolated database and checks its first open', async function () {
    const projectFile = process.env.YAKIT_E2E_WEB_FUZZER_PROJECT
    if (!projectFile) {
      this.skip()
      return
    }
    await q.check('原项目清除数据库后重新导入并首次打开', () => verifyFreshProjectImport(projectFile))
  })
})
