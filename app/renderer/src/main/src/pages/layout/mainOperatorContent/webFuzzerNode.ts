/** The legacy cache encodes the node kind in its ID. Keep that convention at this boundary. */
export const getWebFuzzerNodeKind = (node: { id: string; kind?: 'tab' | 'group' }): 'tab' | 'group' =>
  node.kind || (node.id.endsWith('group') ? 'group' : 'tab')
