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
import { buildCompareModel, formatCostMultiplier, formatDeltaDays, formatKm } from '../../map/compare-model'
import { detourChipLabels, withDetourEstimate } from '../../map/detour-labels'
import {
  routingModes,
  type CompareLayer,
  type CompareRoute,
  type GraphNode,
  type Leg,
  type RouteQuery,
} from '../../map/types'
import type { AppState, Coordinates, Language } from '../../types'
import { Badge } from '../ui'
import { MultimodalMapCanvas, type MapHit, type MapOverlay } from '../MultimodalMapCanvas'
import { NodePicker } from '../atlas/NodePicker'
import { roleLabel, RouteComparison } from './RouteComparison'

const empty: never[] = []
const fetchSpaces = () => multimodalDataService.layer('airspace')
const avoids = ['all', 'chokepoint', 'airspace', 'node'] as const
type AvoidType = (typeof avoids)[number]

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
  const overrides = useRouteParamOverrides()
  const [attempt, setAttempt] = useState(0)
  const fetchComparison = useMemo(() => () => multimodalDataService.compare(query), [query, attempt, overrides])
  const comparison = useMapResource(
    query.from && query.to && query.modes.length ? fetchComparison : undefined,
  )
  const model = useMemo(
    () => (comparison?.data ? buildCompareModel(comparison.data) : undefined),
    [comparison?.data],
  )
  const [objective, setObjective] = useState<'balanced' | 'fastest' | 'cheapest'>('balanced')
  const [layer, setLayer] = useState<CompareLayer>('both')
  const [active, setActive] = useState<{ key: string; id: string }>()
  const [activeLeg, setActiveLeg] = useState<MapHit['leg']>()
  const [viaOpen, setViaOpen] = useState(false)
  const [avoidType, setAvoidType] = useState<AvoidType>('all')
  const [hideCard, setHideCard] = useState(false)
  const current = planKey(query, state.lanes)
  const viewKey = `${query.from}/${query.to}/${query.via.join('/')}`
  const shown = model?.getRoutes(layer) ?? empty
  const matchingVia = query.via.length ? shown.filter((route) => route.compareRole === 'via') : []
  const candidates = shown.filter((route) => matchesRouteQuery(route, query))
  const objectivePick =
    objective === 'balanced'
      ? undefined
      : [...candidates].sort((a, b) =>
          objective === 'fastest'
            ? a.metrics.transitDays - b.metrics.transitDays
            : a.metrics.costIndex - b.metrics.costIndex,
        )[0]
  const selected =
    shown.find((route) => active?.key === viewKey && route.routeId === active.id) ??
    objectivePick ??
    matchingVia[0] ??
    shown.find((route) => route.routeId === state.adoptedRoutes[current]?.option.routeId) ??
    shown.find((route) => route.routeId === model?.defaultRouteId(layer)) ??
    shown[0]
  const select = (id: string) => {
    setActive({ key: viewKey, id })
    setActiveLeg(undefined)
    setHideCard(false)
  }
  const fitPoints = useMemo(
    () =>
      model?.baselineRoutes
        .concat(model.disruptedRoutes)
        .flatMap((route) => route.legs.flatMap((leg) => leg.geometry ?? [])),
    [model],
  )
  const avoided = state.avoidedAnchors.map(ids.router)
  const avoidedSet = new Set(avoided)
  const avoidedNames = useMemo(
    () => new Map(nodes.map((node) => [node.id, nodeName(node, language)])),
    [nodes, language],
  )
  const routeAvoid = comparison?.data?.avoid ?? avoided
  const blockedSet = new Set(routeAvoid)
  const priority = [
    ...new Set([...uniqueLanes(deriveSelectedImpacts(state.events, state.selectedEventIds)), ...topLanes]),
  ].filter((id) => state.lanes.some((lane) => lane.id === id))
  const routeMarkers: MapOverlay[] = (selected?.waypoints ?? []).map((waypoint) => ({
    id: waypoint.id,
    point: [waypoint.lon, waypoint.lat],
    label:
      (waypoint.role === 'destination' ? countryDestinationName(ids.reference(waypoint.id), language) : undefined)
      ?? nodeName(byId.get(waypoint.id) ?? waypoint, language),
    node: { ...byId.get(waypoint.id), ...waypoint },
    kind: waypoint.type === 'chokepoint' ? 'choke' : 'waypoint',
    tone: blockedSet.has(waypoint.id) ? 'critical' : waypoint.type === 'chokepoint' ? 'high' : 'guarded',
    selected: ['origin', 'destination', 'via'].includes(waypoint.role ?? ''),
    content:
      waypoint.id !== ids.router(query.from) && waypoint.id !== ids.router(query.to) ? (
        <button className="button" onClick={() => toggleAvoid(ids.reference(waypoint.id))}>
          {avoidedSet.has(waypoint.id)
            ? zh
              ? '移出受阻'
              : 'Remove disruption'
            : zh
              ? '避让并计算'
              : 'Avoid and recalculate'}
        </button>
      ) : undefined,
  }))
  const avoidLabels = [
    zh ? '全部' : 'All',
    zh ? '海运咽喉' : 'Sea chokepoints',
    zh ? '空域' : 'Airspace',
    zh ? '节点' : 'Nodes',
  ]
  const validEndpoints = Boolean(query.from && query.to)
  const noVia = Boolean(query.via.length && comparison?.data && !comparison.data.viaRoutes?.length)
  const mapStatus =
    comparison?.error ??
    spaces?.error ??
    catalog?.error ??
    (!validEndpoints
      ? zh
        ? '请选择起点和终点'
        : 'Choose an origin and a destination'
      : !query.modes.length
        ? zh
          ? '至少选择一种运输方式'
          : 'Select at least one transport mode'
        : !comparison?.data
          ? zh
            ? '正在计算路径…'
            : 'Comparing routes…'
          : noVia
            ? zh
              ? '没有满足指定中转点的可用路径'
              : 'No route serves the selected stops'
            : !shown.length || !model?.disruptedRoutes.length
              ? zh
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
            {routingModes.map((mode) => (
              <label className="network-check" key={mode}>
                <input
                  type="checkbox"
                  checked={query.modes.includes(mode)}
                  onChange={(event) =>
                    setRouteSelection({
                      modes: event.target.checked
                        ? [...query.modes, mode]
                        : query.modes.filter((item) => item !== mode),
                    })
                  }
                />
                <i style={{ background: `var(--map-${mode})` }} />
                {modeTitle(mode, language)}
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
            {model && Object.keys(overrides).length > 0 && (
              <Badge tone="guarded">已使用自定义参数（{Object.keys(overrides).length} 项）</Badge>
            )}
            <RouteParameters />
          </div>
          <MultimodalMapCanvas
            language={language}
            routes={shown}
            markers={routeMarkers}
            selectedRoute={selected?.routeId}
            spaces={spaces?.data}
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
            {shown.length > 0 && (
              <select
                className="network-route-picker"
                aria-label={zh ? '显示路线' : 'Select route'}
                value={selected?.routeId ?? ''}
                onChange={(event) => select(event.target.value)}
              >
                {shown.map((route, i) => (
                  <option value={route.routeId} key={route.routeId}>
                    {i + 1}. {routeTitle(route)[language]} · {roleLabel(route.compareRole, language)}
                  </option>
                ))}
              </select>
            )}
            {mapStatus && (
              <div className="map-route-status" role="status">
                {mapStatus}
                {comparison?.error && (
                  <button className="text-button" onClick={() => setAttempt((value) => value + 1)}>
                    {zh ? '重试' : 'Retry'}
                  </button>
                )}
              </div>
            )}
            {selected && !hideCard && (
              <SelectedRouteCard
                route={selected}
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
              {query.modes.map((mode) => (
                <span key={mode}>
                  <i className="legend-line" style={{ borderColor: `var(--map-${mode})` }} />
                  {modeTitle(mode, language)}
                </span>
              ))}
              <span>
                <i className="legend-line baseline" />
                {zh ? '受阻基线' : 'Disrupted baseline'}
              </span>
              <span>
                <i className="legend-line estimated" />
                {zh ? '估算线' : 'Estimated line'}
              </span>
            </div>
          </MultimodalMapCanvas>
        </section>
        {model && (
          <RouteComparison
            model={model}
            language={language}
            layer={layer}
            setLayer={setLayer}
            active={selected?.routeId}
            select={select}
          />
        )}
      </div>
    </div>
  )
}

function SelectedRouteCard({
  route,
  leg,
  language,
  names,
  adopted,
  close,
  adopt,
}: {
  route: CompareRoute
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
          <strong>{routeTitle(route)[language]}</strong>
        </div>
        <button className="icon-button" aria-label={t('close')} onClick={close}>
          <X size={14} />
        </button>
      </div>
      <div className="chip-row">
        <Badge tone={route.isAffected ? 'critical' : 'guarded'}>
          {roleLabel(route.compareRole, language)}
        </Badge>
        {route.modeled && <Badge>{zh ? '估算' : 'Estimated'}</Badge>}
        {detourChipLabels(route, label, language).map((chip) => (
          <Badge key={chip} tone="high">
            {chip}
          </Badge>
        ))}
      </div>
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
      {adopt && (
        <button
          className={`button ${adopted ? 'adopted' : 'primary'}`}
          onClick={adopt}
          title={adopted ? t('undoAdopt') : undefined}
        >
          {adopted ? <Check size={14} /> : <ArrowRight size={14} />} {t(adopted ? 'routeAdopted' : 'adopt')}
        </button>
      )}
    </article>
  )
}
