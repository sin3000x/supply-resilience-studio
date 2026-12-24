import { anchors, countryDestinationName, endpointAnchor } from './scenarioCatalog'
import { catalogRoutes, extractPathResourceSlots, laneRouteNodes, routeRoleLabel } from './laneRoutes'
import type { PrecomputedLaneRoute } from './multimodalDataService'
import { nodeName } from './multimodalDataService'
import { buildCompareModel, routeSignature } from '../map/compare-model'
import { segmentsInsideRings } from '../map/map-geometry'
import { spaceRings, unwrapMxs } from '../map/mercator'
import type {
  AirspaceGeometry,
  CalculationItem,
  CompareRoute,
  GraphNode,
  Leg,
  Route,
  RouteBreakdown,
  RouteModelParams,
  RouteParamOverrides,
  RouteQuery,
} from '../map/types'
import type { Language, Mode, ReferenceLane, ReferencePath, RouteRole } from '../types'

type CompareModel = ReturnType<typeof buildCompareModel>
type MapLeg = Omit<Leg, 'distanceKm'> & { distanceKm?: number; schematicArrow?: boolean }

export type BusinessBlocker = { id: string; label: string }

export interface BusinessResourceReadiness {
  filledCustoms: number
  totalGateways: number
  filledSegments: number
  totalSegments: number
  status: 'ready' | 'partial' | 'unconfigured'
}

export interface EvaluatedBusinessRoute {
  path: ReferencePath
  laneId: string
  mode: Mode
  role: RouteRole
  basis: ReferenceLane['basis']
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

const GCC_COUNTRIES = new Set(['AE', 'SA', 'QA', 'KW', 'BH', 'OM'])

const DEFAULT_COST_VALUES: Record<string, number> = {
  'mode.sea.speedKmh': 35,
  'mode.sea.fixedDwellDays': 3.5,
  'mode.sea.costPer1000Km': 1.0,
  'mode.sea.baseCost': 1.5,
  'mode.air.speedKmh': 820,
  'mode.air.fixedDwellDays': 1.2,
  'mode.air.costPer1000Km': 14.0,
  'mode.air.baseCost': 4.0,
  'mode.rail.speedKmh': 45,
  'mode.rail.fixedDwellDays': 2.5,
  'mode.rail.costPer1000Km': 3.2,
  'mode.rail.baseCost': 2.0,
  'mode.road.speedKmh': 55,
  'mode.road.fixedDwellDays': 0.35,
  'mode.road.costPer1000Km': 4.5,
  'mode.road.baseCost': 0.4,
  'border.cnhk.days': 0.35,
  'border.cnhk.cost': 0.4,
  'border.gcc.days': 0.65,
  'border.gcc.cost': 0.85,
  'border.default.days': 1.15,
  'border.default.cost': 1.45,
  'transfer.dwellDays': 0.8,
  'transfer.costIndex': 1.5,
}

const LOCAL_PROFILE = {
  speedKmh: 40,
  fixedDwellDays: 0.3,
  costPer1000Km: 2.0,
  baseCost: 0.3,
}

const FIXED_LABELS: Record<string, string> = {
  sea: '港务与清关',
  air: '货站与清关',
  rail: '场站作业',
  road: '装卸作业',
}

function buildEffectiveParams(
  params?: RouteModelParams,
  overrides?: RouteParamOverrides,
): Record<string, number> {
  const merged: Record<string, number> = { ...DEFAULT_COST_VALUES }
  if (params?.groups) {
    for (const group of params.groups) {
      for (const param of group.params) {
        if (Number.isFinite(param.default)) merged[param.key] = param.default
      }
    }
  }
  if (overrides) {
    for (const [key, value] of Object.entries(overrides)) {
      if (Number.isFinite(value)) merged[key] = value
    }
  }
  return merged
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180
  const dLat = (b[1] - a[1]) * rad
  const dLon = (b[0] - a[0]) * rad
  const sinLat = Math.sin(dLat / 2)
  const sinLon = Math.sin(dLon / 2)
  const h = sinLat * sinLat + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * sinLon * sinLon
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

function resolveCountry(id: string, nodesById: Map<string, GraphNode>): string | undefined {
  const direct = nodesById.get(id)?.country
  if (direct && /^[A-Z]{2}$/.test(direct)) return direct
  const anchor = Object.hasOwn(anchors, id) ? anchors[id] : undefined
  const unlocode = typeof anchor?.codes?.unlocode === 'string' ? anchor.codes.unlocode : undefined
  if (unlocode && unlocode.length >= 2 && /^[A-Z]{2}/.test(unlocode)) return unlocode.slice(0, 2)
  const match = /^(?:city|port|airport|terminal|rail-terminal|border|country):([A-Z]{2})/.exec(id)
  if (match) return match[1]
  if (/^[A-Z]{2}[A-Z0-9]{3}$/.test(id)) return id.slice(0, 2)
  return undefined
}

function borderPenalty(
  fromCountry: string | undefined,
  toCountry: string | undefined,
  effective: Record<string, number>,
): { days: number; cost: number; types: string[] } {
  if (!fromCountry || !toCountry || fromCountry === toCountry) {
    return { days: 0, cost: 0, types: [] }
  }
  let type = 'default'
  if ([fromCountry, toCountry].sort().join('-') === 'CN-HK') type = 'cnhk'
  else if (GCC_COUNTRIES.has(fromCountry) && GCC_COUNTRIES.has(toCountry)) type = 'gcc'
  return {
    days: effective[`border.${type}.days`] ?? DEFAULT_COST_VALUES[`border.${type}.days`],
    cost: effective[`border.${type}.cost`] ?? DEFAULT_COST_VALUES[`border.${type}.cost`],
    types: [type],
  }
}

function sumItems(items: CalculationItem[]): number {
  return items.reduce((total, item) => total + item.value, 0)
}

function legDistance(leg: MapLeg): number {
  if (Number.isFinite(leg.distanceKm) && (leg.distanceKm ?? 0) >= 0) return +(leg.distanceKm as number).toFixed(1)
  if (!leg.geometry || leg.geometry.length < 2) return 0
  let total = 0
  for (let i = 1; i < leg.geometry.length; i++) {
    total += haversineKm(leg.geometry[i - 1], leg.geometry[i])
  }
  return +total.toFixed(1)
}

export function scoreBusinessLegs(
  legs: MapLeg[],
  params?: RouteModelParams,
  overrides?: RouteParamOverrides,
  nodesById: Map<string, GraphNode> = new Map(),
): Route['metrics'] {
  const effective = buildEffectiveParams(params, overrides)
  const details: RouteBreakdown['legs'] = []
  let totalDist = 0
  let totalDays = 0
  let totalCost = 0
  let mainLegIndex = 0
  let prevMainMode: string | null = null

  const fixedItem = (label: string, key: string): CalculationItem => {
    const value = effective[key] ?? DEFAULT_COST_VALUES[key] ?? 0
    return { label, value, expr: String(value), params: [key] }
  }

  for (const leg of legs) {
    const isDrayage = leg.kind === 'drayage' || leg.kind === 'distribution'
    const isMain = leg.kind !== 'drayage'
    const isTransfer = isMain && mainLegIndex > 0
    const prevModeForLeg = prevMainMode
    if (isMain) {
      mainLegIndex++
      prevMainMode = leg.mode
    }

    const isLocal = !isDrayage && leg.mode === 'local'
    const effectiveMode = isDrayage
      ? 'road'
      : isLocal
        ? 'local'
        : leg.mode === 'sea' || leg.mode === 'air' || leg.mode === 'rail' || leg.mode === 'road'
          ? leg.mode
          : 'road'

    const speed = isLocal ? LOCAL_PROFILE.speedKmh : effective[`mode.${effectiveMode}.speedKmh`]
    const rate = isLocal ? LOCAL_PROFILE.costPer1000Km : effective[`mode.${effectiveMode}.costPer1000Km`]
    const dist = Math.max(0, legDistance(leg))

    const travel: CalculationItem = {
      label: '运输时间',
      value: dist / speed / 24,
      expr: `${dist} km ÷ ${speed} km/h ÷ 24`,
      params: isLocal ? [] : [`mode.${effectiveMode}.speedKmh`],
    }
    const mileage: CalculationItem[] = [
      {
        label: '里程成本',
        value: (dist / 1000) * rate,
        expr: `${dist} km ÷ 1000 × ${rate}`,
        params: isLocal ? [] : [`mode.${effectiveMode}.costPer1000Km`],
      },
    ]

    const dwell: CalculationItem[] = []
    const fixed: CalculationItem[] = []
    const addPair = (label: string, daysKey: string, costKey: string) => {
      dwell.push(fixedItem(label, daysKey))
      fixed.push(fixedItem(label, costKey))
    }

    if (isDrayage) {
      addPair('短驳作业', 'mode.road.fixedDwellDays', 'mode.road.baseCost')
    } else if (isTransfer && prevModeForLeg && prevModeForLeg !== effectiveMode) {
      addPair('联运换装', 'transfer.dwellDays', 'transfer.costIndex')
    } else if (isTransfer && effectiveMode === 'air' && prevModeForLeg === 'air') {
      addPair('空运中转', 'transfer.dwellDays', 'transfer.costIndex')
    } else if (isLocal) {
      dwell.push({
        label: '本地配送',
        value: LOCAL_PROFILE.fixedDwellDays,
        expr: String(LOCAL_PROFILE.fixedDwellDays),
        params: [],
      })
      fixed.push({
        label: '本地配送',
        value: LOCAL_PROFILE.baseCost,
        expr: String(LOCAL_PROFILE.baseCost),
        params: [],
      })
    } else {
      addPair(
        FIXED_LABELS[effectiveMode] ?? '固定作业',
        `mode.${effectiveMode}.fixedDwellDays`,
        `mode.${effectiveMode}.baseCost`,
      )
    }

    let days = travel.value + sumItems(dwell)
    let cost = sumItems(mileage) + sumItems(fixed)
    const dayItems: CalculationItem[] = [travel, ...dwell]
    const costItems: CalculationItem[] = [...mileage, ...fixed]

    if (isDrayage || effectiveMode === 'road') {
      const bp = borderPenalty(
        resolveCountry(leg.from, nodesById),
        resolveCountry(leg.to, nodesById),
        effective,
      )
      if (bp.types.length > 0) {
        days += bp.days
        cost += bp.cost
        dayItems.push({
          label: '跨境清关',
          value: bp.days,
          expr: bp.types.map((type) => String(effective[`border.${type}.days`])).join(' + '),
          params: bp.types.map((type) => `border.${type}.days`),
        })
        costItems.push({
          label: '跨境清关',
          value: bp.cost,
          expr: bp.types.map((type) => String(effective[`border.${type}.cost`])).join(' + '),
          params: bp.types.map((type) => `border.${type}.cost`),
        })
      }
    }

    const subtotal = {
      distanceKm: +dist.toFixed(1),
      transitDays: +days.toFixed(2),
      costIndex: +cost.toFixed(2),
    }

    details.push({
      from: leg.fromName || leg.from,
      to: leg.toName || leg.to,
      mode: leg.mode,
      kind: leg.kind,
      distanceKm: subtotal.distanceKm,
      days: dayItems,
      cost: costItems,
      subtotal,
    })
    totalDist += subtotal.distanceKm
    totalDays += subtotal.transitDays
    totalCost += subtotal.costIndex
  }

  const transferCount = Math.max(0, mainLegIndex - 1)
  return {
    distanceKm: +totalDist.toFixed(1),
    transitDays: +totalDays.toFixed(1),
    costIndex: +totalCost.toFixed(2),
    transferCount,
    breakdown: { legs: details },
  }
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

function buildAvoidanceSets(avoidIds: string[], laneNodes: ReturnType<typeof laneRouteNodes>) {
  const routerSet = new Set<string>()
  const refSet = new Set<string>()
  const countries = new Set<string>()
  for (const id of avoidIds) {
    if (!id) continue
    routerSet.add(laneNodes.router(id))
    refSet.add(id)
    refSet.add(laneNodes.reference(id))
    if (id.startsWith('country:')) {
      countries.add(id.slice('country:'.length))
    }
  }
  return { routerSet, refSet, countries }
}

function blockerLabel(
  id: string,
  laneNodes: ReturnType<typeof laneRouteNodes>,
  nodesById: Map<string, GraphNode>,
  spacesById: Map<string, AirspaceGeometry>,
  language: Language,
): string {
  const refId = laneNodes.reference(id)
  if (Object.hasOwn(anchors, id)) return anchors[id].name[language]
  if (Object.hasOwn(anchors, refId)) return anchors[refId].name[language]
  const node = nodesById.get(id) ?? nodesById.get(laneNodes.router(id))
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
  avoidIds: string[],
  laneNodes: ReturnType<typeof laneRouteNodes>,
  nodesById: Map<string, GraphNode>,
  spaces: AirspaceGeometry[],
  language: Language,
): BusinessBlocker[] {
  if (!avoidIds.length) return []
  const { routerSet, refSet, countries } = buildAvoidanceSets(avoidIds, laneNodes)
  const spacesById = new Map(spaces.map((space) => [space.id, space]))
  const found = new Map<string, BusinessBlocker>()

  const addBlocker = (id: string) => {
    const key = laneNodes.reference(id)
    if (found.has(key)) return
    found.set(key, {
      id: key,
      label: blockerLabel(id, laneNodes, nodesById, spacesById, language),
    })
  }

  for (const anchorId of path.anchors) {
    const rId = laneNodes.router(anchorId)
    const refId = laneNodes.reference(anchorId)
    if (routerSet.has(rId) || refSet.has(anchorId) || refSet.has(refId)) {
      addBlocker(anchorId)
    }
  }

  for (const cp of chokepoints) {
    const rId = laneNodes.router(cp.id)
    const refId = laneNodes.reference(cp.id)
    if (routerSet.has(rId) || refSet.has(cp.id) || refSet.has(refId)) {
      addBlocker(cp.id)
    }
  }

  for (const nodeId of nodeSequence) {
    const rId = laneNodes.router(nodeId)
    const refId = laneNodes.reference(nodeId)
    if (routerSet.has(rId) || refSet.has(nodeId) || refSet.has(refId)) {
      addBlocker(nodeId)
      continue
    }
    if (countries.size > 0) {
      const country = resolveCountry(rId, nodesById) ?? resolveCountry(refId, nodesById)
      if (country && countries.has(country)) {
        addBlocker(`country:${country}`)
      }
    }
  }

  if (spaces.length > 0) {
    const avoidedSpaces = spaces.filter(
      (space) =>
        routerSet.has(space.id) ||
        refSet.has(space.id) ||
        refSet.has(laneNodes.reference(space.id)),
    )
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
  }

  return [...found.values()]
}

function buildStopChain(
  nodeSequence: string[],
  waypoints: Route['waypoints'],
  laneNodes: ReturnType<typeof laneRouteNodes>,
  nodesById: Map<string, GraphNode>,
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
      const node = nodesById.get(laneNodes.router(id))
      return node ? nodeName(node, language) : id
    })
    .join(' → ')
}

function gatewayKey(route: { nodeSequence: string[] }, laneNodes: ReturnType<typeof laneRouteNodes>): string {
  return route.nodeSequence.map(laneNodes.router).join('|')
}

const ROLE_ORDER: Record<RouteRole, number> = {
  alternate: 0,
  secondary_alternate: 1,
  primary: 2,
}

export function evaluateBusinessLane({
  query,
  lanes,
  nodes,
  precomputed,
  comparisonModel,
  systemRoutes,
  avoidIds: explicitAvoidIds,
  spaces = [],
  modelParams,
  overrides,
  language,
}: {
  query: RouteQuery
  lanes: ReferenceLane[]
  nodes: GraphNode[]
  precomputed?: Record<string, PrecomputedLaneRoute>
  comparisonModel?: CompareModel
  systemRoutes?: CompareRoute[]
  avoidIds?: string[]
  spaces?: AirspaceGeometry[]
  modelParams?: RouteModelParams
  overrides?: RouteParamOverrides
  language: Language
}): BusinessBackupEvaluation {
  const laneNodes = laneRouteNodes(nodes)
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const lane = findMatchingLane(query, lanes, nodes)

  const systemDisrupted = systemRoutes ?? comparisonModel?.disruptedRoutes ?? []
  const bestSystemRoute = [...systemDisrupted].sort(
    (a, b) => a.metrics.transitDays - b.metrics.transitDays || a.metrics.costIndex - b.metrics.costIndex,
  )[0]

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
  const standardModes = new Set<string>(['sea', 'air', 'rail', 'road', 'sea-land', 'sea-air', 'local'])
  const candidates: Route[] = systemDisrupted.filter(
    (route): route is CompareRoute & Route<Mode> => standardModes.has(route.mode),
  )
  const renderedRoutes = catalogRoutes(lane, laneNodes, candidates, precomputed)
  const renderedByPathId = new Map(
    renderedRoutes.map((route) => [route.catalogPathId ?? '', route]),
  )

  const systemByMode = new Map<string, CompareRoute[]>()
  const systemByGatewayKey = new Map<string, CompareRoute>()
  for (const sysRoute of systemDisrupted) {
    const list = systemByMode.get(sysRoute.mode) ?? []
    list.push(sysRoute)
    systemByMode.set(sysRoute.mode, list)
    const key = `${sysRoute.mode}|${gatewayKey(sysRoute, laneNodes)}`
    if (!systemByGatewayKey.has(key)) systemByGatewayKey.set(key, sysRoute)
  }

  const matchedBusinessBySystemRouteId = new Map<string, { pathId: string; role: RouteRole }>()
  const items: EvaluatedBusinessRoute[] = []

  for (const [modeKey, modeData] of Object.entries(lane.modes)) {
    if (!modeData) continue
    const mode = modeKey as Mode
    for (const path of modeData.paths) {
      const rendered = renderedByPathId.get(path.id)
      const legs: MapLeg[] = rendered?.legs ?? []
      const nodeSequence = rendered?.nodeSequence ?? []
      const waypoints = rendered?.waypoints ?? []
      const chokepoints = rendered?.chokepoints ?? []

      const metrics = scoreBusinessLegs(legs, modelParams, overrides, nodesById)
      const blockedBy = detectPathBlockers(
        path,
        legs,
        chokepoints,
        nodeSequence,
        avoidIds,
        laneNodes,
        nodesById,
        spaces,
        language,
      )
      const availability: 'available' | 'blocked' = blockedBy.length > 0 ? 'blocked' : 'available'

      const slots = extractPathResourceSlots(path, lane, mode, laneNodes)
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

      const stopChain = buildStopChain(nodeSequence, waypoints, laneNodes, nodesById, language)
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
          basis: lane.basis,
          availability,
          blockedBy,
          resourceReadiness,
        },
        label: `${rolePrefix} · ${stopChain}`,
      }
      baseCompareRoute.signature = routeSignature(baseCompareRoute)

      const gKey = `${mode}|${gatewayKey(baseCompareRoute, laneNodes)}`
      const matchedSys = systemByGatewayKey.get(gKey)
      if (path.role !== 'primary' && matchedSys && !matchedBusinessBySystemRouteId.has(matchedSys.routeId)) {
        matchedBusinessBySystemRouteId.set(matchedSys.routeId, { pathId: path.id, role: path.role })
      }

      const sameModeCandidates = systemByMode.get(mode) ?? []
      const sameModeBest = [...sameModeCandidates].sort(
        (a, b) => a.metrics.transitDays - b.metrics.transitDays || a.metrics.costIndex - b.metrics.costIndex,
      )[0]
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
        basis: lane.basis,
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
    .sort(
      (a, b) =>
        a.route.metrics.transitDays - b.route.metrics.transitDays ||
        a.route.metrics.costIndex - b.route.metrics.costIndex,
    )[0]

  const backupStatusByMode = new Map<string, { total: number; available: number; blocked: number }>()
  for (const item of backups) {
    const entry = backupStatusByMode.get(item.mode) ?? { total: 0, available: 0, blocked: 0 }
    entry.total++
    if (item.availability === 'available') entry.available++
    else entry.blocked++
    backupStatusByMode.set(item.mode, entry)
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
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const blockers = detectPathBlockers(
    path,
    option.legs,
    option.chokepoints,
    option.nodeSequence,
    avoid,
    laneNodes,
    nodesById,
    spaces,
    language,
  )
  return blockers.length > 0 ? 'affected' : 'available'
}
