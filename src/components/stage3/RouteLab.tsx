import { RouteParameters } from './RouteParameters'
import { RouteCalculation } from './RouteCalculation'
import { useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  Globe2,
  Grip,
  Minus,
  Plus,
  Route as RouteIcon,
  Shield,
  X,
} from 'lucide-react'
import { anchors, countryDestinationName, laneLabel, topLanes, uniqueLanes } from '../../services/scenarioCatalog'
import { deriveSelectedImpacts } from '../../services/riskIntelligenceService'
import {
  multimodalDataService,
  nodeIdMap,
  nodeName,
  useMapResource,
  useRouteParamOverrides,
} from '../../services/multimodalDataService'
import {
  currentRouteQuery,
  decisionSignature,
  matchesRouteQuery,
  planKey,
  planLabel,
  routeTitle,
} from '../../services/routeDecisions'
import { translator } from '../../i18n'
import { modeTitle } from '../../map/mode-labels'
import { formatCostMultiplier, formatDeltaDays, formatKm, routeSignature } from '../../map/compare-model'
import { detourChipLabels, withDetourEstimate } from '../../map/detour-labels'
import {
  type CompareRoute,
  type GraphNode,
  type Leg,
  type RouteMode,
  type RouteQuery,
  type RoutingMode,
} from '../../map/types'
import type { AppState, Coordinates, Language } from '../../types'
import { Badge } from '../ui'
import { MultimodalMapCanvas, type MapHit, type MapOverlay, type MapRoute } from '../MultimodalMapCanvas'
import { NodePicker } from '../atlas/NodePicker'
import { evaluateBusinessLane } from '../../services/businessBackupEvaluation'
import { routeRoleLabel } from '../../services/laneRoutes'
import { roleLabel, RouteComparison, type CompareTab } from './RouteComparison'

const empty: never[] = []
const fetchSpaces = () => multimodalDataService.layer('airspace')
const avoids = ['all', 'chokepoint', 'airspace', 'node'] as const
type AvoidType = (typeof avoids)[number]
const modeToggleGroups: ReadonlyArray<{
  key: 'sea' | 'air' | 'land'
  modes: readonly RoutingMode[]
  color: string
}> = [
  { key: 'sea', modes: ['sea'], color: 'var(--map-sea)' },
  { key: 'air', modes: ['air'], color: 'var(--map-air)' },
  { key: 'land', modes: ['rail', 'road'], color: 'var(--map-rail)' },
]

function routeMatchesModes(mode: RouteMode, modes: readonly RoutingMode[]): boolean {
  if (modes.includes(mode as RoutingMode)) return true
  if (mode === 'sea-air') return modes.includes('sea') && modes.includes('air')
  if (mode === 'sea-land') return modes.includes('sea') && (modes.includes('rail') || modes.includes('road'))
  return false
}

function mapCorridorKey(route: CompareRoute): string {
  const source = route.businessMeta ? 'business' : 'system'
  const blocked = route.businessMeta?.availability === 'blocked' || route.compareRole === 'baseline-affected' ? '1' : '0'
  const originGatewayId = route.originGateway?.id
  const gatewayIds = new Set<string>()
  if (originGatewayId) gatewayIds.add(originGatewayId)
  const wpById = new Map(route.waypoints.map((wp) => [wp.id, wp]))
  const originWp = route.waypoints.find((wp) => wp.role === 'origin') ?? route.waypoints[0]
  const gatewayTypes = new Set(['port', 'airport', 'hub_airport', 'ferry_port', 'rail_origin', 'rail_terminal'])
  const coreNodes = route.nodeSequence.filter((id, idx) => {
    if (gatewayIds.has(id)) return false
    if (idx === 1 && route.nodeSequence.length >= 4) {
      const wp = wpById.get(id)
      const isGateway = wp
        ? gatewayTypes.has(wp.type)
        : /^(?:port|airport|hub_airport|ferry_port|rail-terminal|rail_origin):/.test(id)
      if (isGateway) {
        const isLocal =
          !originWp ||
          !wp ||
          (originWp.country && wp.country && originWp.country === wp.country) ||
          Math.hypot(wp.lon - originWp.lon, wp.lat - originWp.lat) < 3
        if (isLocal) return false
      }
    }
    return true
  })
  const cps = route.chokepoints.map((cp) => cp.id).join(',')
  return `${source}|${route.mode}|${blocked}|${coreNodes.join(',')}|${cps}`
}

interface Props {
  state: AppState
  setLane: (lane: string) => void
  setRouteSelection: (changes: Partial<AppState['routeSelection']>) => void
  toggleAvoid: (id: string) => void
  adopt: (query: RouteQuery, option: CompareRoute) => void
}
export function RouteLab({ state, setLane, setRouteSelection, toggleAvoid, adopt }: Props) {
  const language = state.language,
    zh = language === 'zh'
  const t = translator(language)
  const catalog = useMapResource(multimodalDataService.nodes)
  const spaces = useMapResource(fetchSpaces)
  const laneGeometries = useMapResource(multimodalDataService.laneGeometries)
  const modelParams = useMapResource(multimodalDataService.params)
  const [pickedNodes, setPickedNodes] = useState<GraphNode[]>([])
  const nodes = useMemo(() => [...pickedNodes, ...(catalog?.data ?? empty)], [pickedNodes, catalog?.data])
  const ids = useMemo(() => nodeIdMap(nodes), [nodes])
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes])
  const remember = (node: GraphNode) => {
    if (!byId.has(node.id)) setPickedNodes((previous) => [...previous, node])
  }
  const query = useMemo(
    () => currentRouteQuery(state),
    [state.lanes, state.laneId, state.routeSelection, state.avoidedAnchors],
  )
  const viewKey = `${query.from}/${query.to}/${query.via.join('/')}`
  const overrides = useRouteParamOverrides()
  const [attempt, setAttempt] = useState(0)
  const fetchRoutes = useMemo(() => () => multimodalDataService.routes(query), [query, attempt, overrides])
  const routesResult = useMapResource(
    query.from && query.to && query.modes.length ? fetchRoutes : undefined,
    { keepPreviousData: true, resetKey: viewKey },
  )
  const isFetchingRoutes = Boolean(
    query.from && query.to && query.modes.length && routesResult && routesResult.load !== fetchRoutes,
  )
  const [objective, setObjective] = useState<'balanced' | 'fastest' | 'cheapest'>('balanced')
  const [compareTab, setCompareTab] = useState<CompareTab>('business')
  const [showBusiness, setShowBusiness] = useState(true)
  const [showSystem, setShowSystem] = useState(true)
  const [focusMode, setFocusMode] = useState(true)
  const [colorBy, setColorBy] = useState<'source' | 'mode'>('source')
  const [hoveredRouteId, setHoveredRouteId] = useState<string | null>(null)
  const [showAirspaces, setShowAirspaces] = useState(false)
  const [active, setActive] = useState<{ key: string; id: string }>()
  const [activeLeg, setActiveLeg] = useState<MapHit['leg']>()
  const [viaOpen, setViaOpen] = useState(false)
  const [avoidType, setAvoidType] = useState<AvoidType>('all')
  const [hideCard, setHideCard] = useState(false)
  const current = planKey(query, state.lanes)
  const avoided = useMemo(() => state.avoidedAnchors.map(ids.router), [state.avoidedAnchors, ids])
  const routeAvoid = routesResult?.data?.avoid ?? avoided
  const systemRoutes = useMemo<CompareRoute[]>(() => {
    const raw = routesResult?.data?.routes ?? empty
    const filtered = isFetchingRoutes ? raw.filter((route) => routeMatchesModes(route.mode, query.modes)) : raw
    const hasVia = query.via.length > 0
    const hasAvoid = routeAvoid.length > 0
    return filtered.map((route) => ({
      ...route,
      routeId: `${hasVia ? 'via' : 'alt'}::${route.routeId}`,
      rawRouteId: route.routeId,
      compareGroup: 'disrupted' as const,
      compareRole: hasVia ? 'via' : hasAvoid ? 'detour' : 'unchanged',
      signature: routeSignature(route),
    }))
  }, [routesResult?.data?.routes, isFetchingRoutes, query.modes, query.via.length, routeAvoid.length])
  const businessEval = useMemo(
    () =>
      evaluateBusinessLane({
        query,
        lanes: state.lanes,
        nodes,
        precomputed: laneGeometries?.data,
        systemRoutes,
        avoidIds: routeAvoid,
        spaces: spaces?.data,
        modelParams: modelParams?.data,
        overrides,
        language,
      }),
    [query, state.lanes, nodes, laneGeometries?.data, systemRoutes, routeAvoid, spaces?.data, modelParams?.data, overrides, language],
  )
  const businessRoutes = useMemo(
    () => businessEval.backups.map((item) => item.route),
    [businessEval.backups],
  )
  const badgeByRouteId = useMemo(() => {
    const map = new Map<string, string>()
    businessRoutes.forEach((route, i) => map.set(route.routeId, `B${i + 1}`))
    systemRoutes.forEach((route, i) => map.set(route.routeId, `S${i + 1}`))
    return map
  }, [businessRoutes, systemRoutes])
  const visibleBusinessRoutes = showBusiness ? businessRoutes : empty
  const visibleSystemRoutes = showSystem ? systemRoutes : empty
  const activeBusinessRoute =
    active?.key === viewKey ? visibleBusinessRoutes.find((route) => route.routeId === active.id) : undefined
  const activeSystemRoute =
    active?.key === viewKey ? visibleSystemRoutes.find((route) => route.routeId === active.id) : undefined
  const mapRoutes = useMemo(
    () => [...visibleSystemRoutes, ...visibleBusinessRoutes],
    [visibleSystemRoutes, visibleBusinessRoutes],
  )
  const matchingVia = query.via.length ? visibleSystemRoutes.filter((route) => route.compareRole === 'via') : []
  const candidates = systemRoutes.filter((route) => matchesRouteQuery(route, query))
  const visibleCandidates = visibleSystemRoutes.filter((route) => matchesRouteQuery(route, query))
  const objectivePick =
    objective === 'balanced'
      ? undefined
      : [...visibleCandidates].sort((a, b) =>
          objective === 'fastest'
            ? a.metrics.transitDays - b.metrics.transitDays
            : a.metrics.costIndex - b.metrics.costIndex,
        )[0]
  const selected =
    activeBusinessRoute ??
    activeSystemRoute ??
    objectivePick ??
    matchingVia[0] ??
    visibleSystemRoutes.find((route) => route.routeId === state.adoptedRoutes[current]?.option.routeId) ??
    visibleBusinessRoutes.find((route) => route.routeId === state.adoptedRoutes[current]?.option.routeId) ??
    visibleSystemRoutes[0] ??
    visibleBusinessRoutes.find((route) => route.businessMeta?.availability === 'available') ??
    visibleBusinessRoutes[0]
  const focusedId = hoveredRouteId ?? selected?.routeId
  const pairedRouteId = useMemo(() => {
    if (!focusedId) return undefined
    const biz = businessEval.backups.find((item) => item.route.routeId === focusedId)
    if (biz) return biz.systemComparisonRoute?.routeId
    const matchedBiz = businessEval.matchedBusinessBySystemRouteId.get(focusedId)
    if (matchedBiz) {
      const target = businessEval.backups.find((item) => item.path.id === matchedBiz.pathId)
      if (target) return target.route.routeId
    }
    if (systemRoutes.some((route) => route.routeId === focusedId)) {
      return businessEval.bestAvailableBackup?.route.routeId
    }
    return undefined
  }, [focusedId, businessEval, systemRoutes])
  const { renderedMapRoutes, repIdByMemberId, hoveredRouteIds } = useMemo(() => {
    const groups = new Map<string, CompareRoute[]>()
    for (const route of mapRoutes) {
      const key = mapCorridorKey(route)
      const list = groups.get(key)
      if (list) list.push(route)
      else groups.set(key, [route])
    }
    const repByMember = new Map<string, string>()
    const membersByRep = new Map<string, string[]>()
    const merged: MapRoute[] = []
    for (const members of groups.values()) {
      const rep =
        members.find((r) => hoveredRouteId && r.routeId === hoveredRouteId) ??
        members.find((r) => selected && r.routeId === selected.routeId) ??
        members[0]
      const memberIds = members.map((r) => r.routeId)
      membersByRep.set(rep.routeId, memberIds)
      for (const id of memberIds) repByMember.set(id, rep.routeId)
      const isBusiness = Boolean(rep.businessMeta)
      const isFocused = Boolean(focusedId && memberIds.includes(focusedId))
      const isPaired = Boolean(pairedRouteId && memberIds.includes(pairedRouteId) && !isFocused)
      const modeText = modeTitle(rep.mode, language)
      const daysText = `${rep.metrics.transitDays.toFixed(1)}${zh ? '天' : 'd'}`
      const combinedBadge = members
        .map((r) => badgeByRouteId.get(r.routeId))
        .filter((b): b is string => Boolean(b))
        .join('/')
      merged.push({
        ...rep,
        routeSource: isBusiness ? 'business' : 'system',
        routeBadge: combinedBadge || undefined,
        routeBadgeDetail: `${modeText} ${daysText}`,
        colorBySource: colorBy === 'source',
        pairedFocus: isPaired,
        muted: Boolean(focusMode && focusedId && !isFocused && !isPaired),
      })
    }
    const hoveredSet = new Set<string>()
    if (hoveredRouteId) {
      const repId = repByMember.get(hoveredRouteId) ?? hoveredRouteId
      const ids = membersByRep.get(repId)
      if (ids) ids.forEach((id) => hoveredSet.add(id))
      else hoveredSet.add(hoveredRouteId)
    }
    return { renderedMapRoutes: merged, repIdByMemberId: repByMember, hoveredRouteIds: hoveredSet }
  }, [mapRoutes, focusedId, pairedRouteId, selected, hoveredRouteId, language, zh, badgeByRouteId, colorBy, focusMode])
  const select = (id: string) => {
    setActive({ key: viewKey, id })
    setActiveLeg(undefined)
    setHideCard(false)
  }
  const fitPoints = useMemo(() => {
    const sysPoints = systemRoutes.flatMap((route) => route.legs.flatMap((leg) => leg.geometry ?? []))
    if (sysPoints.length) return sysPoints
    return mapRoutes.flatMap((route) => route.legs.flatMap((leg) => leg.geometry ?? []))
  }, [systemRoutes, mapRoutes])
  const avoidedSet = new Set(avoided)
  const avoidedNames = useMemo(
    () => new Map(nodes.map((node) => [node.id, nodeName(node, language)])),
    [nodes, language],
  )
  const blockedSet = new Set(routeAvoid)
  const selectedBlockers = selected?.businessMeta?.blockedBy ?? []
  const selectedBlockerRefSet = new Set(selectedBlockers.map((b) => ids.reference(b.id)))
  const selectedBlockerRouterSet = new Set(selectedBlockers.map((b) => ids.router(b.id)))
  const priority = [
    ...new Set([...uniqueLanes(deriveSelectedImpacts(state.events, state.selectedEventIds)), ...topLanes]),
  ].filter((id) => state.lanes.some((lane) => lane.id === id))
  const baseMarkers: MapOverlay[] = (selected?.waypoints ?? [])
    .filter((waypoint) => waypoint.type !== 'airspace' && !/^AS_/.test(waypoint.id))
    .map((waypoint) => {
      const refId = ids.reference(waypoint.id)
      const isBlocked =
        blockedSet.has(waypoint.id) ||
        selectedBlockerRouterSet.has(waypoint.id) ||
        selectedBlockerRefSet.has(refId)
      const baseLabel =
        (waypoint.role === 'destination' ? countryDestinationName(refId, language) : undefined)
        ?? nodeName(byId.get(waypoint.id) ?? waypoint, language)
      return {
        id: waypoint.id,
        point: [waypoint.lon, waypoint.lat],
        label: isBlocked ? `${zh ? '受阻 · ' : 'Blocked · '}${baseLabel}` : baseLabel,
        node: { ...byId.get(waypoint.id), ...waypoint },
        kind: isBlocked ? 'risk' : waypoint.type === 'chokepoint' ? 'choke' : 'waypoint',
        tone: isBlocked ? 'critical' : waypoint.type === 'chokepoint' ? 'high' : 'guarded',
        selected: isBlocked || ['origin', 'destination', 'via'].includes(waypoint.role ?? ''),
        content:
          waypoint.id !== ids.router(query.from) && waypoint.id !== ids.router(query.to) ? (
            <button className="button" onClick={() => toggleAvoid(refId)}>
              {avoidedSet.has(waypoint.id)
                ? zh
                  ? '移出受阻'
                  : 'Remove disruption'
                : zh
                  ? '避让并计算'
                  : 'Avoid and recalculate'}
            </button>
          ) : undefined,
      }
    })
  const existingMarkerIds = new Set(baseMarkers.map((marker) => marker.id))
  const extraBlockerMarkers: MapOverlay[] = []
  const appendBlockerMarker = (rawId: string, rawLabel?: string) => {
    const routerId = ids.router(rawId)
    const refId = ids.reference(rawId)
    if (existingMarkerIds.has(routerId) || existingMarkerIds.has(refId)) return
    const node = byId.get(routerId)
    const anchor = anchors[refId] ?? anchors[rawId]
    if (
      node?.type === 'airspace' ||
      anchor?.kind === 'airspace' ||
      /^AS_/.test(routerId) ||
      refId.startsWith('airspace:')
    ) {
      return
    }
    const cp = selected?.chokepoints.find(
      (item) => ids.router(item.id) === routerId || ids.reference(item.id) === refId,
    ) as (typeof selected extends undefined ? never : NonNullable<typeof selected>['chokepoints'][number] & { lon?: number; lat?: number }) | undefined
    const lon = node?.lon ?? anchor?.lon ?? cp?.lon
    const lat = node?.lat ?? anchor?.lat ?? cp?.lat
    if (lon == null || lat == null) return
    existingMarkerIds.add(routerId)
    const name = rawLabel || (node ? nodeName(node, language) : anchor?.name[language] ?? refId)
    extraBlockerMarkers.push({
      id: routerId,
      point: [lon, lat],
      label: `${zh ? '受阻 · ' : 'Blocked · '}${name}`,
      node: node ?? (anchor ? { id: routerId, type: anchor.kind, lon, lat, name_zh: anchor.name.zh, name_en: anchor.name.en } : undefined),
      kind: 'risk',
      tone: 'critical',
      selected: true,
      content: (
        <button className="button" onClick={() => toggleAvoid(refId)}>
          {zh ? '移出受阻' : 'Remove disruption'}
        </button>
      ),
    })
  }
  for (const blocker of selectedBlockers) {
    appendBlockerMarker(blocker.id, blocker.label)
  }
  for (const cp of selected?.chokepoints ?? []) {
    if (blockedSet.has(ids.router(cp.id)) || blockedSet.has(cp.id)) {
      appendBlockerMarker(cp.id, nodeName(cp, language))
    }
  }
  const routeMarkers = [...baseMarkers, ...extraBlockerMarkers]
  const visibleSpaces = useMemo(() => {
    if (showAirspaces) return spaces?.data
    if (!spaces?.data?.length || !selectedBlockers.length) return undefined
    const blockerAirspaceIds = new Set(
      selectedBlockers.flatMap((b) => [b.id, ids.router(b.id), ids.reference(b.id)]),
    )
    const matching = spaces.data.filter(
      (space) =>
        blockerAirspaceIds.has(space.id) ||
        blockerAirspaceIds.has(ids.reference(space.id)),
    )
    return matching.length ? matching : undefined
  }, [showAirspaces, spaces?.data, selectedBlockers, ids])
  const avoidLabels = [
    zh ? '全部' : 'All',
    zh ? '海运咽喉' : 'Sea chokepoints',
    zh ? '空域' : 'Airspace',
    zh ? '节点' : 'Nodes',
  ]
  const validEndpoints = Boolean(query.from && query.to)
  const noVia = Boolean(!isFetchingRoutes && query.via.length && routesResult?.data && !routesResult.data.routes.length)
  const mapStatus =
    routesResult?.error ??
    spaces?.error ??
    catalog?.error ??
    (!validEndpoints
      ? zh
        ? '请选择起点和终点'
        : 'Choose an origin and a destination'
      : !query.modes.length
        ? mapRoutes.length > 0
          ? zh
            ? '未勾选运输方式，当前仅展示业务备选路线'
            : 'No transport modes selected; showing business backups only'
          : zh
            ? '请勾选左侧运输方式开始推演'
            : 'Select transport modes to calculate routes'
        : !routesResult?.data
          ? zh
            ? '正在计算路径…'
            : 'Calculating routes…'
          : noVia
            ? zh
              ? '没有满足指定中转点的可用路径'
              : 'No route serves the selected stops'
            : !systemRoutes.length
              ? isFetchingRoutes
                ? zh
                  ? '正在计算路径…'
                  : 'Calculating routes…'
                : zh
                  ? '此条件下没有可用路径'
                  : 'No routes match these settings'
              : undefined)
  return (
    <div className="decision-layout route-lab">
      <aside className="surface decision-filters">
        <section className="side-section">
          <h2>
            <RouteIcon size={15} />
            {t('odLane')}
          </h2>
          <select
            aria-label={zh ? '高危 OD 快捷切换' : 'Priority OD pairs'}
            value={state.routeSelection.from || state.routeSelection.to ? '' : state.laneId}
            onChange={(event) => event.target.value && setLane(event.target.value)}
          >
            <option value="" disabled>
              {zh ? '自定义起终点' : 'Custom origin and destination'}
            </option>
            <optgroup label={t('laneImpact')}>
              {priority.map((id) => (
                <option value={id} key={id}>
                  {laneLabel(id, language, state.lanes)}
                </option>
              ))}
            </optgroup>
            <optgroup label={t('all')}>
              {state.lanes
                .filter((lane) => !priority.includes(lane.id))
                .map((lane) => (
                  <option value={lane.id} key={lane.id}>
                    {laneLabel(lane.id, language, state.lanes)}
                  </option>
                ))}
            </optgroup>
          </select>
          <label className="route-field-label">{zh ? '起点' : 'Origin'}</label>
          <NodePicker
            endpoint
            language={language}
            label={zh ? '搜索起点' : 'Search origin'}
            value={byId.get(ids.router(query.from))}
            onPick={(node) => {
              remember(node)
              setRouteSelection({ from: node.id, via: query.via.filter((id) => id !== node.id) })
            }}
          />
          <label className="route-field-label">{zh ? '终点' : 'Destination'}</label>
          <NodePicker
            endpoint
            language={language}
            label={zh ? '搜索终点' : 'Search destination'}
            value={byId.get(ids.router(query.to))}
            onPick={(node) => {
              remember(node)
              setRouteSelection({ to: node.id, via: query.via.filter((id) => id !== node.id) })
            }}
          />
          {query.via.map((id, index) => (
            <div key={id} className="via-field">
              <label className="route-field-label">
                {zh ? '中转点' : 'Via'} {index + 1}
              </label>
              <NodePicker
                endpoint
                language={language}
                label={`${zh ? '中转点' : 'Via'} ${index + 1}`}
                value={byId.get(ids.router(id))}
                onClear={() => setRouteSelection({ via: query.via.filter((item) => item !== id) })}
                onPick={(node) => {
                  remember(node)
                  if (![query.from, query.to, ...query.via].includes(node.id))
                    setRouteSelection({ via: query.via.map((item) => (item === id ? node.id : item)) })
                }}
              />
            </div>
          ))}
          {viaOpen && (
            <div className="via-new">
              <NodePicker
                endpoint
                language={language}
                label={zh ? '搜索中转点' : 'Search via stop'}
                onPick={(node) => {
                  remember(node)
                  if (![query.from, query.to, ...query.via].includes(node.id))
                    setRouteSelection({ via: [...query.via, node.id] })
                  setViaOpen(false)
                }}
              />
              <button className="icon-button" aria-label={t('close')} onClick={() => setViaOpen(false)}>
                <X size={14} />
              </button>
            </div>
          )}
          {!viaOpen && (
            <button className="text-button via-add" onClick={() => setViaOpen(true)}>
              <Plus size={14} />
              {zh ? '添加中转点 (Via)' : 'Add via stop'}
            </button>
          )}
        </section>
        <section className="side-section">
          <h2>{zh ? '运输方式' : 'Transport modes'}</h2>
          <div className="route-mode-list">
            {modeToggleGroups.map((group) => (
              <label className="network-check" key={group.key}>
                <input
                  type="checkbox"
                  checked={group.modes.some((mode) => query.modes.includes(mode))}
                  onChange={(event) =>
                    setRouteSelection({
                      modes: event.target.checked
                        ? Array.from(new Set([...query.modes, ...group.modes]))
                        : query.modes.filter((item) => !group.modes.includes(item)),
                    })
                  }
                />
                <i style={{ background: group.color }} />
                {modeTitle(group.key, language)}
              </label>
            ))}
          </div>
        </section>
        <section className="side-section">
          <h2>
            <Shield size={15} />
            {t('avoid')}
          </h2>
          <select
            aria-label={zh ? '避让类型' : 'Avoidance type'}
            value={avoidType}
            onChange={(event) => setAvoidType(event.target.value as AvoidType)}
          >
            {avoids.map((key, i) => (
              <option key={key} value={key}>
                {avoidLabels[i]}
              </option>
            ))}
          </select>
          <NodePicker
            endpoint={avoidType === 'node'}
            type={avoidType === 'airspace' || avoidType === 'chokepoint' ? avoidType : undefined}
            language={language}
            label={zh ? '搜索避让项' : 'Search avoidance'}
            onPick={(node) => {
              remember(node)
              if (!avoidedSet.has(node.id)) toggleAvoid(node.refId ?? ids.reference(node.id))
            }}
          />
          <div className="chip-row avoid-chips">
            {state.avoidedAnchors.map((id) => (
              <button className="chip" key={id} onClick={() => toggleAvoid(id)}>
                {avoidedNames.get(ids.router(id)) ?? anchors[id]?.name[language] ?? id}
                <X size={12} />
              </button>
            ))}
          </div>
        </section>
        <section className="side-section">
          <h2>{t('objective')}</h2>
          <select
            aria-label={t('objective')}
            value={objective}
            onChange={(event) => {
              setObjective(event.target.value as typeof objective)
              setActive(undefined)
              setActiveLeg(undefined)
              setHideCard(false)
            }}
          >
            {(['balanced', 'fastest', 'cheapest'] as const).map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
        </section>
      </aside>
      <div className="decision-main">
        <section className="surface map-card">
          <div className="section-head">
            <div className="section-title">
              <Globe2 size={16} className="section-head-icon" />
              <div>
                <h2>{t('routeMap')}</h2>
                <small>{planLabel(query, language, state.lanes)}</small>
              </div>
            </div>
            {systemRoutes.length > 0 && Object.keys(overrides).length > 0 && (
              <Badge tone="guarded">已使用自定义参数（{Object.keys(overrides).length} 项）</Badge>
            )}
            <div className="map-color-switch" role="group" aria-label={zh ? '着色模式' : 'Color mode'}>
              <button
                type="button"
                className={colorBy === 'source' ? 'active' : ''}
                onClick={() => setColorBy('source')}
              >
                {zh ? '按来源着色' : 'By source'}
              </button>
              <button
                type="button"
                className={colorBy === 'mode' ? 'active' : ''}
                onClick={() => setColorBy('mode')}
              >
                {zh ? '按方式着色' : 'By mode'}
              </button>
            </div>
            <label className="network-check" style={{ fontSize: 13 }}>
              <input
                type="checkbox"
                checked={showAirspaces}
                onChange={(event) => setShowAirspaces(event.target.checked)}
              />
              {zh ? '显示空域' : 'Show airspaces'}
            </label>
            <RouteParameters />
          </div>
          <MultimodalMapCanvas
            language={language}
            routes={renderedMapRoutes}
            markers={routeMarkers}
            selectedRoute={selected ? (repIdByMemberId.get(selected.routeId) ?? selected.routeId) : undefined}
            hoveredId={hoveredRouteId ? (repIdByMemberId.get(hoveredRouteId) ?? hoveredRouteId) : null}
            onHover={(id) => setHoveredRouteId(id && badgeByRouteId.has(id) ? id : null)}
            spaces={visibleSpaces}
            showSpaces={showAirspaces}
            avoid={routeAvoid}
            height={490}
            fitPoints={fitPoints}
            fitKey={viewKey}
            onHit={(hit) => {
              if (hit.route) {
                select(hit.route.routeId)
                setActiveLeg(hit.leg)
              }
            }}
            renderPopup={(hit) =>
              !hit.route && byId.get(hit.id)?.type === 'airspace' ? (
                <button className="button" onClick={() => toggleAvoid(ids.reference(hit.id))}>
                  {avoidedSet.has(hit.id)
                    ? zh
                      ? '移出受阻'
                      : 'Remove disruption'
                    : zh
                      ? '避让并计算'
                      : 'Avoid and recalculate'}
                </button>
              ) : null
            }
          >
            {mapRoutes.length > 0 && (
              <select
                className="network-route-picker"
                aria-label={zh ? '显示路线' : 'Select route'}
                value={selected?.routeId ?? ''}
                onChange={(event) => select(event.target.value)}
              >
                {visibleBusinessRoutes.length > 0 && (
                  <optgroup label={zh ? '业务备选路线' : 'Business backup routes'}>
                    {visibleBusinessRoutes.map((route) => (
                      <option value={route.routeId} key={route.routeId}>
                        [{badgeByRouteId.get(route.routeId)}] {routeTitle(route)[language]} ·{' '}
                        {route.businessMeta?.availability === 'available'
                          ? zh ? '业务可用' : 'Available'
                          : zh ? '业务受阻' : 'Blocked'}
                      </option>
                    ))}
                  </optgroup>
                )}
                {visibleSystemRoutes.length > 0 && (
                  <optgroup label={zh ? '系统推演路径' : 'System routes'}>
                    {visibleSystemRoutes.map((route) => (
                      <option value={route.routeId} key={route.routeId}>
                        [{badgeByRouteId.get(route.routeId)}] {routeTitle(route)[language]} ·{' '}
                        {roleLabel(route.compareRole, language)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            )}
            {mapStatus && (
              <div className="map-route-status" role="status">
                {mapStatus}
                {routesResult?.error && (
                  <button className="text-button" onClick={() => setAttempt((value) => value + 1)}>
                    {zh ? '重试' : 'Retry'}
                  </button>
                )}
              </div>
            )}
            {selected && !hideCard && (
              <SelectedRouteCard
                route={selected}
                badge={badgeByRouteId.get(selected.routeId)}
                leg={selected.legs.find((leg) => leg === activeLeg)}
                language={language}
                names={byId}
                adopted={Boolean(
                  state.adoptedRoutes[current] &&
                  decisionSignature(state.adoptedRoutes[current].option) === decisionSignature(selected),
                )}
                close={() => setHideCard(true)}
                adopt={matchesRouteQuery(selected, query) ? () => adopt(query, selected) : undefined}
              />
            )}
            {selected && hideCard && (
              <button className="button route-card-reopen" onClick={() => setHideCard(false)}>
                {zh ? '显示路线详情' : 'Show route details'}
              </button>
            )}
            <div className="map-legend route-map-legend">
              <button
                type="button"
                className={`legend-toggle${showBusiness ? ' active' : ''}`}
                aria-pressed={showBusiness}
                onClick={() => setShowBusiness((v) => !v)}
              >
                <i className="legend-line business-track" />
                {zh ? `业务路线 (${businessRoutes.length})` : `Business (${businessRoutes.length})`}
              </button>
              <button
                type="button"
                className={`legend-toggle${showSystem ? ' active' : ''}`}
                aria-pressed={showSystem}
                onClick={() => setShowSystem((v) => !v)}
              >
                <i className="legend-line system-solid" />
                {zh ? `系统推演 (${systemRoutes.length})` : `System (${systemRoutes.length})`}
              </button>
              <button
                type="button"
                className={`legend-toggle${focusMode ? ' active' : ''}`}
                aria-pressed={focusMode}
                onClick={() => setFocusMode((v) => !v)}
              >
                {zh ? '聚焦对比' : 'Focus pair'}
              </button>
              <span className="legend-sep" aria-hidden="true" />
              {colorBy === 'source' ? (
                <>
                  <span>
                    <i className="legend-line" style={{ borderColor: 'var(--good-fill)' }} />
                    {zh ? '业务可用' : 'Business avail.'}
                  </span>
                  <span>
                    <i className="legend-line baseline" />
                    {zh ? '业务受阻' : 'Blocked'}
                  </span>
                  <span>
                    <i className="legend-line system-solid" />
                    {zh ? '系统推演' : 'System'}
                  </span>
                </>
              ) : (
                <>
                  {query.modes.map((mode) => (
                    <span key={mode}>
                      <i className="legend-line" style={{ borderColor: `var(--map-${mode})` }} />
                      {modeTitle(mode, language)}
                    </span>
                  ))}
                  <span>
                    <i className="legend-line estimated" />
                    {zh ? '估算线' : 'Estimated line'}
                  </span>
                </>
              )}
            </div>
          </MultimodalMapCanvas>
        </section>
        {(routesResult?.data || businessEval.lane) && (
          <RouteComparison
            systemRoutes={systemRoutes}
            businessEval={businessEval}
            hasModesSelected={query.modes.length > 0}
            language={language}
            active={selected?.routeId}
            select={select}
            tab={compareTab}
            onTabChange={setCompareTab}
            overlayBusiness={showBusiness}
            onOverlayBusinessChange={setShowBusiness}
            badgeByRouteId={badgeByRouteId}
            hoveredId={hoveredRouteId}
            hoveredIds={hoveredRouteIds}
            onHover={setHoveredRouteId}
          />
        )}
      </div>
    </div>
  )
}

function SelectedRouteCard({
  route,
  badge,
  leg,
  language,
  names,
  adopted,
  close,
  adopt,
}: {
  route: CompareRoute
  badge?: string
  leg?: Leg
  language: Language
  names: Map<string, GraphNode>
  adopted: boolean
  close: () => void
  adopt?: () => void
}) {
  const zh = language === 'zh',
    t = translator(language)
  const [shift, setShift] = useState<Coordinates>([0, 0])
  const [expanded, setExpanded] = useState(false)
  const frame = useRef<HTMLElement>(null)
  const drag = useRef<{ point: Coordinates; shift: Coordinates; range: Coordinates[] }>(undefined)
  const label = (id: string) => {
    const node = names.get(id)
    return node ? nodeName(node, language) : id
  }
  const days = route.metrics.transitDays.toLocaleString(language, { maximumFractionDigits: 1 })
  const cost = route.metrics.costIndex.toLocaleString(language, { maximumFractionDigits: 2 })
  return (
    <article
      className="selected-route-card surface"
      ref={frame}
      style={{ transform: `translate(${shift[0]}px,${shift[1]}px)` }}
      aria-label={zh ? '选中路线详情' : 'Selected route details'}
    >
      <div className="selected-route-head">
        <div
          className="route-grip"
          title={zh ? '拖动路线详情' : 'Drag route details'}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            const box = frame.current!.getBoundingClientRect(),
              map = frame.current!.parentElement!.getBoundingClientRect()
            drag.current = {
              point: [event.clientX, event.clientY],
              shift,
              range: [
                [map.left + 8 - box.left, map.top + 8 - box.top],
                [map.right - 8 - box.right, map.bottom - 8 - box.bottom],
              ],
            }
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => {
            if (!drag.current) return
            const { point, shift: base, range } = drag.current
            setShift([
              base[0] + Math.max(range[0][0], Math.min(range[1][0], event.clientX - point[0])),
              base[1] + Math.max(range[0][1], Math.min(range[1][1], event.clientY - point[1])),
            ])
          }}
          onLostPointerCapture={() => {
            drag.current = undefined
          }}
        >
          <Grip size={16} />
          {badge && (
            <span
              className={`route-code-badge ${
                route.businessMeta
                  ? route.businessMeta.availability === 'blocked'
                    ? 'business-blocked'
                    : 'business'
                  : 'system'
              }`}
            >
              {badge}
            </span>
          )}
          <strong>{routeTitle(route)[language]}</strong>
        </div>
        <button className="icon-button" aria-label={t('close')} onClick={close}>
          <X size={14} />
        </button>
      </div>
      <div className="chip-row">
        {route.businessMeta ? (
          <>
            <Badge tone="good">{zh ? '业务备选' : 'Business backup'}</Badge>
            <Badge tone={route.businessMeta.role === 'primary' ? 'guarded' : 'plain'}>
              {routeRoleLabel(route.businessMeta.role, language)}
            </Badge>
            <Badge tone={route.businessMeta.availability === 'available' ? 'good' : 'critical'}>
              {route.businessMeta.availability === 'available'
                ? zh ? '可用' : 'Available'
                : zh ? '不可用' : 'Blocked'}
            </Badge>
          </>
        ) : (
          <>
            <Badge tone="violet">{zh ? '系统推演' : 'System route'}</Badge>
            <Badge tone={route.isAffected ? 'critical' : 'guarded'}>
              {roleLabel(route.compareRole, language)}
            </Badge>
          </>
        )}
        {route.modeled && <Badge>{zh ? '估算' : 'Estimated'}</Badge>}
        {detourChipLabels(route, label, language).map((chip) => (
          <Badge key={chip} tone="high">
            {chip}
          </Badge>
        ))}
      </div>
      {route.businessMeta && (
        <div className="route-checkpoints" style={{ marginTop: 4 }}>
          {route.businessMeta.availability === 'blocked' ? (
            <small className="business-blocker-list">
              {zh ? '受阻节点：' : 'Blocked by: '}
              {route.businessMeta.blockedBy.map((b) => b.label).join('、')}
            </small>
          ) : (
            <small>
              {zh
                ? `资源配置 · 清关 ${route.businessMeta.resourceReadiness.filledCustoms}/${route.businessMeta.resourceReadiness.totalGateways} · 运力 ${route.businessMeta.resourceReadiness.filledSegments}/${route.businessMeta.resourceReadiness.totalSegments}`
                : `Resources · Customs ${route.businessMeta.resourceReadiness.filledCustoms}/${route.businessMeta.resourceReadiness.totalGateways} · Capacity ${route.businessMeta.resourceReadiness.filledSegments}/${route.businessMeta.resourceReadiness.totalSegments}`}
            </small>
          )}
        </div>
      )}
      <div className="selected-route-metrics">
        <div>
          <small>{zh ? '总里程' : 'Total distance'}</small>
          <strong>{formatKm(route.metrics.distanceKm)}</strong>
        </div>
        <div>
          <small>{zh ? '预计时效' : 'Estimated transit'}</small>
          <strong>
            {days} {zh ? '天' : 'd'}
          </strong>
          {route.showDelta && <small>{formatDeltaDays(route.deltaDays, language)}</small>}
        </div>
        <div
          title={zh ? '成本指数为相对值，仅用于方案之间横向比较' : 'Relative cost index (baseline ocean = 1.00)'}
        >
          <small>{zh ? '成本指数' : 'Cost index'}</small>
          <strong>{cost}</strong>
          {route.showDelta && <small>{formatCostMultiplier(route.costMultiplier)}</small>}
        </div>
      </div>
      {!!route.chokepoints.length && (
        <div className="route-checkpoints">
          <small>{zh ? '经由咽喉' : 'Passages'}</small>{' '}
          {route.chokepoints.map((cp) => nodeName(cp, language)).join(' · ')}
        </div>
      )}
      {!!route.transfers?.length && (
        <div className="route-checkpoints">
          <small>{zh ? '换装' : 'Transfers'}</small>{' '}
          {route.transfers.map((transfer, index) => (
            <span key={index}>
              {index > 0 ? ' · ' : ''}
              {label(transfer.at)} {modeTitle(transfer.fromMode, language)} →{' '}
              {modeTitle(transfer.toMode, language)} ({transfer.dwellDays} {zh ? '天' : 'd'})
            </span>
          ))}
        </div>
      )}
      {leg && (
        <p className="selected-segment">
          {withDetourEstimate(
            `${modeTitle(leg.mode, language)} · ${label(leg.from)} → ${label(leg.to)} · ${formatKm(leg.distanceKm)}`,
            leg,
            language,
          )}
        </p>
      )}
      <button
        className="text-button route-segments-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? <Minus size={14} /> : <Plus size={14} />}{' '}
        {zh ? '途经节点与分段' : 'Waypoints and segments'} ({route.legs.length})
      </button>
      {expanded && (
        <div className="route-segments">
          <p>{route.nodeSequence.map(label).join(' → ')}</p>
          <ol>
            {route.legs.map((segment, index) => (
              <li key={index} className={segment === leg ? 'selected' : ''}>
                {withDetourEstimate(
                  `${modeTitle(segment.mode, language)} · ${label(segment.from)} → ${label(segment.to)} · ${formatKm(segment.distanceKm)}`,
                  segment,
                  language,
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      <RouteCalculation route={route} />
      {adopt ? (
        <button
          className={`button ${adopted ? 'adopted' : 'primary'}`}
          onClick={adopt}
          title={adopted ? t('undoAdopt') : undefined}
        >
          {adopted ? <Check size={14} /> : <ArrowRight size={14} />} {t(adopted ? 'routeAdopted' : 'adopt')}
        </button>
      ) : (
        route.businessMeta?.availability === 'blocked' && (
          <p className="muted" style={{ fontSize: 12, marginTop: 4 }}>
            {zh ? '该业务路线受阻不可用，无法采纳' : 'This business route is blocked and cannot be adopted.'}
          </p>
        )
      )}
    </article>
  )
}
