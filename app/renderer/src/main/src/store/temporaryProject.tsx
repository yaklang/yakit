import { getEnvTypeByProjects } from '@/pages/softwareSettings/projectUtils'
import { setRemoteValue } from '@/utils/kv'
import { yakitFailed } from '@/utils/notification'
import { RemoteGV } from '@/yakitGV'
import { create } from 'zustand'
const { ipcRenderer } = window.require('electron')

interface TemporaryProjectStoreProps {
  temporaryProjectId: string
  temporaryProjectNoPromptFlag: boolean
  isExportTemporaryProjectFlag: boolean
  setTemporaryProjectId: (id: string) => void
  setTemporaryProjectNoPromptFlag: (flag: boolean) => void
  setIsExportTemporaryProjectFlag: (flag: boolean) => void
  delTemporaryProject: (options?: { expectedId?: string; silent?: boolean }) => Promise<boolean>
}

export const useTemporaryProjectStore = create<TemporaryProjectStoreProps>((set, get) => ({
  temporaryProjectId: '',
  temporaryProjectNoPromptFlag: false,
  isExportTemporaryProjectFlag: false,
  setTemporaryProjectId: async (id: string) => {
    set({ temporaryProjectId: id })
  },
  setTemporaryProjectNoPromptFlag: (flag: boolean) => {
    set({ temporaryProjectNoPromptFlag: flag })
    setRemoteValue(RemoteGV.TemporaryProjectNoPrompt, flag + '')
  },
  setIsExportTemporaryProjectFlag: (flag: boolean) => set({ isExportTemporaryProjectFlag: flag }),
  delTemporaryProject: async (options) => {
    const temporaryProjectId = get().temporaryProjectId
    if (options?.expectedId !== undefined && options.expectedId !== temporaryProjectId) return false
    if (!temporaryProjectId) return true
    try {
      await ipcRenderer.invoke('DeleteProject', {
        Id: +temporaryProjectId,
        IsDeleteLocal: true,
        Type: getEnvTypeByProjects(),
      })
      if (get().temporaryProjectId === temporaryProjectId) set({ temporaryProjectId: '' })
      return true
    } catch (error) {
      if (!options?.silent) yakitFailed(error + '')
      return false
    }
  },
}))
