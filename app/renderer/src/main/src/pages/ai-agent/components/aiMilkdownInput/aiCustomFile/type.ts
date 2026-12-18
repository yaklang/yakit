export interface AICustomFileProps {
  sessionId: string
  /**文件缓存路径 */
  chatDataStoreKey: string
  onSaved?: () => void
}
