import localLanes from '../../data/internal/lanes.json'
import type { ReferenceLane } from '../types'
import { validateLaneCatalog } from './laneCatalogService'

export const bundledLanes = localLanes as ReferenceLane[]
const storageKey = 'resilflow:lanes'
const endpoint = `${import.meta.env.BASE_URL}api/lanes`

export function readBrowserLanes(): ReferenceLane[] {
  try {
    const saved = localStorage.getItem(storageKey)
    return saved ? validateLaneCatalog(JSON.parse(saved)) : bundledLanes
  } catch {
    return bundledLanes
  }
}

export async function readProjectLanes(signal: AbortSignal) {
  const response = await fetch(endpoint, { signal, cache: 'no-store' })
  if (!response.ok || !isJson(response)) return
  return { lanes: await response.json() as ReferenceLane[], etag: response.headers.get('ETag') }
}

function isJson(response: Response) {
  return response.headers.get('Content-Type')?.includes('application/json')
}

export async function saveLanes(draft: ReferenceLane[], etag: string | null) {
  const lanes = validateLaneCatalog(draft)
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(etag ? { 'If-Match': etag } : {}) },
    body: JSON.stringify(lanes),
  })
  if ([404, 405, 501].includes(response.status) || (response.ok && !isJson(response))) {
    localStorage.setItem(storageKey, JSON.stringify(lanes))
    return { lanes, etag: null, storage: 'browser' as const }
  }
  if (response.status === 412) throw new Error('conflict')
  if (!response.ok) throw new Error('save')
  return { lanes: await response.json() as ReferenceLane[], etag: response.headers.get('ETag'), storage: 'project' as const }
}

export function exportLaneCatalog(lanes: ReferenceLane[]) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(validateLaneCatalog(lanes), null, 2) + '\n'],
    { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'lanes.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
