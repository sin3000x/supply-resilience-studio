import { anchors, endpointAnchor } from './scenarioCatalog'
import { routeSignature } from '../map/compare-model'
import type { MapRoute } from '../map/canvas-renderer'
import { routingModes, type GraphNode, type Route } from '../map/types'
import type { Anchor, Coordinates, Language, Mode, ReferenceLane, ReferencePath, RouteRole, SegmentTransportMode } from '../types'
import { multimodalDataService, nodeIdMap, type PrecomputedLaneRoute } from './multimodalDataService'

export function anchorGraphNode(anchor: Anchor | undefined): GraphNode | undefined {
  if (!anchor || anchor.lon === null || anchor.lat === null) return
  const { unlocode, iata } = anchor.codes
  const code = typeof unlocode === 'string' ? unlocode : typeof iata === 'string' ? iata : undefined
  return { id: anchor.id, type: anchor.kind, code, lon: anchor.lon, lat: anchor.lat,
    name_zh: anchor.name.zh, name_en: anchor.name.en }
}

function buildGraphNodeIndex(nodes: GraphNode[]) {
  const ids = nodeIdMap(nodes)
  const byId: ReadonlyMap<string, GraphNode> = new Map(nodes.map(node => [node.id, node]))
  const point = (id: string): GraphNode | undefined => {
    const anchor = Object.hasOwn(anchors, id) ? anchors[id] : undefined
    if (anchor?.kind === 'country') return
    const node = byId.get(ids.router(id))
    if (node) return node
    return anchorGraphNode(anchor)
  }
  return { ...ids, point, byId }
}

export type GraphNodeIndex = ReturnType<typeof buildGraphNodeIndex>

// Catalogs and search additions use immutable snapshots. A new array gets a new index.
const indexes = new WeakMap<GraphNode[], GraphNodeIndex>()
export function laneRouteNodes(nodes: GraphNode[]): GraphNodeIndex {
  let index = indexes.get(nodes)
  if (!index) {
    index = buildGraphNodeIndex(nodes)
    indexes.set(nodes, index)
  }
  return index
}

export function laneEndpoints(lane: ReferenceLane, nodes: GraphNodeIndex) {
  return { from: nodes.router(endpointAnchor(lane.origin)), to: nodes.router(endpointAnchor(lane.destination)) }
}

export function geographicRoute(route: MapRoute): route is MapRoute & Route {
  return Boolean(route.metrics) && !route.modeled && route.legs.length > 0
    && route.legs.every(leg => !leg.detourEstimated && leg.kind !== 'estimate' && (leg.geometry?.length ?? 0) > 1)
}

export function compareLane(lane: ReferenceLane, nodes: GraphNodeIndex, avoid: string[] = []) {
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
  nodes: GraphNodeIndex,
  candidates: Route[] = [],
  precomputed?: Record<string, PrecomputedLaneRoute>,
  role?: RouteRole,
): MapRoute[] {
  const { from, to } = laneEndpoints(lane, nodes)
  return Object.entries(lane.modes).flatMap(([key, data]) => {
    const mode = key as Mode
    const paths = role ? data.paths.filter(path => path.role === role) : data.paths
    return paths.map(path => {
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

export function candidateAnchors(route: Route, nodes: GraphNodeIndex): string[] {
  // The router orders represented passages alongside the gateways in nodeSequence.
  return [...new Set([...route.nodeSequence, ...route.chokepoints.map(cp => cp.id)].map(nodes.reference))]
}

export function routeRoleLabel(role: RouteRole, language: Language) {
  if (language === 'zh') {
    return role === 'primary' ? '主路线' : role === 'alternate' ? '主备选' : '次备选'
  }
  return role === 'primary' ? 'Primary' : role === 'alternate' ? 'Primary Alt' : 'Secondary Alt'
}

const GATEWAY_KINDS = new Set([
  'port',
  'airport',
  'hub_airport',
  'terminal',
  'rail-terminal',
  'border',
  'rail_border',
  'ferry_port',
])
const SKIP_RESOURCE_KINDS = new Set(['country', 'chokepoint', 'sea', 'sea_area', 'airspace'])
const LAND_BRIDGE_PAIRS = new Set([
  'port:AEFJR>port:AEJEA',
  'port:AEKLF>port:AEJEA',
  'port:AEJEA>port:AEFJR',
  'port:AEJEA>port:AEKLF',
])
const SEA_STOP_KINDS = new Set(['port', 'terminal', 'ferry_port'])
const AIR_STOP_KINDS = new Set(['airport', 'hub_airport'])

export function segmentTransportLabel(mode: SegmentTransportMode, language: Language) {
  if (language === 'zh') {
    return mode === 'sea' ? '海运' : mode === 'air' ? '空运' : mode === 'rail' ? '铁运' : '卡运'
  }
  return mode === 'sea' ? 'Sea' : mode === 'air' ? 'Air' : mode === 'rail' ? 'Rail' : 'Truck'
}

export function extractPathResourceSlots(
  path: ReferencePath,
  lane: ReferenceLane,
  mode: Mode,
  nodes: GraphNodeIndex,
): {
  gateways: { anchorId: string; kind: string }[]
  segments: { key: string; fromId: string; toId: string; mode: SegmentTransportMode }[]
} {
  const resolveKind = (id: string) =>
    (Object.hasOwn(anchors, id) ? anchors[id].kind : undefined)
    ?? nodes.point(id)?.type
    ?? (id.includes(':') ? id.split(':')[0] : '')

  const rawSequence = [endpointAnchor(lane.origin), ...path.anchors, endpointAnchor(lane.destination)]
  const stops: { id: string; kind: string }[] = []
  for (const id of rawSequence) {
    const kind = resolveKind(id)
    if (SKIP_RESOURCE_KINDS.has(kind)) continue
    const routerId = nodes.router(id)
    if (stops.length && nodes.router(stops[stops.length - 1].id) === routerId) continue
    stops.push({ id, kind })
  }

  const seenGateways = new Set<string>()
  const gateways: { anchorId: string; kind: string }[] = []
  for (const stop of stops) {
    if (!GATEWAY_KINDS.has(stop.kind)) continue
    const routerId = nodes.router(stop.id)
    if (seenGateways.has(routerId)) continue
    seenGateways.add(routerId)
    gateways.push({ anchorId: stop.id, kind: stop.kind })
  }

  const segments: { key: string; fromId: string; toId: string; mode: SegmentTransportMode }[] = []
  for (let i = 1; i < stops.length; i++) {
    const from = stops[i - 1]
    const to = stops[i]
    const key = `${from.id}>${to.id}`
    let segmentMode: SegmentTransportMode
    if (SEA_STOP_KINDS.has(from.kind) && SEA_STOP_KINDS.has(to.kind) && !LAND_BRIDGE_PAIRS.has(key)) {
      segmentMode = 'sea'
    } else if (AIR_STOP_KINDS.has(from.kind) && AIR_STOP_KINDS.has(to.kind)) {
      segmentMode = 'air'
    } else if (from.kind === 'rail-terminal' || (mode === 'rail' && (to.kind === 'port' || to.kind === 'rail-terminal'))) {
      segmentMode = 'rail'
    } else if (stops.length === 2 && (mode === 'sea' || mode === 'air' || mode === 'rail')) {
      segmentMode = mode
    } else {
      segmentMode = 'road'
    }
    segments.push({ key, fromId: from.id, toId: to.id, mode: segmentMode })
  }

  return { gateways, segments }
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

export async function loadRiskLaneRoutes(lanes: ReferenceLane[], graph?: GraphNode[]) {
  const precomputed = await multimodalDataService.laneGeometries()
  // Only a primary path without geometry needs the full graph to draw its schematic.
  const needsGraph = lanes.some(lane =>
    Object.values(lane.modes).some(mode =>
      mode.paths.some(path => path.role === 'primary' && !precomputed[path.id]?.legs.length),
    ),
  )
  const nodes = laneRouteNodes(graph ?? (needsGraph ? await multimodalDataService.nodes() : []))
  const seen = new Set<string>()
  const picked: MapRoute[] = []

  for (const lane of lanes) {
    const routes = catalogRoutes(lane, nodes, [], precomputed, 'primary')
    for (const route of routes) {
      if (route.legs.length === 0) continue
      const sig = `${lane.id}:${routeSignature(route)}`
      if (seen.has(sig)) continue
      seen.add(sig)
      picked.push({ ...route, touchesAvoidance: false })
    }
  }

  return picked
}
