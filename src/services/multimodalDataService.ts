import { useEffect, useRef, useState } from 'react'
import type { Language } from '../types'
import type { CompareData, GraphLayer, GraphLayers, GraphNode, NamedNode, RouteQuery, WorldGeometry } from '../map/types'

export interface MultimodalProvider {
  world(): Promise<WorldGeometry>
  nodes(): Promise<GraphNode[]>
  searchNodes(query: string, options: NodeSearchOptions, signal: AbortSignal): Promise<GraphNode[]>
  layer<K extends GraphLayer>(layer: K): Promise<GraphLayers[K]>
  compare(query: RouteQuery): Promise<CompareData>
}

const resources = new Map<string, Promise<unknown>>()
function asset<T>(path: string): Promise<T> {
  if (!resources.has(path)) {
    resources.set(path, fetch(`${import.meta.env.BASE_URL}data/${path}`).then(response => {
      if (!response.ok) throw new Error(`${path} (HTTP ${response.status})`)
      return response.json()
    }).catch(error => {
      resources.delete(path)
      throw error
    }))
  }
  return resources.get(path) as Promise<T>
}

export function nodeName(node: NamedNode, lang: Language) {
  return (lang === 'zh' ? node.name_zh || node.name_en : node.name_en || node.name_zh) || node.id
}
export function nodeIdMap(nodes: GraphNode[]) {
  const toReference = new Map<string, string>()
  const toRouter = new Map<string, string>()
  for (const node of nodes) {
    toRouter.set(node.id, node.id)
    toReference.set(node.id, node.refId ?? node.id)
  }
  for (const node of nodes) {
    for (const id of [node.refId, ...node.refIds ?? [], ...node.legacyIds ?? []]) {
      if (id && !toRouter.has(id)) toRouter.set(id, node.id)
    }
  }
  return {
    router: (id: string) => toRouter.get(id) ?? id,
    reference: (id: string) => toReference.get(toRouter.get(id) ?? id) ?? id,
  }
}

const routerBase = (import.meta.env.VITE_MULTIMODAL_ROUTER_BASE_URL || '/api/router').replace(/\/+$/, '')
const pendingComparisons = new Map<string, Promise<CompareData>>()

interface NodeSearchOptions {
  endpoint?: boolean
  type?: string
}

async function routerJson<T>(path: string, options: RequestInit): Promise<T> {
  const response = await fetch(`${routerBase}${path}`, options)
  if (!response.ok) {
    const error = await response.json().catch(() => undefined)
    throw new Error(`multimodal-router (HTTP ${response.status})${error?.error ? `: ${error.error}` : ''}`)
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('multimodal-router: expected a JSON response')
  }
  return response.json()
}

export const multimodalDataService: MultimodalProvider = {
  world: () => asset('countries.geojson'),
  nodes: () => asset<{ nodes: GraphNode[] }>('graph/nodes.json').then(catalog => catalog.nodes),
  layer: layer => asset(`graph/links-${layer}.json`),
  async searchNodes(query, { endpoint, type }, signal) {
    const params = new URLSearchParams({ q: query, limit: '8' })
    if (endpoint) params.set('endpoint', '1')
    if (type) params.set('type', type)
    const { nodes } = await routerJson<{ nodes: GraphNode[] }>(`/v1/nodes?${params}`, { signal })
    return nodes
  },
  compare({ from, to, modes, avoid, via }) {
    if (!modes.length) return Promise.reject(new Error('Select at least one transport mode'))
    const body = JSON.stringify({ from, to, modes, avoid, via, maxRoutes: 12, includeGeometry: true })
    const pending = pendingComparisons.get(body)
    if (pending) return pending
    const request = routerJson<CompareData>('/v1/routes/compare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    }).finally(() => pendingComparisons.delete(body))
    pendingComparisons.set(body, request)
    return request
  },
}

export function useMapResource<T>(
  load: (() => Promise<T>) | undefined,
  options?: { keepPreviousData?: boolean },
) {
  const [result, setResult] = useState<{ load: typeof load; data?: T; error?: string }>()
  const keepPreviousRef = useRef(Boolean(options?.keepPreviousData))
  keepPreviousRef.current = Boolean(options?.keepPreviousData)
  useEffect(() => {
    if (!load) return
    let current = true
    load().then(
      data => { if (current) setResult({ load, data }) },
      error => {
        if (current) {
          setResult(prev => ({
            load,
            data: keepPreviousRef.current ? prev?.data : undefined,
            error: String(error),
          }))
        }
      },
    )
    return () => { current = false }
  }, [load])
  if (!load) return undefined
  if (result?.load === load) return result
  if (options?.keepPreviousData && result?.data !== undefined) {
    return { load: result.load, data: result.data }
  }
  return undefined
}
