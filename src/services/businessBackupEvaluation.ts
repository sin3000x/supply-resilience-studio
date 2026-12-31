import { transportChain } from '../map/mode-labels'
import { legDistance, resolveCountry, scoreBusinessLegs } from './businessRouteMetrics'
import { anchors, countryDestinationName, endpointAnchor } from './scenarioCatalog'
import { type GraphNodeIndex, catalogRoutes, extractPathResourceSlots, laneRouteNodes, routeRoleLabel } from './laneRoutes'
import type { PrecomputedLaneRoute } from './multimodalDataService'
import { nodeName } from './multimodalDataService'
import { buildCompareModel, routeSignature } from '../map/compare-model'
import { segmentsInsideRings } from '../map/map-geometry'
import { spaceRings, unwrapMxs } from '../map/mercator'
import type {
  AirspaceGeometry,
  BusinessRouteMeta,
  CompareRoute,
  GraphNode,
  MapLeg,
  Route,
  RouteParamOverrides,
  RouteQuery,
} from '../map/types'
import type { Language, Mode, ReferenceLane, ReferencePath, RouteRole } from '../types'

type CompareModel = ReturnType<typeof buildCompareModel>
export { scoreBusinessLegs } from './businessRouteMetrics'

export type BusinessBlocker = BusinessRouteMeta['blockedBy'][number]
export function resourcesPending(rr: BusinessResourceReadiness) {
  return rr.filledCustoms < rr.totalGateways || rr.filledSegments < rr.totalSegments
}

export type BusinessResourceReadiness = BusinessRouteMeta['resourceReadiness']

export interface EvaluatedBusinessRoute {
  path: ReferencePath
  laneId: string
  mode: Mode
  role: RouteRole
  stopChain: string
  availability: 'available' | 'blocked'
  blockedBy: BusinessBlocker[]
  resourceReadiness: BusinessResourceReadiness
  route: CompareRoute
  matchedSystemRouteId?: string
  systemComparisonRoute?: CompareRoute
  systemComparisonScope?: 'same-mode' | 'overall'
  deltaDaysVsSystem: number | null
  deltaKmVsSystem: number | null
  costRatioVsSystem: number | null
}

export type BusinessBackupVerdict =
  | 'no-lane'
  | 'no-backups'
  | 'all-backups-blocked'
  | 'partial-backups-available'
  | 'all-backups-available'

export interface BusinessBackupEvaluation {
  lane?: ReferenceLane
  items: EvaluatedBusinessRoute[]
  backups: EvaluatedBusinessRoute[]
  primaries: EvaluatedBusinessRoute[]
  totalBackups: number
  availableBackups: number
  blockedBackups: number
  totalPrimaries: number
  availablePrimaries: number
  blockedPrimaries: number
  bestAvailableBackup?: EvaluatedBusinessRoute
  bestSystemRoute?: CompareRoute
  verdict: BusinessBackupVerdict
  backupStatusByMode: Map<string, { total: number; available: number; blocked: number }>
  matchedBusinessBySystemRouteId: Map<string, { pathId: string; role: RouteRole }>
}

export function findMatchingLane(
  query: Pick<RouteQuery, 'from' | 'to'>,
  lanes: ReferenceLane[],
  nodes: GraphNode[],
): ReferenceLane | undefined {
  if (!query.from || !query.to) return undefined
  const laneNodes = laneRouteNodes(nodes)
  const fromRouter = laneNodes.router(query.from)
  const toRouter = laneNodes.router(query.to)
  const fromRef = laneNodes.reference(query.from)
  const toRef = laneNodes.reference(query.to)

  return lanes.find((lane) => {
    const oAnchor = endpointAnchor(lane.origin)
    const dAnchor = endpointAnchor(lane.destination)
    const oMatch =
      laneNodes.router(oAnchor) === fromRouter ||
      oAnchor === fromRef ||
      oAnchor.split(':').at(-1) === query.from
    const dMatch =
      laneNodes.router(dAnchor) === toRouter ||
      dAnchor === toRef ||
      dAnchor.split(':').at(-1) === query.to
    return oMatch && dMatch
  })
}

function prepareAvoidance(avoidIds: string[], laneNodes: GraphNodeIndex, spaces: AirspaceGeometry[]) {
  if (!avoidIds.length) return undefined
  const routerSet = new Set<string>()
  const refSet = new Set<string>()
  const countries = new Set<string>()
  for (const id of avoidIds) {
    if (!id) continue
    routerSet.add(laneNodes.router(id))
    refSet.add(id)
    refSet.add(laneNodes.reference(id))
    if (/^[A-Z]{2}$/.test(id)) countries.add(id)
    if (id.startsWith('country:')) {
      countries.add(id.slice('country:'.length))
    }
  }
  const spacesById = new Map(spaces.map(space => [space.id, space]))
  const avoidedSpaces = spaces.filter(space =>
    routerSet.has(space.id) || refSet.has(space.id) || refSet.has(laneNodes.reference(space.id)),
  )
  return { routerSet, refSet, countries, spacesById, avoidedSpaces, laneNodes }
}

function blockerLabel(
  id: string,
  laneNodes: GraphNodeIndex,
  spacesById: Map<string, AirspaceGeometry>,
  language: Language,
): string {
  const refId = laneNodes.reference(id)
  if (Object.hasOwn(anchors, id)) return anchors[id].name[language]
  if (Object.hasOwn(anchors, refId)) return anchors[refId].name[language]
  const node = laneNodes.byId.get(id) ?? laneNodes.byId.get(laneNodes.router(id))
  if (node) return nodeName(node, language)
  const space = spacesById.get(id) ?? spacesById.get(laneNodes.router(id))
  if (space) return nodeName(space, language)
  return id
}

function detectPathBlockers(
  path: ReferencePath,
  legs: MapLeg[],
  chokepoints: Route['chokepoints'],
  nodeSequence: string[],
  avoidance: ReturnType<typeof prepareAvoidance>,
  language: Language,
): BusinessBlocker[] {
  if (!avoidance) return []
  const { routerSet, refSet, countries, spacesById, avoidedSpaces, laneNodes } = avoidance
  const found = new Map<string, BusinessBlocker>()

  const addBlocker = (id: string) => {
    const key = laneNodes.reference(id)
    if (found.has(key)) return
    found.set(key, {
      id: key,
      label: blockerLabel(id, laneNodes, spacesById, language),
    })
  }

  const isAvoided = (id: string) =>
    routerSet.has(laneNodes.router(id)) || refSet.has(id) || refSet.has(laneNodes.reference(id))

  for (const id of path.anchors) if (isAvoided(id)) addBlocker(id)
  for (const { id } of chokepoints) if (isAvoided(id)) addBlocker(id)
  for (const id of nodeSequence) {
    if (isAvoided(id)) {
      addBlocker(id)
    } else if (countries.size) {
      const country = resolveCountry(laneNodes.router(id), laneNodes.byId)
        ?? resolveCountry(laneNodes.reference(id), laneNodes.byId)
      if (country && countries.has(country)) addBlocker(`country:${country}`)
    }
  }

  if (avoidedSpaces.length > 0) {
    for (const leg of legs) {
      if (leg.mode !== 'air' || !leg.geometry || leg.geometry.length < 2) continue
      const unwrapped = unwrapMxs(leg.geometry)
      for (const space of avoidedSpaces) {
        const rings = spaceRings(space)
        if (rings.length > 0 && segmentsInsideRings(unwrapped, rings).length > 0) {
          addBlocker(space.id)
        }
      }
    }
  }

  return [...found.values()]
}

function buildStopChain(
  nodeSequence: string[],
  waypoints: Route['waypoints'],
  laneNodes: GraphNodeIndex,
  language: Language,
): string {
  const wpById = new Map(waypoints.map((wp) => [wp.id, wp]))
  return nodeSequence
    .map((id, index) => {
      if (index === nodeSequence.length - 1) {
        const destCountry = countryDestinationName(laneNodes.reference(id), language)
        if (destCountry) return destCountry
      }
      const wp = wpById.get(id)
      if (wp) return nodeName(wp, language)
      const refId = laneNodes.reference(id)
      if (Object.hasOwn(anchors, refId)) return anchors[refId].name[language]
      const node = laneNodes.byId.get(laneNodes.router(id))
      return node ? nodeName(node, language) : id
    })
    .join(' → ')
}

function gatewayKey(route: { nodeSequence: string[] }, laneNodes: GraphNodeIndex): string {
  return route.nodeSequence.map(laneNodes.router).join('|')
}

const ROLE_ORDER: Record<RouteRole, number> = {
  alternate: 0,
  secondary_alternate: 1,
  primary: 2,
}

export type RouteObjective = 'fastest' | 'cheapest'

export function compareMetrics(a: CompareRoute, b: CompareRoute, objective: RouteObjective) {
  const time = a.metrics.transitDays - b.metrics.transitDays
  const cost = a.metrics.costIndex - b.metrics.costIndex
  return objective === 'cheapest' ? cost || time : time || cost
}

// The catalog remains browsable before any modes are selected.
function matchesItinerary(legs: MapLeg[], query: RouteQuery, nodes: GraphNodeIndex) {
  const matchesMode = (part: MapLeg[], modes: string[]) => {
    const trunks = part.filter(leg => leg.mode !== 'road' && leg.mode !== 'local')
    if (!trunks.length) return modes.includes('road')
    return trunks.every(leg => modes.includes(leg.mode)) &&
      (new Set(trunks.map(leg => leg.mode)).size === 1 || modes.includes('road'))
  }
  let start = 0
  for (const [i, id] of [...query.via, query.to].entries()) {
    const end = i === query.via.length ? legs.length - 1
      : legs.findIndex((leg, j) => j >= start && nodes.router(leg.to) === nodes.router(id))
    if (end < start) return false
    const modes = query.segmentModes ? [query.segmentModes[i]] : query.modes
    if (modes.length && !matchesMode(legs.slice(start, end + 1), modes)) return false
    start = end + 1
  }
  return true
}

export function evaluateBusinessLane({
  objective = 'fastest',
  query,
  lanes,
  nodes,
  precomputed,
  comparisonModel,
  systemRoutes,
  avoidIds: explicitAvoidIds,
  spaces = [],
  overrides,
  language,
}: {
  objective?: RouteObjective
  query: RouteQuery
  lanes: ReferenceLane[]
  nodes: GraphNode[]
  precomputed?: Record<string, PrecomputedLaneRoute>
  comparisonModel?: CompareModel
  systemRoutes?: CompareRoute[]
  avoidIds?: string[]
  spaces?: AirspaceGeometry[]
  overrides?: RouteParamOverrides
  language: Language
}): BusinessBackupEvaluation {
  const laneNodes = laneRouteNodes(nodes)
  const nodesById = laneNodes.byId
  const lane = findMatchingLane(query, lanes, nodes)

  const systemDisrupted = systemRoutes ?? comparisonModel?.disruptedRoutes ?? []
  const ranked = [...systemDisrupted].sort((a, b) => compareMetrics(a, b, objective))
  const bestSystemRoute = ranked[0]

  if (!lane) {
    return {
      lane: undefined,
      items: [],
      backups: [],
      primaries: [],
      totalBackups: 0,
      availableBackups: 0,
      blockedBackups: 0,
      totalPrimaries: 0,
      availablePrimaries: 0,
      blockedPrimaries: 0,
      bestSystemRoute,
      verdict: 'no-lane',
      backupStatusByMode: new Map(),
      matchedBusinessBySystemRouteId: new Map(),
    }
  }

  const avoidIds = [...new Set([...query.avoid, ...(explicitAvoidIds ?? comparisonModel?.avoidIds ?? [])])]
  const avoidance = prepareAvoidance(avoidIds, laneNodes, spaces)
  const standardModes = new Set<string>(['sea', 'air', 'rail', 'road', 'sea-land', 'sea-air', 'local'])
  const candidates: Route[] = systemDisrupted.filter(
    (route): route is CompareRoute & Route<Mode> => standardModes.has(route.mode),
  )
  const renderedRoutes = catalogRoutes(lane, laneNodes, candidates, precomputed)
  const renderedByPathId = new Map(
    renderedRoutes.map((route) => [route.catalogPathId ?? '', route]),
  )

  const bestByMode = new Map<string, CompareRoute>()
  const systemByGatewayKey = new Map<string, CompareRoute>()
  for (const sysRoute of ranked) {
    const chain = transportChain(sysRoute).key
    if (!bestByMode.has(chain)) bestByMode.set(chain, sysRoute)
    const key = `${chain}|${gatewayKey(sysRoute, laneNodes)}`
    if (!systemByGatewayKey.has(key)) systemByGatewayKey.set(key, sysRoute)
  }

  const matchedBusinessBySystemRouteId = new Map<string, { pathId: string; role: RouteRole }>()
  const items: EvaluatedBusinessRoute[] = []

  for (const [modeKey, modeData] of Object.entries(lane.modes)) {
    if (!modeData) continue
    const mode = modeKey as Mode
    for (const path of modeData.paths) {
      const rendered = renderedByPathId.get(path.id)
      const slots = extractPathResourceSlots(path, lane, mode, laneNodes)
      const legs: MapLeg[] = (rendered?.legs ?? []).map(leg => {
        if (leg.kind !== 'catalog') return leg
        const segment = slots.segments.find(s => laneNodes.router(s.fromId) === laneNodes.router(leg.from) &&
          laneNodes.router(s.toId) === laneNodes.router(leg.to))
        return segment ? { ...leg, mode: segment.mode } : leg
      })
      const itinerary = rendered?.modeled || !legs.length
        ? slots.segments.map(s => ({ from: s.fromId, to: s.toId, mode: s.mode, kind: 'catalog' }))
        : legs
      if (path.role !== 'primary' && !matchesItinerary(itinerary, query, laneNodes)) continue
      const nodeSequence = rendered?.nodeSequence ?? []
      const waypoints = rendered?.waypoints ?? []
      const chokepoints = rendered?.chokepoints ?? []

      const metrics = scoreBusinessLegs(legs, overrides, nodesById)
      const blockedBy = detectPathBlockers(path, legs, chokepoints, nodeSequence, avoidance, language)
      const availability: 'available' | 'blocked' = blockedBy.length > 0 ? 'blocked' : 'available'

      const filledCustoms = slots.gateways.filter(
        (gw) => (path.resources?.customs?.[gw.anchorId]?.length ?? 0) > 0,
      ).length
      const filledSegments = slots.segments.filter(
        (seg) => (path.resources?.segments?.[seg.key]?.length ?? 0) > 0,
      ).length
      const totalSlots = slots.gateways.length + slots.segments.length
      const filledTotal = filledCustoms + filledSegments
      const resourceReadiness: BusinessResourceReadiness = {
        filledCustoms,
        totalGateways: slots.gateways.length,
        filledSegments,
        totalSegments: slots.segments.length,
        status:
          totalSlots > 0 && filledTotal === totalSlots
            ? 'ready'
            : filledTotal > 0
              ? 'partial'
              : 'unconfigured',
      }

      const stopChain = buildStopChain(nodeSequence, waypoints, laneNodes, language)
      const rolePrefix = routeRoleLabel(path.role, language)

      const routeId = `biz::${path.id}`
      const baseCompareRoute: CompareRoute = {
        routeId,
        rawRouteId: path.id,
        mode,
        legs: legs.map((leg) => ({ ...leg, distanceKm: legDistance(leg) })),
        nodeSequence,
        waypoints,
        chokepoints,
        metrics,
        modeled: rendered?.modeled,
        catalogPathId: path.id,
        laneId: lane.id,
        touchesAvoidance: availability === 'blocked',
        compareGroup: availability === 'blocked' ? 'baseline' : 'disrupted',
        compareRole: availability === 'blocked' ? 'baseline-affected' : 'unchanged',
        isAffected: availability === 'blocked',
        signature: '',
        businessMeta: {
          pathId: path.id,
          laneId: lane.id,
          role: path.role,
          availability,
          blockedBy,
          resourceReadiness,
        },
        label: `${rolePrefix} · ${stopChain}`,
      }
      baseCompareRoute.signature = routeSignature(baseCompareRoute)

      const chain = transportChain({ mode, legs: itinerary }).key
      baseCompareRoute.gatewayChain = chain
      const gKey = `${chain}|${gatewayKey(baseCompareRoute, laneNodes)}`
      const matchedSys = systemByGatewayKey.get(gKey)
      if (path.role !== 'primary' && matchedSys && !matchedBusinessBySystemRouteId.has(matchedSys.routeId)) {
        matchedBusinessBySystemRouteId.set(matchedSys.routeId, { pathId: path.id, role: path.role })
      }

      const sameModeBest = bestByMode.get(chain)
      const systemComparisonRoute = sameModeBest ?? bestSystemRoute
      const systemComparisonScope = sameModeBest
        ? 'same-mode'
        : bestSystemRoute
          ? 'overall'
          : undefined

      const deltaDaysVsSystem = systemComparisonRoute
        ? +(metrics.transitDays - systemComparisonRoute.metrics.transitDays).toFixed(1)
        : null
      const deltaKmVsSystem = systemComparisonRoute
        ? +(metrics.distanceKm - systemComparisonRoute.metrics.distanceKm).toFixed(1)
        : null
      const costRatioVsSystem =
        systemComparisonRoute && systemComparisonRoute.metrics.costIndex > 0
          ? +(metrics.costIndex / systemComparisonRoute.metrics.costIndex).toFixed(2)
          : null

      items.push({
        path,
        laneId: lane.id,
        mode,
        role: path.role,
        stopChain,
        availability,
        blockedBy,
        resourceReadiness,
        route: baseCompareRoute,
        matchedSystemRouteId: matchedSys?.routeId,
        systemComparisonRoute,
        systemComparisonScope,
        deltaDaysVsSystem,
        deltaKmVsSystem,
        costRatioVsSystem,
      })
    }
  }

  items.sort(
    (a, b) =>
      ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
      Number(a.availability === 'blocked') - Number(b.availability === 'blocked') ||
      a.route.metrics.transitDays - b.route.metrics.transitDays ||
      a.route.metrics.costIndex - b.route.metrics.costIndex,
  )

  const backups = items.filter((item) => item.role !== 'primary')
  const primaries = items.filter((item) => item.role === 'primary')
  const availableBackups = backups.filter((item) => item.availability === 'available').length
  const blockedBackups = backups.length - availableBackups
  const availablePrimaries = primaries.filter((item) => item.availability === 'available').length
  const blockedPrimaries = primaries.length - availablePrimaries
  const bestAvailableBackup = [...backups]
    .filter((item) => item.availability === 'available')
    .sort((a, b) => compareMetrics(a.route, b.route, objective))[0]

  const backupStatusByMode = new Map<string, { total: number; available: number; blocked: number }>()
  for (const item of backups) {
    const chain = transportChain(item.route).key
    const entry = backupStatusByMode.get(chain) ?? { total: 0, available: 0, blocked: 0 }
    entry.total++
    if (item.availability === 'available') entry.available++
    else entry.blocked++
    backupStatusByMode.set(chain, entry)
  }

  const verdict: BusinessBackupVerdict =
    backups.length === 0
      ? 'no-backups'
      : availableBackups === 0
        ? 'all-backups-blocked'
        : blockedBackups === 0
          ? 'all-backups-available'
          : 'partial-backups-available'

  return {
    lane,
    items,
    backups,
    primaries,
    totalBackups: backups.length,
    availableBackups,
    blockedBackups,
    totalPrimaries: primaries.length,
    availablePrimaries,
    blockedPrimaries,
    bestAvailableBackup,
    bestSystemRoute,
    verdict,
    backupStatusByMode,
    matchedBusinessBySystemRouteId,
  }
}

export function recheckBusinessRoute(
  option: CompareRoute,
  lanes: ReferenceLane[],
  nodes: GraphNode[],
  avoid: string[],
  spaces: AirspaceGeometry[] = [],
  language: Language = 'zh',
): 'available' | 'affected' | 'unconfirmed' {
  const pathId = option.businessMeta?.pathId ?? option.catalogPathId
  const laneId = option.businessMeta?.laneId ?? option.laneId
  if (!pathId || !laneId) return 'unconfirmed'
  const lane = lanes.find((item) => item.id === laneId)
  if (!lane) return 'unconfirmed'
  let path: ReferencePath | undefined
  for (const modeData of Object.values(lane.modes)) {
    const match = modeData?.paths.find((item) => item.id === pathId)
    if (match) {
      path = match
      break
    }
  }
  if (!path) return 'unconfirmed'
  const laneNodes = laneRouteNodes(nodes)
  const avoidance = prepareAvoidance(avoid, laneNodes, spaces)
  const blockers = detectPathBlockers(path, option.legs, option.chokepoints, option.nodeSequence, avoidance, language)
  return blockers.length > 0 ? 'affected' : 'available'
}
