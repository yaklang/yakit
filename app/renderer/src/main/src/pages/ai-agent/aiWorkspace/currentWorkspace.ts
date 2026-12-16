import { bindExternalStoreHook, createExternalStore } from '@/utils/createExternalStore'

export interface CurrentWorkspace {
  id: string
  name: string
  directories: string[]
}

const store = createExternalStore<CurrentWorkspace | undefined>(undefined)
const namesStore = createExternalStore<Record<string, string>>({})
const catalogStore = createExternalStore<CurrentWorkspace[]>([])

export const useCurrentWorkspace = bindExternalStoreHook(store)
export const useWorkspaceNames = bindExternalStoreHook(namesStore)
export const useWorkspaceCatalog = bindExternalStoreHook(catalogStore)

export const setWorkspaceNames = (items: { id: string; name: string; directories?: string[] }[]) => {
  namesStore.setSnapshot(() => {
    const names: Record<string, string> = {}
    for (const item of items) names[item.id] = item.name
    return names
  })
  catalogStore.setSnapshot(() =>
    items.map((item) => ({ id: item.id, name: item.name, directories: [...(item.directories ?? [])] })),
  )
}

export const getWorkspaceNames = () => namesStore.getSnapshot()

export const getWorkspaceCatalog = () => catalogStore.getSnapshot()

export const setCurrentWorkspace = (item?: CurrentWorkspace) => {
  store.setSnapshot(() => (item ? { id: item.id, name: item.name, directories: [...item.directories] } : undefined))
  if (!item) return
  const previous = catalogStore.getSnapshot().find((entry) => entry.id === item.id)
  if (
    !previous ||
    (previous.name === item.name &&
      previous.directories.length === item.directories.length &&
      previous.directories.every((path, index) => path === item.directories[index]))
  )
    return
  catalogStore.setSnapshot((entries) =>
    entries.map((entry) => (entry.id === item.id ? { ...item, directories: [...item.directories] } : entry)),
  )
  namesStore.setSnapshot((names) => ({ ...names, [item.id]: item.name }))
}

export const getCurrentWorkspace = () => store.getSnapshot()

export const subscribeCurrentWorkspace = store.subscribe

export const subscribeWorkspaceCatalog = catalogStore.subscribe
