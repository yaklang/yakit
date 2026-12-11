/** The legacy cache encodes the node kind in its ID. Keep that convention at this boundary. */
export const getWebFuzzerNodeKind = (node: { id?: string; kind?: 'tab' | 'group' }): 'tab' | 'group' =>
  // 截断修复可能产出缺 id 的对象，缺 id 无法成为分组，按标签处理而不是抛错中断恢复
  node.kind || (typeof node.id === 'string' && node.id.endsWith('group') ? 'group' : 'tab')
