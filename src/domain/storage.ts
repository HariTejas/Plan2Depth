import { projectSchema, type Project } from './schema'

const INDEX = 'architwin.projects.v1'
const projectKey = (id: string) => 'architwin.project.' + id
const baselineKey = (id: string) => 'architwin.original.' + id
export interface ProjectSummary { id: string; name: string; demo: boolean; updated: number }
export interface Source { file: File; image: string }

export const serialize = (project: Project) => JSON.stringify(projectSchema.parse(project), null, 2)
export const deserialize = (raw: string) => projectSchema.parse(JSON.parse(raw))
export function listProjects(): ProjectSummary[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(INDEX) ?? '[]')
    if (!Array.isArray(data)) return []
    return data.filter(x => x && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.updated === 'number' && typeof x.demo === 'boolean')
      .sort((a, b) => b.updated - a.updated)
  } catch {
    return []
  }
}
export function saveProject(p: Project) {
  const cached = listProjects()
  const summary = { id: p.id, name: p.name, demo: p.demo, updated: p.updated }
  const previous = localStorage.getItem(projectKey(p.id))
  localStorage.setItem(projectKey(p.id), serialize(p))
  try {
    localStorage.setItem(INDEX, JSON.stringify([summary, ...cached.filter(x => x.id !== p.id)]))
  } catch (error) {
    if (previous !== null) localStorage.setItem(projectKey(p.id), previous)
    else localStorage.removeItem(projectKey(p.id))
    throw error
  }
}
export function loadProject(id: string) {
  const data = localStorage.getItem(projectKey(id))
  if (!data) throw new Error('The saved project is unavailable.')
  return deserialize(data)
}
export function saveBaseline(p: Project) {
  if (!p.demo && localStorage.getItem(baselineKey(p.id)) === null) localStorage.setItem(baselineKey(p.id), serialize(p))
}
export function loadBaseline(id: string) {
  const data = localStorage.getItem(baselineKey(id))
  return data ? deserialize(data) : null
}
function sourceStore<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('architwin-sources', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('floorplans')
    open.onerror = () => reject(open.error)
    open.onblocked = () => reject(new Error('Floor plan storage is blocked by another tab.'))
    open.onsuccess = () => {
      const db = open.result
      const transaction = db.transaction('floorplans', mode)
      const request = operation(transaction.objectStore('floorplans'))
      transaction.oncomplete = () => { db.close(); resolve(request.result) }
      transaction.onabort = () => { db.close(); reject(transaction.error ?? request.error) }
    }
  })
}
export const putSource = (id: string, source: Source) => sourceStore('readwrite', store => store.put(source, id))
export const getSource = (id: string) => sourceStore<Source | undefined>('readonly', store => store.get(id))

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
