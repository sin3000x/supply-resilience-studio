import { useEffect, useState } from 'react'
import type { Language } from '../types'
import type { CompareData, GraphLayer, GraphLayers, GraphNode, NamedNode, RouteQuery, WorldGeometry } from '../map/types'

export interface MultimodalProvider {
  world(): Promise<WorldGeometry>
  nodes(): Promise<GraphNode[]>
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
export function searchNodes<T extends GraphNode>(nodes: T[], input: string, limit = 8) {
  const query = input.trim().toLowerCase()
  return nodes.flatMap(node => {
    if (!query) return node.featured ? [{ node, rank: 0 }] : []
    const terms = [node.id, node.code, node.refId, node.name_zh, node.name_en, node.country, ...node.aliases ?? []]
      .filter((term): term is string => Boolean(term)).map(term => term.toLowerCase())
    const score = terms.includes(query) ? 100 : terms.some(term => term.startsWith(query)) ? 50 : terms.some(term => term.includes(query)) ? 10 : 0
    return score ? [{ node, rank: score + (node.featured ? 1 : 0) }] : []
  }).sort((a,b) => b.rank - a.rank).slice(0,limit).map(({node}) => node)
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

async function fetchComparison(body: string): Promise<CompareData> {
  const response = await fetch(`${routerBase}/v1/routes/compare`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  }).catch(() => { throw new Error('multimodal-router: network error') })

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
  compare({ from, to, modes, avoid, via }) {
    if (!modes.length) return Promise.reject(new Error('Select at least one transport mode'))
    const body = JSON.stringify({ from, to, modes, avoid, via, maxRoutes: 12, includeGeometry: true })
    const pending = pendingComparisons.get(body)
    if (pending) return pending
    const request = fetchComparison(body).finally(() => pendingComparisons.delete(body))
    pendingComparisons.set(body, request)
    return request
  },
}

export function useMapResource<T>(load: (() => Promise<T>) | undefined) {
  const [result, setResult] = useState<{ load: typeof load; data?: T; error?: string }>()
  useEffect(() => {
    if (!load) return
    let current = true
    load().then(data => { if (current) setResult({ load, data }) },
      error => { if (current) setResult({ load, error: String(error) }) })
    return () => { current = false }
  }, [load])
  return result?.load === load ? result : undefined
}
