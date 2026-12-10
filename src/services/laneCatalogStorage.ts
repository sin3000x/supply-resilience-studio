import bundle from '../data/generated/referenceBundle.json'
import localLanes from '../../data/internal/lanes.json'
import type { Anchor, ReferenceLane } from '../types'
import { validateLaneCatalog } from './laneCatalogService'

const meaRegions = new Set(['middle-east', 'africa', 'southern-africa'])
const bundleAnchors = bundle.anchors as Record<string, Anchor>
const bundleSites = Object.fromEntries(bundle.sites.map(site => [site.id, site.anchor]))

export function isMeaLane(lane: ReferenceLane): boolean {
  const destAnchorId = bundleSites[lane.destination] ?? lane.destination
  const region = bundleAnchors[destAnchorId]?.region
  return region ? meaRegions.has(region) : false
}

export function filterMeaLanes(lanes: ReferenceLane[]): ReferenceLane[] {
  const mea = lanes.filter(isMeaLane)
  return mea.length ? mea : lanes
}

export const bundledLanes = filterMeaLanes(localLanes as ReferenceLane[])
const storageKey = 'resilflow:lanes:mea'
const endpoint = `${import.meta.env.BASE_URL}api/lanes`

export function readBrowserLanes(): ReferenceLane[] {
  try {
    const saved = localStorage.getItem(storageKey)
    return saved ? filterMeaLanes(validateLaneCatalog(JSON.parse(saved))) : bundledLanes
  } catch {
    return bundledLanes
  }
}

export async function readProjectLanes(signal: AbortSignal) {
  const response = await fetch(endpoint, { signal, cache: 'no-store' })
  if (!response.ok || !isJson(response)) return
  return { lanes: filterMeaLanes(await response.json() as ReferenceLane[]), etag: response.headers.get('ETag') }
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
