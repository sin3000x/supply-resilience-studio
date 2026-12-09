import { anchors, endpointAnchor } from '../data/demoScenario'
import { routeSignature } from '../map/compare-model'
import type { MapRoute } from '../map/canvas-renderer'
import { routingModes, type GraphNode, type Route } from '../map/types'
import type { Anchor, Coordinates, Language, Mode, ReferenceLane, RouteRole } from '../types'
import { multimodalDataService, nodeIdMap } from './multimodalDataService'

export function anchorGraphNode(anchor: Anchor | undefined): GraphNode | undefined {
  if (!anchor || anchor.lon === null || anchor.lat === null) return
  const { unlocode, iata } = anchor.codes
  const code = typeof unlocode === 'string' ? unlocode : typeof iata === 'string' ? iata : undefined
  return { id: anchor.id, type: anchor.kind, code, lon: anchor.lon, lat: anchor.lat,
    name_zh: anchor.name.zh, name_en: anchor.name.en }
}

export function laneRouteNodes(nodes: GraphNode[]) {
  const ids = nodeIdMap(nodes)
  const graph = new Map(nodes.map(node => [node.id, node]))
  const point = (id: string): GraphNode | undefined => {
    const anchor = Object.hasOwn(anchors, id) ? anchors[id] : undefined
    if (anchor?.kind === 'country') return
    const node = graph.get(ids.router(id))
    if (node) return node
    return anchorGraphNode(anchor)
  }
  return { ...ids, point }
}

type LaneNodes = ReturnType<typeof laneRouteNodes>

export function laneEndpoints(lane: ReferenceLane, nodes: LaneNodes) {
  return { from: nodes.router(endpointAnchor(lane.origin)), to: nodes.router(endpointAnchor(lane.destination)) }
}

export function geographicRoute(route: MapRoute): route is MapRoute & Route {
  return Boolean(route.metrics) && !route.modeled && route.legs.length > 0
    && route.legs.every(leg => !leg.detourEstimated && leg.kind !== 'estimate' && (leg.geometry?.length ?? 0) > 1)
}

export function compareLane(lane: ReferenceLane, nodes: LaneNodes, avoid: string[] = []) {
  const { from, to } = laneEndpoints(lane, nodes)
  return multimodalDataService.compare({ from, to, modes: routingModes, via: [], avoid })
}

function catalogSchematic(mode: Mode, stops: GraphNode[]): MapRoute {
  const legs = stops.slice(1).map((to, i) => {
    const from = stops[i]
    const geometry: Coordinates[] = [[from.lon, from.lat], [to.lon, to.lat]]
    return { kind: 'catalog', mode, from: from.id, to: to.id, geometry }
  })
  return { routeId: '', mode, legs, nodeSequence: stops.map(node => node.id), waypoints: stops, modeled: true, chokepoints: [] }
}

export function catalogRoutes(lane: ReferenceLane, nodes: LaneNodes, candidates: Route[] = []): MapRoute[] {
  const { from, to } = laneEndpoints(lane, nodes)
  return Object.entries(lane.modes).flatMap(([key, data]) => {
    const mode = key as Mode
    return data.paths.map(path => {
      const stops = [from, ...path.anchors, to].flatMap(id => nodes.point(id) ?? [])
        .filter((node, i, all) => node.id !== all[i - 1]?.id)
      const ids = stops.filter(node => node.type !== 'sea_area').map(node => nodes.router(node.id))
      const matched = candidates.find(route => {
        if (route.mode !== mode || !geographicRoute(route)) return false
        let stop = 0
        for (const id of route.nodeSequence.map(nodes.router)) {
          if (id === ids[stop]) stop++
        }
        return ids.length >= 2 && stop === ids.length
      })
      return {
        ...(matched ?? catalogSchematic(mode, stops)),
        routeId: `catalog:${lane.id}:${mode}:${path.id}`, laneId: lane.id,
        routeRole: path.role, catalogPathId: path.id,
      }
    })
  })
}

export function candidateAnchors(route: Route, nodes: LaneNodes): string[] {
  // The router orders represented passages alongside the gateways in nodeSequence.
  return [...new Set([...route.nodeSequence, ...route.chokepoints.map(cp => cp.id)].map(nodes.reference))]
}

export function routeRoleLabel(role: RouteRole, language: Language) {
  return language === 'zh' ? (role === 'primary' ? '主路线' : '备选') : (role === 'primary' ? 'Primary' : 'Alternate')
}

export function representativePrimary(lane: ReferenceLane, candidates: Route[], matched: MapRoute[], modeFilter: Mode | 'all' = 'all'): (MapRoute & Route) | undefined {
  for (const [mode, data] of Object.entries(lane.modes)) {
    if ((modeFilter !== 'all' && mode !== modeFilter) || !data.paths.some(path => path.role === 'primary')) continue
    const exact = matched.filter(geographicRoute).find(route => route.mode === mode && route.routeRole === 'primary')
    if (exact) return exact
    const baseline = candidates.find(route => route.mode === mode && geographicRoute(route))
    if (baseline) return withRole(lane, baseline, 'primary')
  }
}

export function withRole(lane: ReferenceLane, route: Route, role: RouteRole): MapRoute & Route {
  return { ...route, routeId: `router:${lane.id}:${role}:${route.routeId}`, laneId: lane.id, routeRole: role }
}

export async function loadRiskLaneRoutes(lanes: ReferenceLane[], graph: GraphNode[], avoided: string[]) {
  const nodes = laneRouteNodes(graph)
  const results = await Promise.allSettled(lanes.map(async lane => {
    const comparison = await compareLane(lane, nodes, avoided)
    const affectedSignatures = new Set(comparison.affected.map(routeSignature))
    const affected = (route: Route) => affectedSignatures.has(routeSignature(route))
    const baseline = comparison.baseline.filter(geographicRoute)
    // Prefer a disrupted mode for the representative line when there is one.
    const affectedBaseline = baseline.filter(affected)
    const primary = representativePrimary(lane, affectedBaseline, catalogRoutes(lane, nodes, affectedBaseline))
      ?? representativePrimary(lane, baseline, catalogRoutes(lane, nodes, baseline))
    if (!primary) return []
    const touchesAvoidance = affected(primary)
    const alternate = touchesAvoidance
      ? [...comparison.alternatives, ...comparison.landSubstitutions]
        .filter(route => geographicRoute(route) && routeSignature(route) !== routeSignature(primary))
        .sort((a, b) => Number(b.mode === primary.mode) - Number(a.mode === primary.mode)
          || a.metrics.transitDays - b.metrics.transitDays)[0]
      : undefined
    return [
      { ...primary, touchesAvoidance, deltaDays: 0 },
      ...alternate ? [{ ...withRole(lane, alternate, 'alternate'), deltaDays: alternate.metrics.transitDays - primary.metrics.transitDays }] : [],
    ]
  }))
  const loaded = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])
  const failure = results.find(result => result.status === 'rejected')
  if (!loaded.length && failure) throw failure.reason
  return loaded.flat()
}
