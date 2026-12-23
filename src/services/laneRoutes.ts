import { anchors, endpointAnchor } from './scenarioCatalog'
import { routeSignature } from '../map/compare-model'
import type { MapRoute } from '../map/canvas-renderer'
import { routingModes, type GraphNode, type Route } from '../map/types'
import type { Anchor, Coordinates, Language, Mode, ReferenceLane, RouteRole } from '../types'
import { multimodalDataService, nodeIdMap, type PrecomputedLaneRoute } from './multimodalDataService'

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

export function catalogRoutes(
  lane: ReferenceLane,
  nodes: LaneNodes,
  candidates: Route[] = [],
  precomputed?: Record<string, PrecomputedLaneRoute>,
): MapRoute[] {
  const { from, to } = laneEndpoints(lane, nodes)
  return Object.entries(lane.modes).flatMap(([key, data]) => {
    const mode = key as Mode
    return data.paths.map(path => {
      const pre = precomputed?.[path.id]
      if (pre && pre.legs.length > 0) {
        return {
          ...pre,
          modeled: false,
          routeId: `catalog:${lane.id}:${mode}:${path.id}`,
          laneId: lane.id,
          routeRole: path.role,
          catalogPathId: path.id,
        }
      }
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
  if (language === 'zh') {
    return role === 'primary' ? '主路线' : role === 'alternate' ? '主备选' : '次备选'
  }
  return role === 'primary' ? 'Primary' : role === 'alternate' ? 'Primary Alt' : 'Secondary Alt'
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

export async function loadRiskLaneRoutes(lanes: ReferenceLane[], graph: GraphNode[]) {
  const nodes = laneRouteNodes(graph)
  const precomputed = await multimodalDataService.laneGeometries()
  const seen = new Set<string>()
  const picked: MapRoute[] = []

  for (const lane of lanes) {
    const routes = catalogRoutes(lane, nodes, [], precomputed)
    const destAnchor = endpointAnchor(lane.destination)

    // Sea: keep one clean trunk per lane.
    // - Egypt (EGCAI) via Red Sea / SAJED
    // - Dubai (AEDXB) & Gulf markets via AEJEA -> Dubai HUB (schematic arrows fan out from AEDXB)
    const seaData = lane.modes.sea
    if (seaData) {
      const seaPrimaries = seaData.paths.filter(path => path.role === 'primary')
      const preferredSeaPath = destAnchor === 'city:EGCAI'
        ? seaPrimaries.find(path => path.anchors.includes('port:SAJED'))
        : seaPrimaries.find(path => path.anchors.includes('port:AEJEA') && path.anchors.includes('city:AEDXB'))
      const seaRoute = routes.find(r => r.mode === 'sea' && r.catalogPathId === (preferredSeaPath?.id ?? seaPrimaries[0]?.id))
      if (seaRoute && seaRoute.legs.length > 0) {
        const sig = routeSignature(seaRoute)
        if (!seen.has(sig)) {
          seen.add(sig)
          picked.push({ ...seaRoute, touchesAvoidance: false })
        }
      }
    }

    // Air: keep one clean direct primary route per lane
    const airData = lane.modes.air
    if (airData) {
      const firstPrimary = airData.paths.find(path => path.role === 'primary')
      const airRoute = routes.find(r => r.mode === 'air' && r.catalogPathId === firstPrimary?.id)
      if (airRoute && airRoute.legs.length > 0) {
        const sig = routeSignature(airRoute)
        if (!seen.has(sig)) {
          seen.add(sig)
          picked.push({ ...airRoute, touchesAvoidance: false })
        }
      }
    }
  }

  return picked
}
