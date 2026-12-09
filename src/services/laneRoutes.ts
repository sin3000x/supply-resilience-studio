import { anchors, endpointAnchor } from '../data/demoScenario'
import { routeSignature } from '../map/compare-model'
import type { MapRoute } from '../map/canvas-renderer'
import { routingModes, type GraphNode, type Route } from '../map/types'
import type { Coordinates, Language, Mode, ReferenceLane, RouteRole } from '../types'
import { multimodalDataService, nodeIdMap, routeBlocked } from './multimodalDataService'

const kmPerDay: Record<Mode, number> = {
  sea: 650, air: 9500, rail: 920, road: 700, 'sea-air': 1100, 'sea-land': 650, local: 350,
}
const isPassage = (kind: string) => ['chokepoint', 'airspace', 'border', 'rail_border', 'border-crossing'].includes(kind)

export function laneRouteNodes(nodes: GraphNode[]) {
  const ids = nodeIdMap(nodes)
  const graph = new Map(nodes.map(node => [node.id, node]))
  const point = (id: string): GraphNode | undefined => {
    const anchor = Object.hasOwn(anchors, id) ? anchors[id] : undefined
    if (anchor?.kind === 'country') return
    const node = graph.get(ids.router(id))
    if (node) return node
    if (anchor && anchor.lon !== null && anchor.lat !== null) {
      return { id, type: anchor.kind, lon: anchor.lon, lat: anchor.lat, name_zh: anchor.name.zh, name_en: anchor.name.en }
    }
  }
  return { ...ids, point }
}

type LaneNodes = ReturnType<typeof laneRouteNodes>

function distance([a, b]: Coordinates, [c, d]: Coordinates) {
  const rad = Math.PI / 180
  const h = Math.sin((d - b) * rad / 2) ** 2 + Math.cos(b * rad) * Math.cos(d * rad) * Math.sin((c - a) * rad / 2) ** 2
  return Math.round(12742 * Math.asin(Math.sqrt(Math.min(1, h))))
}

export function laneEndpoints(lane: ReferenceLane, nodes: LaneNodes) {
  return { from: nodes.router(endpointAnchor(lane.origin)), to: nodes.router(endpointAnchor(lane.destination)) }
}

export function geographicRoute(route: Route) {
  return !route.modeled && route.legs.length > 0
    && route.legs.every(leg => !leg.detourEstimated && leg.kind !== 'estimate' && (leg.geometry?.length ?? 0) > 1)
}

export function compareLane(lane: ReferenceLane, nodes: LaneNodes, avoid: string[] = []) {
  const { from, to } = laneEndpoints(lane, nodes)
  return multimodalDataService.compare({ from, to, modes: routingModes, via: [], avoid })
}

function schematicRoute(mode: Mode, stops: GraphNode[]): Route {
  const legs = stops.slice(1).map((to, i) => {
    const from = stops[i]
    const geometry: Coordinates[] = [[from.lon, from.lat], [to.lon, to.lat]]
    return { kind: 'estimate', mode, from: from.id, to: to.id, geometry, distanceKm: distance(geometry[0], geometry[1]) }
  })
  const distanceKm = legs.reduce((total, leg) => total + leg.distanceKm, 0)
  return {
    routeId: '', mode, legs, nodeSequence: stops.map(node => node.id), waypoints: stops, modeled: true,
    chokepoints: [...new Map(stops.filter(node => isPassage(node.type)).map(node => [node.id, node])).values()],
    metrics: { distanceKm, transitDays: distanceKm / kmPerDay[mode], costIndex: 0 },
  }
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
        ...(matched ?? schematicRoute(mode, stops)),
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

export function representativePrimary(lane: ReferenceLane, candidates: Route[], matched: MapRoute[], modeFilter: Mode | 'all' = 'all'): MapRoute | undefined {
  for (const [mode, data] of Object.entries(lane.modes)) {
    if ((modeFilter !== 'all' && mode !== modeFilter) || !data.paths.some(path => path.role === 'primary')) continue
    const exact = matched.find(route => route.mode === mode && route.routeRole === 'primary' && geographicRoute(route))
    if (exact) return exact
    const baseline = candidates.find(route => route.mode === mode && geographicRoute(route))
    if (baseline) return withRole(lane, baseline, 'primary')
  }
}

export function withRole(lane: ReferenceLane, route: Route, role: RouteRole): MapRoute {
  return { ...route, routeId: `router:${lane.id}:${role}:${route.routeId}`, laneId: lane.id, routeRole: role }
}

export async function loadRiskLaneRoutes(lanes: ReferenceLane[], graph: GraphNode[], avoided: string[]) {
  const nodes = laneRouteNodes(graph)
  const spaces = avoided.length ? await multimodalDataService.layer('airspace').catch(() => []) : []
  const results = await Promise.all(lanes.map(async lane => {
    const comparison = await compareLane(lane, nodes, avoided).catch(() => undefined)
    if (!comparison) return []
    const blocked = [...new Set([...avoided, ...comparison.avoid].map(nodes.router))]
    const affectedSignatures = new Set(comparison.affected.map(routeSignature))
    const affected = (route: Route) => affectedSignatures.has(routeSignature(route)) || routeBlocked(route, blocked, spaces).length > 0
    const baseline = comparison.baseline.filter(geographicRoute)
    // Prefer a disrupted mode for the representative line when there is one.
    const affectedBaseline = baseline.filter(affected)
    const primary = representativePrimary(lane, affectedBaseline, catalogRoutes(lane, nodes, affectedBaseline))
      ?? representativePrimary(lane, baseline, catalogRoutes(lane, nodes, baseline))
    if (!primary) return []
    const touchesAvoidance = affected(primary)
    const alternate = touchesAvoidance
      ? [...comparison.alternatives, ...comparison.landSubstitutions, ...baseline]
        .filter(route => geographicRoute(route) && !affected(route) && routeSignature(route) !== routeSignature(primary))
        .sort((a, b) => Number(b.mode === primary.mode) - Number(a.mode === primary.mode)
          || a.metrics.transitDays - b.metrics.transitDays)[0]
      : undefined
    return [
      { ...primary, touchesAvoidance, deltaDays: 0 },
      ...alternate ? [{ ...withRole(lane, alternate, 'alternate'), deltaDays: alternate.metrics.transitDays - primary.metrics.transitDays }] : [],
    ]
  }))
  return results.flat()
}
