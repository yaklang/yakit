# AI 模型配置

| 检索词 | 排查入口 |
| --- | --- |
| `IsOnline`、`ReasoningEffort`、在线模型 | [思考强度档位](#思考强度档位) |
| `useReasoningEffortProbe`、`CacheOnly`、`ForceRefresh` | [探测时机](#探测时机) |

## 思考强度档位

[模型表单](../../app/renderer/src/main/src/components/configNetwork/NewAIThirdPartyApplicationConfig.tsx)允许在线模型选择基础档位，并保留同一连接已确认的扩展档位。在线模型在表单中跳过探测。社区版和企业版选择器共用[档位解析](../../app/renderer/src/main/src/pages/ai-agent/aiModelList/aiModelForm/reasoningEffort.ts)和[滑杆](../../app/renderer/src/main/src/pages/ai-re-act/aiReasoningEffortSelect/AIReasoningEffortSelect.tsx)。旧协议未确认的当前扩展档只用于回显，切换后从选项中移除。完整协议仍以 `SupportedEfforts` 为准。

## 探测时机

[探测 Hook](../../app/renderer/src/main/src/pages/ai-agent/aiModelList/aiModelForm/useReasoningEffortProbe.ts) 在展开时发送一次普通请求，由新引擎优先查缓存。表单延迟 500 毫秒，收起时取消待发请求。旧引擎会忽略 `CacheOnly`，两个扩展档均返回 false 时也无需补发。手动刷新传 `ForceRefresh`。

来源为思考强度评审反馈，基于 `37f994f7c` 和本地修改。回归覆盖在线模型保存、旧协议回显、展开与收起、同帧往返拖动。Vitest 使用模拟引擎响应，无头 Chrome 检查了项目亮暗主题下的填充色、渐变和白点。
