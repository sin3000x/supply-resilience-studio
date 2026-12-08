import { useEffect, useState } from 'react'
import type { Coordinates, Language } from '../types'
import { segmentsInsideRings } from '../map/map-geometry'
import { spaceRings, unwrapMxs } from '../map/mercator'
import { routeSignature } from '../map/compare-model'
import type { AirspaceGeometry, CompareData, GraphLayer, GraphLayers, GraphNode, Leg, NamedNode, Route, RouteQuery, RoutingMode, WorldGeometry } from '../map/types'

export interface MultimodalProvider {
  world(): Promise<WorldGeometry>
  nodes(): Promise<GraphNode[]>
  layer<K extends GraphLayer>(layer: K): Promise<GraphLayers[K]>
  compare(query: RouteQuery): Promise<CompareData>
}

interface RouteIndex { routeFiles: Record<string, string>; coupled: Record<string, string[]> }
interface StoredComparison {
  avoid: string[]
  baseline: number[]
  affected: number[]
  alternatives: number[]
  landSubstitutions: number[]
  impactSummary: CompareData['impactSummary']
}
interface RouteSnapshot { pool: Route[]; comparisons: Record<string, StoredComparison> }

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

const routingSpeed: Record<RoutingMode, number> = { sea: 650, air: 9500, 'sea-air': 1100, rail: 920, road: 700 }
const unitCost: Record<RoutingMode, number> = { sea: .001, air: .014, 'sea-air': .007, rail: .003, road: .005 }
function haversine([a, b]: Coordinates, [c, d]: Coordinates) {
  const rad = Math.PI / 180
  const h = Math.sin((d - b) * rad / 2) ** 2 + Math.cos(b * rad) * Math.cos(d * rad) * Math.sin((c - a) * rad / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)))
}

function estimateLeg(from: GraphNode, to: GraphNode, mode: RoutingMode): Leg {
  const geometry: Coordinates[] = [[from.lon, from.lat], [to.lon, to.lat]]
  return { from: from.id, to: to.id, fromName: from.name_en, toName: to.name_en, kind: 'estimate',
    mode, geometry, distanceKm: Math.round(haversine(geometry[0], geometry[1])) }
}

function estimatedRoute(mode: RoutingMode, stops: GraphNode[], sections: (Route | undefined)[]): Route {
  const legs = sections.flatMap((route, i) => route?.legs ?? [estimateLeg(stops[i], stops[i + 1], mode)])
  const nodeSequence = [...new Set(sections.flatMap((route, i) => route?.nodeSequence ?? [stops[i].id, stops[i + 1].id]))]
  const byId = new Map([...sections.flatMap(route => route?.waypoints ?? []), ...stops].map(node => [node.id, node]))
  return {
    routeId: `estimate:${stops.map(node=>node.id).join('>')}|${mode}`,
    mode, modeled: true, legs, nodeSequence,
    waypoints: nodeSequence.flatMap(id => byId.get(id) ?? []),
    chokepoints: [...new Map(sections.flatMap(route => route?.chokepoints ?? []).map(cp => [cp.id, cp])).values()],
    metrics: {
      distanceKm: legs.reduce((sum, leg)=>sum + leg.distanceKm, 0),
      transitDays: sections.reduce((sum, route, i)=>sum + (route?.metrics.transitDays ?? legs.find(leg => leg.from === stops[i].id && leg.to === stops[i+1].id)!.distanceKm / routingSpeed[mode] + 1), 0),
      costIndex: sections.reduce((sum, route, i)=>sum + (route?.metrics.costIndex ?? legs.find(leg => leg.from === stops[i].id && leg.to === stops[i+1].id)!.distanceKm * unitCost[mode] + 1), 0),
      transferCount: sections.length - 1 + sections.reduce((count, route) => count + (route?.metrics.transferCount ?? 0), 0),
    },
  }
}

export function routeBlocked(route: Route, avoid: string[], spaces: AirspaceGeometry[]) {
  const passages = new Set([...route.nodeSequence, ...route.chokepoints.map(node => node.id), ...route.legs.flatMap(leg => leg.passages ?? [])])
  return avoid.filter(id => {
    if (passages.has(id)) return true
    const space = spaces.find(item => item.id === id)
    return space && route.legs.some(leg => (leg.mode === 'air' || leg.mode === 'sea-air') && !leg.detouredAround?.includes(id) &&
      segmentsInsideRings(unwrapMxs(leg.geometry ?? []), spaceRings(space)).length > 0)
  })
}

function createStaticProvider(): MultimodalProvider {
  const readNodes = () => asset<{ nodes: GraphNode[] }>('graph/nodes.json').then(catalog => catalog.nodes)
  const readLayer = <K extends GraphLayer>(layer: K) => asset<GraphLayers[K]>(`graph/links-${layer}.json`)
  return {
    world: () => asset('countries.geojson'),
    nodes: readNodes,
    layer: readLayer,
    async compare(query) {
      const index = await asset<RouteIndex>('index.json')
      const modeSet = new Set<string>(query.modes)
      const matchesMode = (route: Route) => modeSet.has(route.mode)
      const snapshot = (a: string, b: string) => {
        const file = index.routeFiles[`${a}>${b}`]
        return file ? asset<RouteSnapshot>(file) : Promise.resolve(undefined)
      }
      const expand = (stored: RouteSnapshot, indices: number[]) => indices.map(i => stored.pool[i]).filter(matchesMode)
      const direct = !query.avoid.length && !query.via.length ? await snapshot(query.from, query.to) : undefined
      if (direct) {
        const base = direct.comparisons['']
        return { avoid: [], baseline: expand(direct, base.baseline), affected: [],
          alternatives: expand(direct, base.alternatives), landSubstitutions: expand(direct, base.landSubstitutions), source: 'router' }
      }
      const [nodes, spaces] = await Promise.all([readNodes(), query.avoid.length ? readLayer('airspace') : Promise.resolve([])])
      const ids = nodeIdMap(nodes)
      const from = ids.router(query.from), to = ids.router(query.to)
      const avoid = [...new Set(query.avoid.map(ids.router))].sort()
      const via = query.via.map(ids.router)
      const byId = new Map(nodes.map(node => [node.id, node]))
      const stored = await snapshot(from, to)
      const exact = stored?.comparisons[avoid.join(',')]
      const effective = [...new Set([...avoid, ...avoid.flatMap(id => index.coupled[id] ?? [])])]

      const endpoints = [byId.get(from), byId.get(to)]
      const baseline = stored ? expand(stored, stored.comparisons[''].baseline) : from !== to && endpoints.every(Boolean)
        ? query.modes.map(mode => estimatedRoute(mode, endpoints as GraphNode[], [undefined])) : []
      const affected = exact && stored ? expand(stored, exact.affected) : baseline.filter(route => routeBlocked(route, effective, spaces).length)
      const eligible = exact && stored ? expand(stored, [...exact.alternatives, ...exact.landSubstitutions])
        : [...new Map((stored?.pool.filter(matchesMode) ?? baseline).filter(route =>
          !routeBlocked(route, effective, spaces).length).map(route => [routeSignature(route), route])).values()]
      const survivors = !exact ? eligible.sort((a,b) => a.metrics.transitDays - b.metrics.transitDays) : eligible
      const alternatives = survivors.filter(route => route.mode !== 'road' && route.mode !== 'rail')
      const landSubstitutions = survivors.filter(route => route.mode === 'road' || route.mode === 'rail')
      const seaAffected = affected.some(route => route.mode === 'sea')
      const seaSurvived = survivors.some(route => route.mode === 'sea')
      const viaRoutes: Route[] = []
      const stops = [from, ...via, to]
      if (via.length && new Set(stops).size === stops.length && stops.every(id => byId.has(id))) {
        const sections = await Promise.all(stops.slice(1).map((id,i) => snapshot(stops[i], id)))
        for (const mode of query.modes) {
          const routes = sections.map(section => section?.pool
            .filter(route => route.mode === mode && !routeBlocked(route, effective, spaces).length)
            .sort((a,b) => a.metrics.transitDays - b.metrics.transitDays)[0])
          const route = estimatedRoute(mode, stops.map(id => byId.get(id)!), routes)
          if (!routeBlocked(route, effective, spaces).length) viaRoutes.push(route)
        }
      }
      return {
        avoid: exact ? [...new Set([...effective, ...exact.avoid])] : effective, baseline, affected, alternatives, landSubstitutions, via, viaRoutes,
        source: via.length || !stored ? 'estimated' : exact ? 'router' : 'reference',
        impactSummary: { seaCutOff: seaAffected && !seaSurvived, seaDetoured: seaAffected && seaSurvived },
      }
    },
  }
}

export const multimodalDataService: MultimodalProvider = createStaticProvider()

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
