import { compareMetrics } from '../../services/businessBackupEvaluation'
import { groupRouteCorridors } from '../../map/routeCorridors'
import { useRoutePlanning } from './useRoutePlanning'
import { useRiskSelection } from '../../hooks/useRiskSelection'
import { RouteParameters } from './RouteParameters'
import { SelectedRouteCard } from './SelectedRouteCard'
import { useMemo, useState } from 'react'
import { Globe2, Plus, Route as RouteIcon, Shield, X } from 'lucide-react'
import { anchors, countryDestinationName, laneLabel } from '../../services/scenarioCatalog'
import { nodeName } from '../../services/multimodalDataService'
import { decisionSignature, matchesRouteQuery, planLabel, routeTitle } from '../../services/routeDecisions'
import { translator } from '../../i18n'
import { modeTitle, transportChain } from '../../map/mode-labels'
import { type CompareRoute, type RouteQuery, routingModes, type RoutingMode } from '../../map/types'
import type { AppState } from '../../types'
import { Badge } from '../ui'
import { MultimodalMapCanvas, type MapHit, type MapOverlay } from '../MultimodalMapCanvas'
import { NodePicker } from '../atlas/NodePicker'
import { roleLabel, RouteComparison, type CompareTab } from './RouteComparison'

const empty: never[] = []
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
  const {
    objective,
    setObjective,
    catalog,
    ids,
    byId,
    remember,
    spaces,
    query,
    viewKey,
    current,
    overrides,
    avoided,
    routeAvoid,
    routesResult,
    isFetchingRoutes,
    systemRoutes,
    businessRoutes,
    businessEval,
    badgeByRouteId,
    retry,
  } = useRoutePlanning(state)
  const [compareTab, setCompareTab] = useState<CompareTab>('business')
  const [showBusiness, setShowBusiness] = useState(true)
  const [showSystem, setShowSystem] = useState(true)
  const [focusMode, setFocusMode] = useState(true)
  const [colorBy, setColorBy] = useState<'source' | 'mode'>('source')
  const [hoveredRouteId, setHoveredRouteId] = useState<string | null>(null)
  const [showAirspaces, setShowAirspaces] = useState(false)
  const [active, setActive] = useState<{ key: string; id: string } | undefined>(() => {
    const saved = state.adoptedRoutes[current]
    return saved ? { key: viewKey, id: saved.option.routeId } : undefined
  })
  const [activeLeg, setActiveLeg] = useState<MapHit['leg']>()
  const [viaOpen, setViaOpen] = useState(false)
  const [avoidType, setAvoidType] = useState<AvoidType>('all')
  const [hideCard, setHideCard] = useState(false)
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
  const recommended = showSystem ? businessEval.bestSystemRoute : undefined
  const selected =
    activeBusinessRoute ??
    activeSystemRoute ??
    recommended ??
    (showBusiness ? businessEval.bestAvailableBackup?.route : undefined) ??
    visibleBusinessRoutes[0]
  const primaries = businessEval.primaries
    .filter((item) => item.route.legs.length)
    .sort((a, b) => a.route.metrics.transitDays - b.route.metrics.transitDays)
  const selectedChain = selected && transportChain(selected).key
  const primary =
    selected && !query.via.length
      ? (primaries.find((item) => transportChain(item.route).key === selectedChain) ??
        primaries.find((item) => item.mode === selected.mode))
      : undefined
  const focusedId = selected?.routeId
  const pairedRouteId = useMemo(() => {
    if (!focusedId) return undefined
    const biz = businessEval.backups.find((item) => item.route.routeId === focusedId)
    if (biz) return biz.systemComparisonRoute?.routeId
    const matchedBiz = businessEval.matchedBusinessBySystemRouteId.get(focusedId)
    if (matchedBiz) {
      const target = businessEval.backups.find((item) => item.path.id === matchedBiz.pathId)
      if (target) return target.route.routeId
    }
    const system = systemRoutes.find((route) => route.routeId === focusedId)
    if (!system) return undefined
    const chain = transportChain(system).key
    const sameChain = businessEval.backups
      .filter((item) => item.availability === 'available' && transportChain(item.route).key === chain)
      .sort((a, b) => compareMetrics(a.route, b.route, objective))[0]
    return (sameChain ?? businessEval.bestAvailableBackup)?.route.routeId
  }, [focusedId, businessEval, systemRoutes, objective])
  const { renderedMapRoutes, repIdByMemberId, membersByRep, hoveredRouteIds } = useMemo(
    () =>
      groupRouteCorridors(mapRoutes, {
        focusedId,
        pairedRouteId,
        selectedId: selected?.routeId,
        hoveredRouteId,
        language,
        badgeByRouteId,
        colorBy,
        focusMode,
      }),
    [
      mapRoutes,
      focusedId,
      pairedRouteId,
      selected?.routeId,
      hoveredRouteId,
      language,
      badgeByRouteId,
      colorBy,
      focusMode,
    ],
  )
  const corridor = focusedId ? membersByRep.get(repIdByMemberId.get(focusedId) ?? focusedId) : undefined
  const visiblePair =
    focusMode && pairedRouteId && repIdByMemberId.has(pairedRouteId) ? pairedRouteId : undefined
  const layersHidden = !mapRoutes.length && Boolean(businessRoutes.length || systemRoutes.length)
  const select = (id: string) => {
    if (businessRoutes.some((route) => route.routeId === id)) setShowBusiness(true)
    if (systemRoutes.some((route) => route.routeId === id)) setShowSystem(true)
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
  const avoidedName = (id: string) => {
    const node = byId.get(ids.router(id))
    return node ? nodeName(node, language) : (anchors[id]?.name[language] ?? id)
  }
  const blockedSet = new Set(routeAvoid)
  const selectedBlockers = selected?.businessMeta?.blockedBy ?? empty
  const selectedBlockerRefSet = new Set(selectedBlockers.map((b) => ids.reference(b.id)))
  const selectedBlockerRouterSet = new Set(selectedBlockers.map((b) => ids.router(b.id)))
  const { laneIds } = useRiskSelection(state)
  const priority = laneIds.filter((id) => state.lanes.some((lane) => lane.id === id))
  const baseMarkers: MapOverlay[] = (selected?.waypoints ?? [])
    .filter((waypoint) => waypoint.type !== 'airspace' && !/^AS_/.test(waypoint.id))
    .map((waypoint) => {
      const refId = ids.reference(waypoint.id)
      const isBlocked =
        blockedSet.has(waypoint.id) ||
        selectedBlockerRouterSet.has(waypoint.id) ||
        selectedBlockerRefSet.has(refId)
      const baseLabel =
        (waypoint.role === 'destination' ? countryDestinationName(refId, language) : undefined) ??
        nodeName(byId.get(waypoint.id) ?? waypoint, language)
      return {
        id: waypoint.id,
        point: [waypoint.lon, waypoint.lat],
        label: isBlocked ? `${zh ? '受阻 · ' : 'Blocked · '}${baseLabel}` : baseLabel,
        node: { ...byId.get(waypoint.id), ...waypoint },
        kind: isBlocked ? 'risk' : waypoint.type === 'chokepoint' ? 'choke' : 'waypoint',
        tone: isBlocked ? 'critical' : waypoint.type === 'chokepoint' ? 'high' : 'guarded',
        compactWaypoint: !isBlocked && waypoint.type !== 'chokepoint',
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
    ) as
      | (typeof selected extends undefined
          ? never
          : NonNullable<typeof selected>['chokepoints'][number] & { lon?: number; lat?: number })
      | undefined
    const lon = node?.lon ?? anchor?.lon ?? cp?.lon
    const lat = node?.lat ?? anchor?.lat ?? cp?.lat
    if (lon == null || lat == null) return
    existingMarkerIds.add(routerId)
    const name = rawLabel || (node ? nodeName(node, language) : (anchor?.name[language] ?? refId))
    extraBlockerMarkers.push({
      id: routerId,
      point: [lon, lat],
      label: `${zh ? '受阻 · ' : 'Blocked · '}${name}`,
      node:
        node ??
        (anchor
          ? { id: routerId, type: anchor.kind, lon, lat, name_zh: anchor.name.zh, name_en: anchor.name.en }
          : undefined),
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
      (space) => blockerAirspaceIds.has(space.id) || blockerAirspaceIds.has(ids.reference(space.id)),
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
  const noVia = Boolean(
    !isFetchingRoutes && query.via.length && routesResult?.data && !routesResult.data.routes.length,
  )
  const mapStatus =
    (isFetchingRoutes && routesResult?.data
      ? zh
        ? '正在更新，暂时显示上次路线'
        : 'Updating, showing previous routes'
      : undefined) ??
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
              ? zh
                ? '此条件下没有系统推演路径'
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
          {query.via.length > 0 && query.modes.length > 0 && (
            <>
              <label className="network-check">
                <input
                  type="checkbox"
                  checked={!!query.segmentModes}
                  onChange={(event) =>
                    setRouteSelection({
                      segmentModes: event.target.checked
                        ? Array(query.via.length + 1).fill(query.modes[0])
                        : undefined,
                    })
                  }
                />
                指定各段运输方式
              </label>
              {query.segmentModes?.map((mode, i, modes) => (
                <label key={i} className="route-field-label">
                  第 {i + 1} 段
                  <select
                    value={mode}
                    onChange={(event) =>
                      setRouteSelection({
                        segmentModes: modes.map((m, j) =>
                          i === j ? (event.target.value as RoutingMode) : m,
                        ),
                      })
                    }
                  >
                    {query.modes.map((m) => (
                      <option key={m} value={m}>
                        {modeTitle(m, language)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </>
          )}
          {zh && <small>系统搜索空海陆需勾选空运、海运和陆运，铁海陆需勾选海运和陆运。</small>}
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
            {(['fastest', 'cheapest'] as const).map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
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
                {avoidedName(id)}
                <X size={12} />
              </button>
            ))}
          </div>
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
          <div className="route-map-layout">
            <MultimodalMapCanvas
              language={language}
              routes={renderedMapRoutes}
              markers={routeMarkers}
              selectedRoute={
                selected ? (repIdByMemberId.get(selected.routeId) ?? selected.routeId) : undefined
              }
              hoveredId={hoveredRouteId ? (repIdByMemberId.get(hoveredRouteId) ?? hoveredRouteId) : null}
              onHover={(id) => setHoveredRouteId(id && badgeByRouteId.has(id) ? id : null)}
              spaces={visibleSpaces}
              airspaceName={(id) => {
                const space = spaces?.data?.find((item) => item.id === id || item.id === ids.router(id))
                return space ? nodeName(space, language) : avoidedName(id)
              }}
              showSpaces={showAirspaces}
              avoid={routeAvoid}
              height={462}
              fitPoints={fitPoints}
              fitKey={`${viewKey}:${!!selected && !hideCard}`}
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
                  title={selected?.nodeSequence.join(' → ')}
                  value={selected?.routeId ?? ''}
                  onChange={(event) => select(event.target.value)}
                >
                  {visibleBusinessRoutes.length > 0 && (
                    <optgroup label={zh ? '业务备选路线' : 'Business backup routes'}>
                      {visibleBusinessRoutes.map((route) => (
                        <option value={route.routeId} key={route.routeId}>
                          [{badgeByRouteId.get(route.routeId)}] {routeTitle(route)[language]} ·{' '}
                          {route.businessMeta?.availability === 'available'
                            ? zh
                              ? '路径未受阻'
                              : 'Available'
                            : zh
                              ? '路径受阻'
                              : 'Blocked'}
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
              {layersHidden && (
                <div className="route-layer-empty" role="status">
                  已隐藏所有路线
                  <button
                    className="text-button"
                    onClick={() => {
                      setShowBusiness(true)
                      setShowSystem(true)
                    }}
                  >
                    恢复显示
                  </button>
                </div>
              )}
              {mapStatus && (
                <div className="map-route-status" role="status">
                  {mapStatus}
                  {routesResult?.error && (
                    <button className="text-button" onClick={retry}>
                      {zh ? '重试' : 'Retry'}
                    </button>
                  )}
                </div>
              )}
              {selected && hideCard && (
                <button className="button route-card-reopen" onClick={() => setHideCard(false)}>
                  {zh ? '显示路线详情' : 'Show route details'}
                </button>
              )}
            </MultimodalMapCanvas>
            {selected && !hideCard && (
              <SelectedRouteCard
                key={selected.routeId}
                corridor={corridor}
                badges={badgeByRouteId}
                select={select}
                pairedBadge={visiblePair ? badgeByRouteId.get(visiblePair) : undefined}
                route={selected}
                baseline={primary?.route}
                replacing={Boolean(state.adoptedRoutes[current])}
                badge={badgeByRouteId.get(selected.routeId)}
                leg={selected.legs.find((leg) => leg === activeLeg)}
                language={language}
                names={byId}
                adopted={Boolean(
                  state.adoptedRoutes[current] &&
                  decisionSignature(state.adoptedRoutes[current].option) === decisionSignature(selected),
                )}
                close={() => setHideCard(true)}
                adopt={
                  !isFetchingRoutes && matchesRouteQuery(selected, query)
                    ? () => adopt(query, selected)
                    : undefined
                }
              />
            )}
          </div>
          <div className="map-legend route-map-legend">
            <button
              type="button"
              className={`legend-toggle${businessRoutes.length && showBusiness ? ' active' : ''}`}
              disabled={!businessRoutes.length}
              aria-pressed={!!businessRoutes.length && showBusiness}
              onClick={() => setShowBusiness((v) => !v)}
            >
              {colorBy === 'source' && <i className="legend-line business-track" />}
              {zh ? `业务路线 (${businessRoutes.length})` : `Business (${businessRoutes.length})`}
            </button>
            <button
              type="button"
              className={`legend-toggle${systemRoutes.length && showSystem ? ' active' : ''}`}
              disabled={!systemRoutes.length}
              aria-pressed={!!systemRoutes.length && showSystem}
              onClick={() => setShowSystem((v) => !v)}
            >
              {colorBy === 'source' && <i className="legend-line system-solid" />}
              {zh ? `系统推演 (${systemRoutes.length})` : `System (${systemRoutes.length})`}
            </button>
            <button
              type="button"
              className={`legend-toggle${mapRoutes.length && focusMode ? ' active' : ''}`}
              disabled={!mapRoutes.length}
              aria-pressed={!!mapRoutes.length && focusMode}
              onClick={() => setFocusMode((v) => !v)}
            >
              {zh ? '聚焦对比' : 'Focus pair'}
            </button>
            <span className="legend-sep" aria-hidden="true" />
            {colorBy === 'source' ? (
              <>
                <span>
                  <i className="legend-line" style={{ borderColor: 'var(--good-fill)' }} />
                  {zh ? '路径未受阻' : 'Business avail.'}
                </span>
                <span>
                  <i className="legend-line baseline" />
                  {zh ? '路径受阻' : 'Blocked'}
                </span>
                <span>
                  <i className="legend-line system-solid" />
                  {zh ? '→ 系统推演' : 'System'}
                </span>
              </>
            ) : (
              <>
                <span>→ 系统推演</span>
                <span>
                  <i className="legend-line baseline" />
                  路径受阻
                </span>
                {routingModes
                  .filter((mode) => mapRoutes.some((route) => route.legs.some((leg) => leg.mode === mode)))
                  .map((mode) => (
                    <span key={mode}>
                      <i className="legend-line" style={{ borderColor: `var(--map-${mode})` }} />
                      {modeTitle(mode, language)}
                    </span>
                  ))}
              </>
            )}
            <span title={zh ? '里程已计入绕行估算，图上仍显示原航线' : 'Distance includes the estimated detour. The original path is shown.'}>
              <i className="legend-line estimated" />
              {zh ? '绕行估算' : 'Estimated detour'}
            </span>
          </div>
        </section>
        {(routesResult?.data || businessEval.lane) && (
          <RouteComparison
            objective={objective}
            updating={isFetchingRoutes}
            systemRoutes={systemRoutes}
            businessEval={businessEval}
            hasModesSelected={query.modes.length > 0}
            language={language}
            pairedId={visiblePair}
            active={selected?.routeId}
            select={select}
            tab={compareTab}
            onTabChange={setCompareTab}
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
