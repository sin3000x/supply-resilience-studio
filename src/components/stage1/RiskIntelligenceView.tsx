import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Calculator,
  ChevronDown,
  ChevronRight,
  Globe2,
  Hash,
  Layers,
  ListFilter,
  MapPin,
  Plus,
  Radio,
  Search,
  Settings2,
  ShieldAlert,
  Ship,
  Waves,
  Wind,
  ChartNoAxesCombined,
  X,
} from 'lucide-react'
import { anchors, avoidanceIds, channels, endpointDisplayName, laneLabel, severity, stampLabel, uniqueLanes } from '../../services/scenarioCatalog'
import { deriveSelectedImpacts, deriveSignals, deriveTimelineDates, eventDateKey } from '../../services/riskIntelligenceService'
import { pair, translator } from '../../i18n'
import { createId } from '../../id'
import type { AppState, Channel, Coordinates, NewsSource, ReferenceLane, RiskEvent, SourceCategory, WatchlistKeyword } from '../../types'
import { Badge, Modal, Tabs, Toggle } from '../ui'
import { MultimodalMapCanvas, type MapOverlay, type MapRoute } from '../MultimodalMapCanvas'
import { multimodalDataService, nodeName, useMapResource } from '../../services/multimodalDataService'
import { anchorGraphNode, loadRiskLaneRoutes, routeRoleLabel } from '../../services/laneRoutes'
import { modeTitle } from '../../map/mode-labels'
import { layerName, useGraphLayers } from '../atlas/graphLayers'
import type { GraphLayer } from '../../map/types'
import { RiskPropagationFlow } from './RiskPropagationFlow'
import { EventScoreBreakdownPanel, MathFormula, RISK_FORMULA_TEX, RiskScoreModelModal } from './RiskScoreBreakdown'
import { RISK_SCORE_FACTORS, formatFactorValue } from '../../services/riskScoring'

const categories: SourceCategory[] = ['world', 'regional', 'trade', 'shipping', 'official', 'weather', 'market']
const periods = [{ id: '24h', days: 1 }, { id: '3d', days: 3 }, { id: '7d', days: 8 }, { id: 'all', days: Infinity }] as const
const riskMapExtent: Coordinates[] = [[16, -28], [120, 41]]
const iconByChannel = { maritime: Waves, policy: ShieldAlert, weather: Wind, market: ChartNoAxesCombined }
const channelStyle = { maritime: 'plain', policy: 'plain', weather: 'plain', market: 'plain' } as const
const markerOffsets: [number, number][] = [[23, -14], [-14, 20], [-11, -21], [30, 17], [-15, 2], [-19, -8]]
const extraMapHubs = ['city:CNGGZ', 'city:CNSNZ', 'city:HKHKG', 'city:AEDXB', 'city:SARUH', 'city:EGCAI', 'city:KWKWI', 'city:QADOH', 'city:OMMCT', 'city:BHAMH'] as const
const hubOffsets: Partial<Record<typeof extraMapHubs[number], [number, number]>> = {
  'city:CNGGZ': [-36, -12],
  'city:CNSNZ': [8, -6],
  'city:HKHKG': [8, 12],
  'city:AEDXB': [10, -8],
  'city:SARUH': [-12, 8],
  'city:KWKWI': [8, -14],
  'city:BHAMH': [-44, -14],
  'city:QADOH': [-36, 8],
  'city:OMMCT': [10, 6],
}

export function RiskIntelligenceView({
  state,
  toggleEvent,
  goNext,
  goDecision,
  openLane,
  setSources,
  setWatchlist,
  openAtlas,
}: {
  state: AppState
  toggleEvent: (id: string) => void
  goNext: () => void
  goDecision: () => void
  openLane: (laneId: string) => void
  setSources: (sources: NewsSource[]) => void
  setWatchlist: (watchlist: WatchlistKeyword[]) => void
  openAtlas: () => void
}) {
  const { language, events, feedWindow, selectedEventIds, sources, watchlist } = state
  const t = translator(language)
  const zh = language === 'zh'
  const [enabledLayers, setEnabledLayers] = useState<GraphLayer[]>([])
  const [showChokes, setShowChokes] = useState(true)
  const [showHubs, setShowHubs] = useState(true)
  const [layersOpen, setLayersOpen] = useState(false)
  const layerControlRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!layersOpen) return
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !layerControlRef.current?.contains(event.target)) {
        setLayersOpen(false)
      }
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [layersOpen])
  const { loaded, errors } = useGraphLayers(enabledLayers)
  const graph = useMapResource(multimodalDataService.nodes)
  const contextLoader = useMemo(() => {
    if (!graph?.data) return undefined
    return () => loadRiskLaneRoutes(state.lanes, graph.data!)
  }, [graph?.data, state.lanes])
  const context = useMapResource(contextLoader, { keepPreviousData: true })
  const timelineDates = deriveTimelineDates(feedWindow)
  const [channel, setChannel] = useState<'all' | Channel>('all')
  const [signalsOpen, setSignalsOpen] = useState(false)
  const [watchlistOpen, setWatchlistOpen] = useState(false)
  const [period, setPeriod] = useState<typeof periods[number]['id']>('7d')
  const [sourceOpen, setSourceOpen] = useState(false)
  const [sourceCategory, setSourceCategory] = useState<'all' | SourceCategory>('all')
  const [query, setQuery] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [activeKeyword, setActiveKeyword] = useState<string | null>(null)
  const [keywordFilterOnly, setKeywordFilterOnly] = useState(true)
  const [hovered, setHovered] = useState<string | null>(null)
  const [hoveredLane, setHoveredLane] = useState<string | null>(null)
  const [selectedLaneId, setSelectedLaneId] = useState<string | null>(null)
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string[]>([])
  const [scoreModelOpen, setScoreModelOpen] = useState(false)

  const latestDate = timelineDates[timelineDates.length - 1] ?? feedWindow.end
  const periodDays = periods.find(item => item.id === period)!.days
  const startDate = periodDays === Infinity
    ? timelineDates[0] ?? feedWindow.start
    : timelineDates[Math.max(0, timelineDates.length - periodDays)] ?? feedWindow.start
  const enabledKeywords = watchlist.filter(item => item.enabled)
  const enabledEventIds = new Set(enabledKeywords.flatMap(item => item.eventIds))
  const keyword = watchlist.find(item => item.id === activeKeyword && item.enabled)
  const isKeywordNarrowed = Boolean(keyword) || (keywordFilterOnly && enabledKeywords.length < watchlist.length)

  const scopedEvents = events.filter(event => {
    const eventDate = eventDateKey(event.date)
    return (
      eventDate <= latestDate &&
      eventDate >= startDate &&
      (keyword ? keyword.eventIds.includes(event.id) : (!keywordFilterOnly || enabledEventIds.has(event.id)))
    )
  })
  const filtered = scopedEvents.filter(event =>
    channel === 'all' || event.channel === channel || (channel === 'maritime' && event.channel === 'policy'),
  )

  const currentIds = filtered.map(event => event.id)
  const enabledSources = new Set(sources.filter(source => source.enabled).map(source => source.name))
  const visibleSignals = deriveSignals(events).filter(signal => currentIds.includes(signal.eventId) && enabledSources.has(signal.source))
  const activeLanes = new Set(uniqueLanes(deriveSelectedImpacts(events, selectedEventIds)))
  const focusedLanes = new Set(uniqueLanes(events.find(event => event.id === hovered)?.lanes ?? []))

  const selectedRouteObj = context?.data?.find(route => route.routeId === selectedRoute)
  const hasFocus = Boolean(focusedLanes.size || hoveredLane || selectedLaneId || selectedRoute)
  const routes: MapRoute[] = context?.data?.map(route => {
    const id = route.laneId!
    const isFocused = selectedRoute
      ? (route.routeId === selectedRoute || focusedLanes.has(id) || hoveredLane === id)
      : (focusedLanes.has(id) || hoveredLane === id || selectedLaneId === id)
    return {
      ...route,
      touchesAvoidance: false,
      soft: true,
      muted: hasFocus && !isFocused,
      label: laneLabel(id, language, state.lanes),
      emphasis: isFocused
        ? 'focus'
        : activeLanes.has(id)
          ? 'highlight'
          : 'context',
    }
  }) ?? []

  const laneChips = routes.filter((route, index, all) =>
    all.findIndex(item => item.laneId === route.laneId) === index,
  )
  const detectedModes = (['sea', 'air', 'rail', 'road'] as const).filter(mode =>
    routes.some(route => route.legs.some(leg => leg.mode === mode)),
  )
  const visibleModes = detectedModes.length ? detectedModes : (['sea', 'air'] as const)
  const selectedGeometry = selectedRoute
    ? (selectedRouteObj?.legs.flatMap(leg => leg.geometry ?? []) ?? [])
    : selectedLaneId
      ? routes.filter(route => route.laneId === selectedLaneId).flatMap(route => route.legs.flatMap(leg => leg.geometry ?? []))
      : []

  const roleLabel = (route: MapRoute) => routeRoleLabel(route.routeRole ?? 'primary', language)
  const routeMetrics = (route: MapRoute) => route.metrics ? [
    `${Math.round(route.metrics.distanceKm).toLocaleString(language)} km`,
    `${route.metrics.transitDays.toFixed(1)} ${zh ? '天' : 'd'}`,
  ].join(' · ') : ''
  const routePassages = (route: MapRoute) => `${zh ? '途经咽喉' : 'Chokepoints'} · ${route.chokepoints.map(cp => nodeName(cp, language)).join(' · ') || '—'}`

  const airspaceEvents = useMemo(
    () => new Map((loaded.airspace ?? []).flatMap(space => space.refId ? [[space.refId, space.id]] : [])),
    [loaded.airspace],
  )
  const affectedAirspaces = [...new Set(
    filtered
      .filter(event => selectedEventIds.includes(event.id) || event.id === hovered)
      .flatMap(event => event.anchors.flatMap(id => airspaceEvents.get(id) ?? [])),
  )]
  for (const id of state.avoidedAnchors) {
    const space = airspaceEvents.get(id)
    if (space && !affectedAirspaces.includes(space)) affectedAirspaces.push(space)
  }

  const baseMarkers: MapOverlay[] = [
    ...(showChokes ? avoidanceIds : [])
      .filter(id => id !== avoidanceIds[3])
      .filter(id => !filtered.some(event => {
        const anchor = anchors[id]
        return event.anchors[0] === id || (
          anchor.lon !== null && anchor.lat !== null &&
          Math.hypot(event.coordinates[0] - anchor.lon, event.coordinates[1] - anchor.lat) < 2
        )
      }))
      .map(id => ({
        id,
        point: [anchors[id].lon, anchors[id].lat] as [number, number],
        label: anchors[id].name[language],
        node: anchorGraphNode(anchors[id]),
        kind: 'choke' as const,
        tone: 'high' as const,
      })),
    ...(showHubs ? extraMapHubs : []).map(id => {
      const baseNode = anchorGraphNode(anchors[id])
      return {
        id,
        point: [anchors[id].lon, anchors[id].lat] as [number, number],
        label: endpointDisplayName(id, language),
        node: baseNode
          ? {
              ...baseNode,
              name_zh: endpointDisplayName(id, 'zh'),
              name_en: endpointDisplayName(id, 'en'),
            }
          : undefined,
        kind: 'hub' as const,
        offset: hubOffsets[id],
      }
    }),
    ...filtered.map((event): MapOverlay => {
      const index = events.indexOf(event)
      const selected = selectedEventIds.includes(event.id)
      const baseShort = event.shortLabel?.[language] ?? anchors[event.anchors[0]]?.name[language] ?? event.id
      const short = `${baseShort} · ${event.score}`
      return {
        id: event.id,
        point: event.coordinates,
        label: event.title[language],
        short,
        offset: markerOffsets[index % markerOffsets.length],
        kind: 'risk' as const,
        tone: severity(event.score),
        selected,
        content: (
          <>
            <div className="chip-row">
              <Badge tone={severity(event.score)}>{event.score} · {t(severity(event.score))}</Badge>
              <Badge>{t(event.channel)}</Badge>
            </div>
            <p>{event.summary[language]}</p>
            <div className="map-popup-meta">{uniqueLanes(event.lanes).length} {t('laneImpact')}</div>
            {event.scoreBreakdown && (
              <details>
                <summary>{zh ? '评分依据' : 'Score rationale'}</summary>
                <div className="popup-score-eq">
                  <MathFormula
                    tex={`${formatFactorValue('H', event.scoreBreakdown.H.value)} \\times ${formatFactorValue('C_event', event.scoreBreakdown.C_event.value)} \\times ${formatFactorValue('T', event.scoreBreakdown.T.value)} \\times ${formatFactorValue('E', event.scoreBreakdown.E.value)} = ${event.scoreBreakdown.rawScore.toFixed(1)} \\rightarrow \\mathbf{${event.scoreBreakdown.score}}`}
                  />
                </div>
                {RISK_SCORE_FACTORS.map(meta => {
                  const factor = event.scoreBreakdown![meta.key]
                  return (
                    <div key={meta.key} className="popup-score-item">
                      <small>
                        <MathFormula tex={`${meta.tex} = ${formatFactorValue(meta.key, factor.value)}`} /> · {meta.shortLabel[language]}
                      </small>
                      <p>{factor.rationale[language]}</p>
                    </div>
                  )
                })}
              </details>
            )}
            <details>
              <summary>{zh ? '查看证据' : 'View evidence'}</summary>
              {event.evidence.map(evidence => (
                <div key={evidence.headline}>
                  <small>{evidence.source} · {stampLabel(evidence.date)}</small>
                  <p>{evidence.headline}</p>
                </div>
              ))}
            </details>
            <button className="button" onClick={() => toggleEvent(event.id)}>{t(selected ? 'deselect' : 'select')}</button>
          </>
        ),
      }
    }),
  ]

  const markers: MapOverlay[] = [
    ...baseMarkers,
    ...(selectedRouteObj?.waypoints ?? [])
      .filter(wp => !baseMarkers.some(marker =>
        (marker.kind === 'hub' || marker.kind === 'choke') &&
        Math.hypot(marker.point[0] - wp.lon, marker.point[1] - wp.lat) < 0.05,
      ))
      .map(wp => ({
        id: `wp:${wp.id}`,
        point: [wp.lon, wp.lat] as Coordinates,
        label: nodeName(wp, language),
        node: wp,
        kind: 'waypoint' as const,
        tone: 'guarded' as const,
        selected: true,
      })),
  ]

  const toggleExpanded = (id: string) => setExpanded(list => list.includes(id) ? list.filter(item => item !== id) : [...list, id])

  const addKeyword = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const value = keywordInput.trim()
    if (!value) return
    const match = watchlist.find(item => Object.values(item.label).some(label => label.toLowerCase() === value.toLowerCase()))
    if (match) {
      setKeywordFilterOnly(true)
      setActiveKeyword(match.id)
      if (!match.enabled) setWatchlist(watchlist.map(item => item.id === match.id ? { ...item, enabled: true } : item))
    } else {
      const eventIds = events
        .filter(item => [...Object.values(item.title), ...Object.values(item.summary), ...item.evidence.map(e => e.headline)]
          .some(text => text.toLowerCase().includes(value.toLowerCase())))
        .map(item => item.id)
      const id = createId()
      setWatchlist([...watchlist, { id, label: pair(value, value), enabled: true, count: eventIds.length, eventIds }])
      setKeywordFilterOnly(true)
      setActiveKeyword(id)
    }
    setKeywordInput('')
  }

  const addSource = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name')).trim()
    const url = String(data.get('url')).trim()
    if (!name || !/^https?:\/\//i.test(url) || sources.some(source => source.name.toLowerCase() === name.toLowerCase())) return
    setSources([...sources, { name, url, category: data.get('category') as SourceCategory, enabled: true }])
    setSourceCategory('all')
    event.currentTarget.reset()
  }

  return (
    <div className="stage-view stage-one">
      <div className="page-heading stage-one-heading">
        <div>
          <h1>{pair('中东非供应链风险与图谱传导总览', 'MEA Risk-to-Graph Impact Overview')[language]}</h1>
        </div>
        <div className="stage-one-utilities">
          <button type="button" className="button" onClick={() => setScoreModelOpen(true)}>
            <Calculator size={14} />
            {zh ? '评分模型' : 'Scoring model'}
          </button>
          <button type="button" className="button" onClick={() => setSignalsOpen(true)}>
            <Radio size={14} />
            {t('rawSignals')}
            <span className="code tnum">{visibleSignals.length}</span>
          </button>
          <button type="button" className={`button ${isKeywordNarrowed ? 'active-filter' : ''}`} onClick={() => setWatchlistOpen(true)}>
            <Hash size={14} />
            {t('watchlist')}
            {keyword
              ? <span className="utility-tag">{keyword.label[language]}</span>
              : keywordFilterOnly
                ? <span className="code tnum">{enabledKeywords.length}/{watchlist.length}</span>
                : <span className="utility-tag">{t('all')}</span>}
          </button>
          <button type="button" className="button" onClick={() => setSourceOpen(true)}>
            <Settings2 size={14} />
            {t('sources')}
            <span className="code tnum">{enabledSources.size}</span>
          </button>
        </div>
      </div>

      <div className="stage-one-unified">
        {/* Left rail: Compact Risk Event Selector */}
        <aside className="risk-event-rail surface" aria-label={t('eventTab')}>
          <div className="rail-head">
            <div className="rail-title">
              <ListFilter size={15} />
              <h2>{t('eventTab')}</h2>
              <Badge tone="plain">{selectedEventIds.length} / {filtered.length}</Badge>
            </div>
            <button
              type="button"
              className="rail-logic-card"
              onClick={() => setScoreModelOpen(true)}
              title={zh ? '查看完整风险评分公式与四因子说明' : 'View full risk scoring formula and factor details'}
            >
              <div className="rail-logic-head">
                <span className="rail-logic-title">
                  <Calculator size={13} />
                  {zh ? '评分逻辑' : 'Scoring logic'}
                </span>
                <span className="rail-logic-cta">
                  {zh ? '查看说明' : 'Details'}
                  <ChevronRight size={13} />
                </span>
              </div>
              <div className="rail-logic-formula">
                <MathFormula tex={RISK_FORMULA_TEX} />
              </div>
              <div className="rail-logic-sub">
                {zh ? '固有危害 · 跨源印证 · 时间紧迫 · 业务暴露' : 'Hazard · Corroboration · Urgency · Exposure'}
              </div>
            </button>
          </div>

          <div className="rail-channels">
            {([
              { id: 'all', label: 'all', Icon: ListFilter },
              { id: 'maritime', label: 'geopolitics', Icon: Ship },
              { id: 'weather', label: 'weather', Icon: Wind },
              { id: 'market', label: 'market', Icon: ChartNoAxesCombined },
            ] as const).map(({ id, label, Icon }) => {
              const count = scopedEvents.filter(e => id === 'all' || e.channel === id || (id === 'maritime' && e.channel === 'policy')).length
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setChannel(id)}
                  aria-pressed={channel === id}
                  className={`chip rail-channel-chip ${channel === id ? 'active' : ''}`}
                >
                  <Icon size={13} />
                  <span>{t(label)}</span>
                  <small className="tnum">{count}</small>
                </button>
              )
            })}
            {keyword ? (
              <button
                type="button"
                className="chip rail-channel-chip active"
                onClick={() => setActiveKeyword(null)}
                title={t('remove')}
              >
                <Hash size={12} />
                <span>{keyword.label[language]}</span>
                <X size={12} />
              </button>
            ) : keywordFilterOnly && enabledKeywords.length < watchlist.length ? (
              <button
                type="button"
                className="chip rail-channel-chip active"
                onClick={() => setKeywordFilterOnly(false)}
                title={t('keywordFilterAll')}
              >
                <Hash size={12} />
                <span>{t('watchlist')} {enabledKeywords.length}/{watchlist.length}</span>
                <X size={12} />
              </button>
            ) : null}
          </div>

          <div className="rail-event-list">
            {filtered.length ? (
              filtered.map(event => (
                <CompactEventCard
                  key={event.id}
                  event={event}
                  lanes={state.lanes}
                  language={language}
                  checked={selectedEventIds.includes(event.id)}
                  toggle={() => toggleEvent(event.id)}
                  expanded={expanded.includes(event.id)}
                  expand={() => toggleExpanded(event.id)}
                  onHover={setHovered}
                  onOpenModel={() => setScoreModelOpen(true)}
                />
              ))
            ) : (
              <div className="empty">{t('noEvents')}</div>
            )}
          </div>
        </aside>

        {/* Right main area: Map (Routes & Risk) + Unified Propagation Chain */}
        <div className="risk-canvas-main">
          <section className="surface map-card">
            <div className="section-head">
              <div className="section-title">
                <Globe2 size={16} className="section-head-icon" />
                <h2>{pair('风险态势与受影响现有路线', 'Situation Map & Impacted Existing Lanes')[language]}</h2>
                {(graph?.error || context?.error || Object.values(errors).some(Boolean)) && (
                  <small role="status">{zh ? '部分地图数据加载失败' : 'Some map data failed to load'}</small>
                )}
              </div>
              <div className="risk-map-controls">
                <div className="risk-layers-wrap" ref={layerControlRef}>
                  <button
                    type="button"
                    className="button"
                    aria-expanded={layersOpen}
                    onClick={() => setLayersOpen(v => !v)}
                  >
                    <Layers size={14} />
                    {zh ? '图层' : 'Layers'}
                  </button>
                  {layersOpen && (
                    <div className="risk-layers-popover surface">
                      {(['airspace', 'sea'] as const).map(layer => (
                        <label key={layer} className="network-check">
                          <input
                            type="checkbox"
                            checked={enabledLayers.includes(layer)}
                            onChange={event => setEnabledLayers(event.target.checked ? [...enabledLayers, layer] : enabledLayers.filter(id => id !== layer))}
                          />
                          {layer === 'sea' ? (zh ? '关键航道' : 'Sea lanes') : layerName(layer, language)}
                        </label>
                      ))}
                      <label className="network-check">
                        <input type="checkbox" checked={showChokes} onChange={event => setShowChokes(event.target.checked)} />
                        {zh ? '咽喉节点' : 'Chokepoints'}
                      </label>
                      <label className="network-check">
                        <input type="checkbox" checked={showHubs} onChange={event => setShowHubs(event.target.checked)} />
                        {zh ? '枢纽城市' : 'Hub cities'}
                      </label>
                    </div>
                  )}
                </div>
                <button type="button" className="text-button" onClick={openAtlas}>
                  {zh ? '查看全球航网 ↗' : 'Open Network Atlas ↗'}
                </button>
                <Tabs className="compact" value={period} onChange={setPeriod} items={periods.map(item => ({ id: item.id, label: item.id === 'all' ? t('all') : item.id }))} />
              </div>
            </div>

            {routes.length > 0 && (
              <div className="risk-route-strip">
                <span className="risk-route-label">{zh ? '现有路线' : 'Existing lanes'}</span>
                <div className="chip-row">
                  {laneChips.map(route => (
                    <button
                      key={route.laneId}
                      type="button"
                      className={`chip ${activeLanes.has(route.laneId!) ? 'impacted' : ''}`}
                      aria-pressed={selectedLaneId === route.laneId || selectedRouteObj?.laneId === route.laneId}
                      onMouseEnter={() => setHoveredLane(route.laneId!)}
                      onMouseLeave={() => setHoveredLane(null)}
                      onClick={() => {
                        setSelectedRoute(null)
                        setSelectedLaneId(prev => prev === route.laneId ? null : route.laneId!)
                      }}
                    >
                      <span>{route.label}</span>
                      {activeLanes.has(route.laneId!) && (
                        <small>{zh ? '风险预警' : 'Risk alert'}</small>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <MultimodalMapCanvas
              language={language}
              routes={routes}
              markers={markers}
              height={340}
              fitPoints={selectedGeometry?.length ? selectedGeometry : riskMapExtent}
              fitKey={selectedRoute ?? selectedLaneId ?? 'risk-context'}
              hoveredId={hovered}
              selectedRoute={selectedRoute ?? undefined}
              popupRoute={selectedRoute ?? undefined}
              onPopupClose={() => setSelectedRoute(null)}
              onHit={hit => {
                if (hit.route) {
                  setSelectedLaneId(null)
                  setSelectedRoute(hit.route.routeId)
                }
              }}
              onHover={id => setHovered(events.some(event => event.id === id) ? id : null)}
              links={{ sea: enabledLayers.includes('sea') ? loaded.sea : undefined }}
              spaces={enabledLayers.includes('airspace') ? loaded.airspace : undefined}
              avoid={enabledLayers.includes('airspace') ? affectedAirspaces : []}
              showSpaces={enabledLayers.includes('airspace')}
              renderPopup={hit => {
                const route = hit.route
                const laneId = route?.laneId
                if (!route || !laneId) return undefined
                const hittingEvents = filtered.filter(event => selectedEventIds.includes(event.id) && event.lanes.some(item => item.id === laneId && item.mode === route.mode))
                return (
                  <>
                    <div className="chip-row">
                      <Badge tone="guarded">{roleLabel(route)}</Badge>
                      <Badge>{modeTitle(route.mode, language)}</Badge>
                    </div>
                    <p>{routeMetrics(route)}</p>
                    {route.waypoints.length > 0 && (
                      <p className="map-popup-meta">
                        {zh ? '途径节点' : 'Route'} · {route.waypoints.map(wp => nodeName(wp, language)).join(' → ')}
                      </p>
                    )}
                    <p className="map-popup-meta">{routePassages(route)}</p>
                    {hittingEvents.length > 0 ? (
                      <details open>
                        <summary>{zh ? '关联风险事件' : 'Related risk events'} ({hittingEvents.length})</summary>
                        {hittingEvents.map(event => (
                          <div key={event.id}>
                            <small>{event.id}</small>
                            <p>{event.title[language]}</p>
                          </div>
                        ))}
                      </details>
                    ) : (
                      <p className="map-popup-meta">{zh ? '当前未受已选事件直接影响' : 'Not directly impacted by selected events'}</p>
                    )}
                    <button type="button" className="button primary" onClick={() => openLane(laneId)}>
                      {zh ? '去制定此路线预案 ↗' : 'Plan alternate route ↗'}
                    </button>
                  </>
                )
              }}
            />

            <div className="map-legend map-legend-bar">
              <span><i className="legend-dot critical" />{t('critical')}</span>
              <span><i className="legend-dot high" />{t('high')}</span>
              <span><i className="legend-dot" />{t('guarded')}</span>
              <span><i className="legend-diamond" />{t('chokepoint')}</span>
              <span><i className="legend-ring" />{zh ? '枢纽城市' : 'Hub city'}</span>
              <i className="legend-sep" />
              {visibleModes.map(mode => (
                <span key={mode}>
                  <i
                    className="legend-line primary"
                    style={{
                      borderColor: `var(--map-${mode})`,
                      borderTopStyle: mode === 'air' ? 'dashed' : mode === 'rail' ? 'dotted' : 'solid',
                    }}
                  />
                  {modeTitle(mode, language)}
                </span>
              ))}
            </div>
          </section>

          <RiskPropagationFlow
            state={state}
            hoveredEventId={hovered}
            hoveredLaneId={hoveredLane}
            onHoverEvent={setHovered}
            onHoverLane={setHoveredLane}
            onOptimizeLane={openLane}
            onOpenSimulation={goNext}
            onOpenDecisionLab={goDecision}
          />
        </div>
      </div>

      {scoreModelOpen && (
        <RiskScoreModelModal
          events={events}
          language={language}
          close={() => setScoreModelOpen(false)}
          t={t}
        />
      )}

      {signalsOpen && (
        <Modal title={`${t('signalTab')} (${visibleSignals.length})`} close={() => setSignalsOpen(false)} t={t}>
          <div className="signal-grid signal-grid-modal">
            {channels.map(id => {
              const Icon = iconByChannel[id]
              const items = visibleSignals.filter(signal => signal.channel === id)
              return (
                <article key={id} className="surface signal-column">
                  <h3><Icon size={16} />{t(id)} <Badge>{items.length}</Badge></h3>
                  {items.length ? items.map(signal => (
                    <div key={signal.headline} className="signal-item">
                      <small>{signal.source} · {stampLabel(signal.date)}</small>
                      <p>{signal.headline}</p>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          setExpanded(list => list.includes(signal.eventId) ? list : [...list, signal.eventId])
                          setSignalsOpen(false)
                        }}
                      >
                        {signal.eventId} <ArrowRight size={12} />
                      </button>
                    </div>
                  )) : <p className="muted">{t('noSignals')}</p>}
                </article>
              )
            })}
          </div>
        </Modal>
      )}

      {watchlistOpen && (
        <Modal title={t('watchlist')} close={() => setWatchlistOpen(false)} t={t}>
          <p className="muted modal-help">{t('keywordFilterHelp')}</p>
          <div className="keyword-filter-bar">
            <div className="keyword-filter-bar-left">
              <Toggle
                label={t('keywordFilterEnabled')}
                checked={keywordFilterOnly}
                onChange={() => {
                  setKeywordFilterOnly(prev => !prev)
                  if (keywordFilterOnly) setActiveKeyword(null)
                }}
              />
              <span>{keywordFilterOnly ? t('keywordFilterEnabled') : t('keywordFilterAll')}</span>
            </div>
            <div className="keyword-filter-bar-right">
              <span className="code tnum">{enabledKeywords.length}/{watchlist.length}</span>
              {enabledKeywords.length < watchlist.length && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setWatchlist(watchlist.map(entry => ({ ...entry, enabled: true })))}
                >
                  {pair('全部启用', 'Enable all')[language]}
                </button>
              )}
            </div>
          </div>
          <label className="search-field">
            <Search size={14} />
            <input placeholder={t('searchKeywords')} value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <form className="keyword-form" onSubmit={addKeyword}>
            <input value={keywordInput} placeholder={t('addKeyword')} onChange={event => setKeywordInput(event.target.value)} required />
            <button className="button primary"><Plus size={14} />{t('add')}</button>
          </form>
          <div className="watchlist modal-watchlist">
            <ul>
              {watchlist.filter(item => Object.values(item.label).some(label => label.toLowerCase().includes(query.toLowerCase()))).map(item => (
                <li key={item.id} className={`${activeKeyword === item.id ? 'active' : ''} ${item.enabled ? '' : 'disabled'}`}>
                  <button
                    className="watch-filter"
                    onClick={() => {
                      const next = activeKeyword === item.id ? null : item.id
                      if (next) setKeywordFilterOnly(true)
                      setActiveKeyword(next)
                      setWatchlistOpen(false)
                    }}
                    disabled={!item.enabled}
                    aria-pressed={activeKeyword === item.id}
                  >
                    <Hash size={12} />
                    <span>{item.label[language]}</span>
                    <small className="tnum" title={t('riskSignals')}>{item.count}</small>
                  </button>
                  <Toggle
                    label={item.label[language]}
                    checked={item.enabled}
                    onChange={() => {
                      setWatchlist(watchlist.map(entry => entry.id === item.id ? { ...entry, enabled: !entry.enabled } : entry))
                      if (activeKeyword === item.id) setActiveKeyword(null)
                    }}
                  />
                  <button
                    className="icon-button mini remove-keyword"
                    aria-label={`${t('remove')} ${item.label[language]}`}
                    onClick={() => {
                      setWatchlist(watchlist.filter(entry => entry.id !== item.id))
                      if (activeKeyword === item.id) setActiveKeyword(null)
                    }}
                  >
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}

      {sourceOpen && (
        <Modal title={t('sources')} close={() => setSourceOpen(false)} t={t}>
          <Tabs className="wrap-tabs" value={sourceCategory} onChange={setSourceCategory} items={(['all', ...categories] as const).map(id => ({ id, label: t(id) }))} />
          <div className="source-list">
            {sources.filter(source => sourceCategory === 'all' || source.category === sourceCategory).map(source => (
              <div key={source.name} className="source-row">
                <div><strong>{source.name}</strong><small>{source.url}</small></div>
                <Badge>{t(source.category)}</Badge>
                <Toggle
                  label={source.name}
                  checked={source.enabled}
                  onChange={() => setSources(sources.map(item => item.name === source.name ? { ...item, enabled: !item.enabled } : item))}
                />
              </div>
            ))}
          </div>
          <form className="source-form" onSubmit={addSource}>
            <input required name="name" placeholder={t('sourceName')} aria-label={t('sourceName')} />
            <input required name="url" type="url" pattern="https?://.+" placeholder={t('sourceUrl')} aria-label={t('sourceUrl')} />
            <select name="category" aria-label={t('channels')}>
              {categories.map(id => <option key={id} value={id}>{t(id)}</option>)}
            </select>
            <button className="button primary"><Plus size={14} />{t('add')}</button>
          </form>
        </Modal>
      )}
    </div>
  )
}

function CompactEventCard({
  event,
  lanes,
  language,
  checked,
  toggle,
  expanded,
  expand,
  onHover,
  onOpenModel,
}: {
  event: RiskEvent
  lanes: ReferenceLane[]
  language: AppState['language']
  checked: boolean
  toggle: () => void
  expanded: boolean
  expand: () => void
  onHover: (id: string | null) => void
  onOpenModel: () => void
}) {
  const t = translator(language)
  const zh = language === 'zh'
  const Icon = iconByChannel[event.channel]
  const laneCount = uniqueLanes(event.lanes).length
  const distinct = event.lanes.filter((item, index, list) => list.findIndex(entry => entry.id === item.id) === index)

  return (
    <article
      className={`rail-event-card ${checked ? 'selected' : ''}`}
      onMouseEnter={() => onHover(event.id)}
      onMouseLeave={() => onHover(null)}
    >
      <div className="rail-event-click" onClick={toggle}>
        <div className="event-meta">
          <label onClick={e => e.stopPropagation()}>
            <input type="checkbox" checked={checked} onChange={toggle} aria-label={event.title[language]} />
            <Badge tone={channelStyle[event.channel]}>
              <Icon size={11} />
              {t(event.channel)}
            </Badge>
          </label>
          <button
            type="button"
            className={`event-score event-score-btn tone-${severity(event.score)}`}
            onClick={e => {
              e.stopPropagation()
              expand()
            }}
            aria-expanded={expanded}
            title={zh ? '查看评分依据' : 'View score rationale'}
          >
            <i />
            {t(severity(event.score))}
            <b className="tnum">{event.score}</b>
          </button>
        </div>
        <h3>{event.title[language]}</h3>
        <p className="rail-event-summary">{event.summary[language]}</p>
      </div>

      <div className="rail-event-foot">
        <span className="rail-lane-badge" title={`${laneCount} ${t('laneImpact')}`}>
          <MapPin size={11} />
          {laneCount} {zh ? '条线路' : 'lanes'}
        </span>
        <time className="code muted" title={stampLabel(event.date)}>
          {event.date.slice(5, 16).replace('T', ' ')}
        </time>
        <button
          type="button"
          className="text-button rail-expand-btn"
          onClick={expand}
          aria-expanded={expanded}
        >
          {zh ? '依据·证据' : 'Score·Evidence'} <span className="tnum">{event.evidence.length}</span>
          <ChevronDown size={13} className={expanded ? 'rotate' : ''} />
        </button>
      </div>

      {expanded && (
        <div className="evidence-list">
          {event.scoreBreakdown && (
            <EventScoreBreakdownPanel
              breakdown={event.scoreBreakdown}
              language={language}
              onOpenModel={onOpenModel}
            />
          )}
          <div className="evidence-section-label">
            <strong>{zh ? '多源证据' : 'Corroborating evidence'}</strong>
            <span className="code muted">{event.evidence.length}</span>
          </div>
          {event.evidence.map(evidence => (
            <div key={evidence.headline}>
              <small>{evidence.source} · {stampLabel(evidence.date)}</small>
              <p>{evidence.headline}</p>
            </div>
          ))}
          <details>
            <summary>{t('laneImpact')} ({laneCount})</summary>
            <div className="chip-row">
              {distinct.map(item => (
                <Badge key={item.id}>
                  <span title={item.id}>{laneLabel(item.id, language, lanes)}</span>
                  {t(item.mode)} · {t(item.exposure)}
                </Badge>
              ))}
            </div>
          </details>
        </div>
      )}
    </article>
  )
}
