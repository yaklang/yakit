import path from 'node:path'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const grpc = require('@grpc/grpc-js')
const protoLoader = require('@grpc/proto-loader')

const packageDefinition = protoLoader.loadSync(path.resolve(process.cwd(), 'app/protos/grpc.proto'), {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
})
const { ypb } = grpc.loadPackageDefinition(packageDefinition)

describe('interactive UI gRPC contract', () => {
  it.each([
    [false, '00'],
    [true, '01'],
  ])('keeps UI capabilities separate from session network debugging (%s)', (networkDebug, flag) => {
    const method = ypb.Yak.service.StartAIReAct
    // Encoded by the backend proto: NetworkDebug is field 52, ClientUI is field 53.
    const wire = Buffer.from(`08011208a003${flag}aa03027b7d`, 'hex')
    const payload = { IsStart: true, Params: { NetworkDebug: networkDebug, ClientUI: '{}' } }

    expect(method.requestDeserialize(wire)).toMatchObject(payload)
    expect(method.requestSerialize(payload)).toEqual(wire)
  })
})

describe('single-model gRPC contract', () => {
  it('preserves the session flag in StartAIReAct serialization', () => {
    const method = ypb.Yak.service.StartAIReAct
    const payload = method.requestDeserialize(
      method.requestSerialize({ IsStart: true, Params: { SingleModelMode: true } }),
    )

    expect(payload.Params.SingleModelMode).toBe(true)
  })

  it('preserves the global flag in SetAIGlobalConfig serialization', () => {
    const method = ypb.Yak.service.SetAIGlobalConfig
    const payload = method.requestDeserialize(method.requestSerialize({ SingleModelMode: true }))

    expect(payload.SingleModelMode).toBe(true)
  })
})

describe('agent tool-calling mode gRPC contract', () => {
  const fieldNumbers = (name) =>
    Object.fromEntries(packageDefinition['ypb.' + name].type.field.map(({ name: field, number }) => [field, number]))

  it('assigns field 60 to AIStartParams.EnableFunctionCallMode', () => {
    expect(fieldNumbers('AIStartParams')).toMatchObject({
      DisableCommandSecurityRules: 59,
      EnableFunctionCallMode: 60,
    })
  })

  it.each([
    ['true', true],
    ['false', false],
    ['unset', undefined],
  ])('round-trips the call mode (%s) through StartAIReAct', (_label, mode) => {
    const method = ypb.Yak.service.StartAIReAct
    const payload = method.requestDeserialize(
      method.requestSerialize({ IsStart: true, Params: { EnableFunctionCallMode: mode } }),
    )

    if (mode === undefined) expect(payload.Params).not.toHaveProperty('EnableFunctionCallMode')
    else expect(payload.Params.EnableFunctionCallMode).toBe(mode)
  })

  it('distinguishes explicit false from unset on the wire', () => {
    const method = ypb.Yak.service.StartAIReAct
    expect(method.requestSerialize({ IsStart: true, Params: { EnableFunctionCallMode: false } })).not.toEqual(
      method.requestSerialize({ IsStart: true, Params: { EnableFunctionCallMode: undefined } }),
    )
  })
})

describe('script providers and global controls gRPC contract', () => {
  const script = 'chat = func(req, emit) { return "hello" }'

  it.each([false, true])('preserves script health checks (native tools=%s)', (enableNative) => {
    const method = ypb.Yak.service.AIConfigHealthCheck
    const config = { Type: 'yak-script', Script: script, EnableNativeToolCalling: enableNative }
    const payload = method.requestDeserialize(method.requestSerialize({ Config: config, Content: '测试成功' }))

    expect(payload.Config).toMatchObject(config)
    expect(payload.Content).toBe('测试成功')
  })

  it.each([0, 12, 60000])('round-trips saved providers and global controls (RPM=%s)', (rpm) => {
    const config = {
      RetryForever: true,
      NetworkDebug: true,
      ModelRequestsPerMinute: rpm,
      IntelligentModels: [
        {
          ProviderId: '0',
          ModelName: 'my-script',
          Provider: { Type: 'yak-script', Script: script, EnableNativeToolCalling: true },
        },
      ],
    }
    const setMethod = ypb.Yak.service.SetAIGlobalConfig
    const saved = setMethod.requestDeserialize(setMethod.requestSerialize(config))
    const getMethod = ypb.Yak.service.GetAIGlobalConfig
    const loaded = getMethod.responseDeserialize(getMethod.responseSerialize(saved))

    // 与主进程相同的 longs: String 配置：IPC 接收到的 int64 是字符串。
    expect(saved).toMatchObject({ ...config, ModelRequestsPerMinute: String(rpm) })
    expect(loaded).toEqual(saved)
  })
})

describe('model vision gRPC contract', () => {
  it('preserves the engine image fields alongside the context settings', () => {
    const fieldNumbers = (name) =>
      Object.fromEntries(packageDefinition['ypb.' + name].type.field.map(({ name: field, number }) => [field, number]))

    expect(fieldNumbers('AIModelConfig')).toMatchObject({
      SupportsImageInput: 8,
      ImageTokenEstimator: 9,
      SupportsImageToolCalling: 10,
      ContextOwnerId: 11,
    })
    expect(fieldNumbers('AIStartParams')).toMatchObject({
      ImageInput: 54,
      ModelContextKey: 55,
      DisableContextAutoAdjust: 56,
      WorkSpaceId: 57,
      DisableBuiltinSyntaxFlowRules: 58,
      DisableCommandSecurityRules: 59,
      CodingWorkspaceRoots: 69,
      CodingSourceRoots: 61,
      AgentMode: 62,
      CodingWorkspaceID: 63,
      CodingWorkingDirectory: 64,
      CodingCreateWorktree: 65,
      CodingWorktreeBaseRef: 66,
      CodingWorktreeID: 67,
    })
  })

  it('round-trips explicit true, false and unknown independently', () => {
    const method = ypb.Yak.service.SetAIGlobalConfig
    const payload = method.requestDeserialize(
      method.requestSerialize({
        IntelligentModels: [
          { ModelName: 'verified', SupportsImageInput: true, SupportsImageToolCalling: false },
          { ModelName: 'unknown' },
        ],
      }),
    )
    expect(payload.IntelligentModels[0].SupportsImageInput).toBe(true)
    expect(payload.IntelligentModels[0].SupportsImageToolCalling).toBe(false)
    expect(payload.IntelligentModels[1]).not.toHaveProperty('SupportsImageInput')
    expect(payload.IntelligentModels[1]).not.toHaveProperty('SupportsImageToolCalling')
  })

  it('decodes rate-limited probes without inventing a negative capability', () => {
    const method = ypb.Yak.service.ProbeModelVision
    const result = method.responseDeserialize(method.responseSerialize({ ImageInputStatus: 'rate_limited' }))
    expect(result.ImageInputStatus).toBe('rate_limited')
    expect(result).not.toHaveProperty('SupportsImageInput')
  })

  it('opts in to model list capabilities while preserving the legacy names and optional booleans', () => {
    const method = ypb.Yak.service.ListAiModel
    const request = { Config: '{}', IncludeCapabilities: true }
    expect(method.requestDeserialize(method.requestSerialize(request))).toEqual(request)

    const ModelName = ['supported', 'unsupported', 'unknown']
    expect(method.responseDeserialize(method.responseSerialize({ ModelName }))).toEqual({ ModelName, Models: [] })
    const response = method.responseDeserialize(
      method.responseSerialize({
        ModelName,
        Models: [
          { ModelName: 'supported', SupportsImageInput: true, SupportsImageToolCalling: false },
          { ModelName: 'unsupported', SupportsImageInput: false },
          { ModelName: 'unknown' },
        ],
      }),
    )
    expect(response.ModelName).toEqual(ModelName)
    expect(response.Models[0]).toMatchObject({ SupportsImageInput: true, SupportsImageToolCalling: false })
    expect(response.Models[1].SupportsImageInput).toBe(false)
    expect(response.Models[2]).not.toHaveProperty('SupportsImageInput')
    expect(response.Models[2]).not.toHaveProperty('SupportsImageToolCalling')
  })
})

describe('experimental coding gRPC contract', () => {
  it('decodes workspace-scoped lookup and deletion using backend field numbers', () => {
    const lookup = ypb.Yak.service.GetAICodingWorktree
    expect(lookup.requestDeserialize(Buffer.from('0a01741a0177', 'hex'))).toMatchObject({
      WorktreeID: 't',
      WorkspaceID: 'w',
    })
    const remove = ypb.Yak.service.DeleteAICodingWorktree
    const wire = Buffer.from('0a0177120174', 'hex')
    expect(remove.requestDeserialize(wire)).toEqual({ WorkspaceID: 'w', WorktreeID: 't', DiscardChanges: false })
    expect(remove.requestSerialize({ WorkspaceID: 'w', WorktreeID: 't' })).toEqual(wire)
    expect(lookup.responseDeserialize(Buffer.from('a201056469727479', 'hex')).ChangeState).toBe('dirty')
    expect(remove.requestSerialize({ WorkspaceID: 'w', WorktreeID: 't', DiscardChanges: true })).toEqual(
      Buffer.from('0a01771201741801', 'hex'),
    )
  })

  it('round-trips mode and workspace binding in starts and history', () => {
    const binding = {
      AgentMode: 'coding',
      ImageInput: { Mode: 'native' },
      ModelContextKey: 'coding-model',
      DisableContextAutoAdjust: false,
      CodingWorkspaceID: '42',
      CodingWorkingDirectory: '/source/tree',
      CodingCreateWorktree: true,
      CodingWorktreeBaseRef: 'main',
      CodingWorktreeID: 'tree-id',
      CodingWorkspaceRoots: ['/tree', '/back'],
      CodingSourceRoots: ['/front', '/back'],
    }
    const start = ypb.Yak.service.StartAIReAct
    const params = { ...binding, WorkSpaceId: '42', EnableFunctionCallMode: false }
    expect(start.requestDeserialize(start.requestSerialize({ IsStart: true, Params: params })).Params).toMatchObject(
      params,
    )
    const history = ypb.Yak.service.QueryAISession
    const result = history.responseDeserialize(
      history.responseSerialize({ Data: [{ SessionID: 'coding', StartParams: binding }] }),
    )
    expect(result.Data[0].StartParams).toMatchObject(binding)
  })
  it('round-trips branch refs and checkout status', () => {
    const method = ypb.Yak.service.ListAICodingBranches
    const payload = {
      Data: [{ Name: 'origin/main', Ref: 'refs/remotes/origin/main', Commit: 'abc', Remote: true }],
      CurrentBranch: 'main',
      CurrentCommit: 'abc',
      DefaultRef: 'refs/remotes/origin/main',
      HasLocalChanges: true,
    }
    expect(method.requestDeserialize(method.requestSerialize({ WorkspaceID: 'one' }))).toEqual({ WorkspaceID: 'one' })
    expect(method.responseDeserialize(method.responseSerialize(payload))).toEqual(payload)
  })
  it('exposes workspace and worktree RPC payloads', () => {
    expect(ypb.Yak.service.CreateAICodingWorkspace).toBeUndefined()
    const method = ypb.Yak.service.CreateAIWorkSpace
    expect(
      method.requestDeserialize(method.requestSerialize({ Name: 'Project', Directories: ['/front', '/back'] })),
    ).toMatchObject({
      Name: 'Project',
      Directories: ['/front', '/back'],
    })
    const list = ypb.Yak.service.ListAICodingWorktrees
    expect(
      list.responseDeserialize(
        list.responseSerialize({
          Data: [
            {
              ID: 'tree',
              WorkspaceID: 'workspace',
              OwnerSessionID: 'owner',
              SessionIDs: ['owner', 'linked'],
              Path: '/source/tree',
              WorkingDirectory: '/source/tree/app',
              State: 'ready',
              SourceDirectory: '/source/app',
              Detached: true,
              Locked: true,
            },
          ],
        }),
      ).Data[0],
    ).toMatchObject({
      ID: 'tree',
      WorkspaceID: 'workspace',
      OwnerSessionID: 'owner',
      SessionIDs: ['owner', 'linked'],
      Path: '/source/tree',
      WorkingDirectory: '/source/tree/app',
      State: 'ready',
      SourceDirectory: '/source/app',
      Detached: true,
      Locked: true,
    })
  })
})

describe('coding review comparison contract', () => {
  it('passes the resolved branch and zero-based Git hunk offsets through Electron', () => {
    const method = ypb.Yak.service.GetAICodingReview
    const request = { SessionID: 'session', ProjectIndex: 0, Range: 'auto' }
    expect(method.requestDeserialize(method.requestSerialize(request))).toMatchObject(request)
    const response = {
      Range: 'branch',
      BaseRef: 'refs/remotes/origin/main',
      Base: 'merge-base',
      Head: 'pr-tip',
      Files: [
        {
          Path: 'a.ts',
          Hunks: [{ BeforeOffset: 0, BeforeCount: 0, AfterOffset: 0, AfterCount: 2 }],
        },
      ],
    }
    expect(method.responseDeserialize(method.responseSerialize(response))).toMatchObject(response)
  })

  it('preserves snapshot identity, ranges and before/after file content', () => {
    const method = ypb.Yak.service.GetAICodingReview
    const request = { SessionID: 'session', ProjectIndex: 1, Range: 'commit', Commit: 'abc' }
    expect(method.requestDeserialize(method.requestSerialize(request))).toMatchObject(request)
    const response = {
      SessionID: 'session',
      Version: 'snapshot',
      InitialDirty: true,
      Files: [{ Path: 'a.ts', OldPath: 'b.ts', Status: 'R', Before: 'apple', After: 'pear', Notice: '' }],
    }
    expect(method.responseDeserialize(method.responseSerialize(response))).toMatchObject(response)
  })
})

it('round-trips review persistence and feedback submission receipts', () => {
  const review = { SessionID: 'session', ProjectIndex: 1, Range: 'working' }
  const save = ypb.Yak.service.SaveAICodingReviewState
  expect(
    save.requestDeserialize(save.requestSerialize({ Review: review, ExpectedRevision: 2, StateJSON: '{}' })),
  ).toMatchObject({ Review: review, ExpectedRevision: '2', StateJSON: '{}' })
  const submit = ypb.Yak.service.SubmitAICodingReview
  expect(
    submit.requestDeserialize(
      submit.requestSerialize({
        Review: review,
        Revision: 3,
        ComparisonVersion: 'snapshot',
        SuggestionIDs: ['a', 'b'],
        SubmissionID: 'intent',
      }),
    ),
  ).toMatchObject({
    Review: review,
    Revision: '3',
    ComparisonVersion: 'snapshot',
    SuggestionIDs: ['a', 'b'],
    SubmissionID: 'intent',
  })
  expect(
    submit.responseDeserialize(submit.responseSerialize({ SubmissionID: 'intent', Status: 'queued', Message: '' })),
  ).toMatchObject({ SubmissionID: 'intent', Status: 'queued' })
})
