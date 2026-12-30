import { PredictionRail } from './PredictionRail'
import type { Topic } from '../../contracts/predictions'
import { groupQuotes, matchTopic } from '../../services/predictions'
import { RiskTimeline } from './RiskTimeline'
import { eventWindow, eventsInRange } from '../../services/riskTimeline'
import { EventText } from './EventText'
import { activeBranch, formatDelay, simulationTracks } from '../../services/simulationContext'
import { usePopover } from '../../hooks/usePopover'
import { CompactEventCard, type EventPanel } from './CompactEventCard'
import { useRiskSelection } from '../../hooks/useRiskSelection'
import { Fragment, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Calculator,
  ChevronDown,
  ChevronUp,
  Globe2,
  Hash,
  Layers,
  LayoutList,
  Plus,
  Search,
  Settings2,
  X,
} from 'lucide-react'
import { anchors, avoidanceIds, endpointDisplayName, isCriticalEvent, laneLabel, severity, stampLabel, uniqueLanes } from '../../services/scenarioCatalog'
import { eventDateKey } from '../../services/riskIntelligenceService'
import { avoidanceCounts, replaceVisibleSelection } from '../../services/riskSelection'
import { groupRiskEventsForMap } from '../../services/riskMapMarkers'
import { pair, translator } from '../../i18n'
import { KeywordDialog } from './KeywordDialog'
import { usePredictionFeed } from '../../hooks/usePredictionFeed'
import { useSubscriptions } from '../../hooks/useSubscriptions'
import { buildSearchIndex, evaluate, resolveMatchedEvents } from '../../services/keywordFilter'
import type { AppState, RiskFeedWindow, RiskEvent, Coordinates, NewsSource, SourceCategory } from '../../types'
import { Badge, Modal, Tabs, Toggle } from '../ui'
import { countPathsByLeg, isDistributionLeg } from '../../map/legUsage'
import { MultimodalMapCanvas, type MapOverlay, type MapRoute } from '../MultimodalMapCanvas'
import { nodeName } from '../../services/multimodalDataService'
import { useMapResource } from '../../hooks/useMapResource'
import { anchorGraphNode, loadRiskLaneRoutes, routeRoleLabel } from '../../services/laneRoutes'
import { modeTitle } from '../../map/mode-labels'
import { layerName, useGraphLayers } from '../atlas/graphLayers'
import type { GraphLayer, RouteMode } from '../../map/types'
import { RiskPropagationFlow } from './RiskPropagationFlow'
import { MathFormula, RiskScoreModelModal } from './RiskScoreBreakdown'
import { RISK_SCORE_FACTORS, formatFactorValue } from '../../services/riskScoring'

function signalGroup(event: RiskEvent) {
  return event.channel === 'weather' ? 'weather' : 'news'
}

const categories: SourceCategory[] = ['world', 'regional', 'trade', 'shipping', 'official', 'weather', 'market']
const markerOffsets: [number, number][] = [[34, -8], [-14, 20], [-11, -21], [30, 17], [-15, 2], [-19, -8]]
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
  setEventIds,
  toggleAvoid,
  goNext,
  openLane,
  setSources,
  openAtlas,
}: {
  state: AppState
  toggleAvoid: (id: string) => void
  toggleEvent: (id: string) => void
  setEventIds: (ids: string[]) => void
  goNext: () => void
  openLane: (laneId: string, mode?: RouteMode) => void
  setSources: (sources: NewsSource[]) => void
  openAtlas: () => void
}) {
  const { language, events, selectedEventIds, sources, watchlist } = state
  const t = translator(language)
  const zh = language === 'zh'
  const [enabledLayers, setEnabledLayers] = useState<GraphLayer[]>([])
  const [showChokes, setShowChokes] = useState(true)
  const [showHubs, setShowHubs] = useState(true)
  const { open: layersOpen, setOpen: setLayersOpen, container: layerControl } = usePopover()
  const { loaded, errors } = useGraphLayers(enabledLayers)
  const contextLoader = useMemo(() => () => loadRiskLaneRoutes(state.lanes), [state.lanes])
  const context = useMapResource(contextLoader, { keepPreviousData: true })
  const [railView, setRailView] = useState<'events' | 'market'>('events')
  const [marketFocus, setMarketFocus] = useState<Topic | null>(null)
  const [channel, setChannel] = useState<'all' | 'news' | 'weather'>('all')
  const [watchlistOpen, setWatchlistOpen] = useState(false)
  const [watchlistTab, setWatchlistTab] = useState<'rules' | 'unmatched' | 'unmatchedMarkets'>('rules')
  const openWatchlist = (tab: 'rules' | 'unmatched' | 'unmatchedMarkets' = 'rules') => {
    setWatchlistTab(tab)
    setWatchlistOpen(true)
  }
  const [period, setPeriod] = useState<RiskFeedWindow | null>(null)
  const [sourceOpen, setSourceOpen] = useState(false)
  const [sourceCategory, setSourceCategory] = useState<'all' | SourceCategory>('all')
  const subscriptions = useSubscriptions()
  const { rules, includeCritical } = subscriptions
  const enabledRules = rules.filter(rule => rule.enabled)
  const keywordFilterOnly = enabledRules.length > 0
  const hasEventSubscription = keywordFilterOnly || includeCritical
  const [hovered, setHovered] = useState<string | null>(null)
  const [hoveredLane, setHoveredLane] = useState<string | null>(null)
  const [selectedLaneId, setSelectedLaneId] = useState<string | null>(null)
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null)
  const [lanesExpanded, setLanesExpanded] = useState(false)
  const [routeModeFilter, setRouteModeFilter] = useState<'all' | RouteMode>('all')
  const [expanded, setExpanded] = useState<Partial<Record<string, EventPanel>>>({})
  const [compactList, setCompactList] = useState(true)
  const [openDetails, setOpenDetails] = useState<Record<string, boolean>>({})
  const [eventQuery, setEventQuery] = useState('')
  const [selectedOnly, setSelectedOnly] = useState(false)
  const [highOnly, setHighOnly] = useState(false)
  const [scoreModelOpen, setScoreModelOpen] = useState(false)

  const extent = useMemo(() => eventWindow(events), [events])
  const range = period && extent && period.start >= extent.start && period.end <= extent.end ? period : extent
  const marketOpen = railView === 'market'
  const market = usePredictionFeed(marketOpen || watchlistOpen)
  const groups = useMemo(() => groupQuotes(market.feed?.quotes ?? []), [market.feed])
  const index = useMemo(() => buildSearchIndex(events, groups, watchlist), [events, groups, watchlist])
  const result = useMemo(() => evaluate(index, rules), [index, rules])
  const expression = enabledRules.length
    ? enabledRules.map(rule => rule.name).join(' 或 ')
    : includeCritical
      ? '仅危急事件（≥85）'
      : '未启用关键词订阅'
  const {
    matchedEvents: keywordEvents,
    unmatchedEvents,
    reasonsByEvent,
  } = useMemo(
    () => resolveMatchedEvents(events, result, includeCritical),
    [events, result, includeCritical],
  )
  useEffect(() => {
    const allowed = new Set(keywordEvents.map(event => event.id))
    const pruned = selectedEventIds.filter(id => allowed.has(id))
    if (pruned.length !== selectedEventIds.length) {
      setEventIds(pruned)
    }
  }, [keywordEvents, selectedEventIds, setEventIds])
  const visibleMarkets = useMemo(
    () => groups.filter(group => result.markets.has(group.key)),
    [groups, result],
  )
  const unmatchedMarkets = useMemo(
    () => groups.filter(group => !result.markets.has(group.key)),
    [groups, result],
  )
  const activeSubscriptionExpression = marketOpen
    ? (enabledRules.length ? enabledRules.map(rule => rule.name).join(' 或 ') : '未启用关键词订阅')
    : expression
  const hasActiveSubscription = marketOpen ? keywordFilterOnly : hasEventSubscription
  const scopedEvents = useMemo(() => eventsInRange(keywordEvents, range), [keywordEvents, range])
  const matching = useMemo(() => {
    const q = eventQuery.trim().toLowerCase()
    return keywordEvents.filter(event => {
      if (channel !== 'all' && signalGroup(event) !== channel) {
        return false
      }
      if (selectedOnly && !selectedEventIds.includes(event.id)) {
        return false
      }
      if (highOnly && (event.direction === 'positive' || (severity(event.score) !== 'critical' && severity(event.score) !== 'high'))) {
        return false
      }
      if (q) {
        const matchesText =
          event.id.toLowerCase().includes(q) ||
          event.title.zh.toLowerCase().includes(q) ||
          event.title.en.toLowerCase().includes(q) ||
          event.summary.zh.toLowerCase().includes(q) ||
          event.summary.en.toLowerCase().includes(q) ||
          event.lanes.some(item => laneLabel(item.id, language, state.lanes).toLowerCase().includes(q))
        if (!matchesText) return false
      }
      return true
    })
  }, [keywordEvents, channel, selectedOnly, highOnly, selectedEventIds, eventQuery, language, state.lanes])

  const filtered = useMemo(() => eventsInRange(matching, range), [matching, range])
  const dayCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const event of filtered) {
      const day = eventDateKey(event.date)
      counts.set(day, (counts.get(day) ?? 0) + 1)
    }
    return counts
  }, [filtered])
  const enabledSources = useMemo(
    () => new Set(sources.filter(source => source.enabled).map(source => source.name)),
    [sources],
  )
  const { selectedEvents, laneIds } = useRiskSelection(state)
  const sharedCounts = useMemo(() => avoidanceCounts(selectedEvents), [selectedEvents])
  const branch = state.simulationStatus === 'ready' ? activeBranch(state.simulation, state.branchId) : undefined
  const round = branch && state.simulation?.rounds.find(item => item.branches.includes(branch))
  const criticalCount = selectedEvents.filter(isCriticalEvent).length
  const atRisk = branch?.warehouses.length ? branch.warehouses.filter(warehouse => warehouse.level !== 'healthy').length : undefined
  const pending = state.simulationStatus === 'loading' ? '…' : '—'
  const hiddenCount = selectedEvents.filter(event => !filtered.includes(event)).length
  const visibleSelected = selectedEvents.length - hiddenCount
  const visibleCritical = filtered.filter(isCriticalEvent)
  const onlyCriticalSelected = visibleSelected === visibleCritical.length &&
    visibleCritical.every(event => selectedEventIds.includes(event.id))
  const selectVisible = (items: typeof filtered) =>
    setEventIds(replaceVisibleSelection(selectedEventIds, filtered, items))

  const hasRailFilters = channel !== 'all' || period !== null || Boolean(eventQuery.trim()) || selectedOnly || highOnly
  const clearFilters = () => {
    setChannel('all')
    setPeriod(null)
    setEventQuery('')
    setSelectedOnly(false)
    setHighOnly(false)
  }
  // Count the same deduplicated paths that the map renders.
  const routesByMode = useMemo(() => {
    const all = context?.data ?? []
    const groups = new Map<RouteMode | 'all', MapRoute[]>([['all', all]])
    for (const route of all) {
      const group = groups.get(route.mode)
      if (group) group.push(route)
      else groups.set(route.mode, [route])
    }
    return groups
  }, [context?.data])
  const currentMode = routesByMode.has(routeModeFilter) ? routeModeFilter : 'all'
  const visibleRoutes = routesByMode.get(currentMode)!
  const affected = useMemo(() => selectedEvents.flatMap(event => event.lanes), [selectedEvents])
  const activeLanes = useMemo(() => new Set(affected
    .filter(item => currentMode === 'all' || item.mode === currentMode)
    .map(item => item.id)), [affected, currentMode])
  const riskGroups = useMemo(
    () => groupRiskEventsForMap(filtered, { anchors, language, selectedEventIds }),
    [filtered, language, selectedEventIds],
  )
  const hoveredEvents = useMemo(() => {
    if (!hovered) return []
    const group = riskGroups.find(item => item.id === hovered)
    if (group) return group.events
    const event = events.find(item => item.id === hovered)
    return event ? [event] : []
  }, [hovered, riskGroups, events])
  const marketMatch = useMemo(
    () => marketOpen && marketFocus ? matchTopic(marketFocus, state.ontology, state.lanes, anchors) : null,
    [marketOpen, marketFocus, state.ontology, state.lanes],
  )
  const marketAnchor = marketMatch?.anchor
  const hoveredMapId = useMemo(() => {
    if (marketMatch) return marketMatch.anchor?.id ?? null
    if (!hovered) return null
    if (riskGroups.some(group => group.id === hovered)) return hovered
    const owner = riskGroups.find(group => group.events.some(event => event.id === hovered))
    return owner?.id ?? hovered
  }, [hovered, riskGroups, marketMatch])
  const focused = useMemo(() => hoveredEvents.flatMap(event => event.lanes)
    .filter(item => currentMode === 'all' || item.mode === currentMode), [hoveredEvents, currentMode])
  const selectedRouteObj = visibleRoutes.find(route => route.routeId === selectedRoute)
  const focusedLaneId = selectedRouteObj?.laneId ?? selectedLaneId
  const hasFocus = Boolean(focused.length || hoveredLane || selectedLaneId || selectedRoute)
  const legUsage = useMemo(() => countPathsByLeg(visibleRoutes), [visibleRoutes])
  const routes = useMemo<MapRoute[]>(() => visibleRoutes.map(route => {
    const id = route.laneId!
    const matches = (item: { id: string; mode: string }) => item.id === id && item.mode === route.mode
    const impacted = affected.some(matches)
    const eventFocus = focused.some(matches)
    const isFocused = selectedRoute
      ? (route.routeId === selectedRoute || eventFocus || hoveredLane === id)
      : (eventFocus || hoveredLane === id || selectedLaneId === id)
    return {
      ...route,
      touchesAvoidance: false,
      soft: true,
      legUsage,
      muted: hasFocus ? !isFocused : activeLanes.size > 0 && !impacted,
      label: laneLabel(id, language, state.lanes),
      emphasis: isFocused
        ? 'focus'
        : impacted
          ? 'highlight'
          : 'context',
    }
  }), [visibleRoutes, legUsage, selectedRoute, focused, affected, hoveredLane, selectedLaneId, hasFocus, activeLanes, language, state.lanes])

  const laneChips = useMemo(() => {
    const seen = new Set<string>()
    const rank = new Map(laneIds.map((id, index) => [id, index]))
    return routes.filter(route => {
      if (seen.has(route.laneId!)) return false
      seen.add(route.laneId!)
      return true
    }).sort((a, b) => (rank.get(a.laneId!) ?? rank.size) - (rank.get(b.laneId!) ?? rank.size))
  }, [routes, laneIds])
  const detectedModes = (['sea', 'air', 'rail', 'road'] as const).filter(mode =>
    routes.some(route => route.legs.some(leg => leg.mode === mode && !isDistributionLeg(leg))),
  )
  const hasDistribution = visibleRoutes.some(route => route.legs.some(isDistributionLeg))
  const visibleModes = detectedModes.length || hasDistribution ? detectedModes : (['sea', 'air'] as const)
  const routeGeometry = useMemo(() => visibleRoutes.flatMap(route =>
    route.legs.flatMap(leg => leg.geometry ?? []),
  ), [visibleRoutes])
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
  const affectedAirspaces = useMemo(() => {
    const spaces = new Set(
      [...filtered.filter(event => selectedEventIds.includes(event.id)), ...hoveredEvents]
        .flatMap(event => event.anchors.flatMap(id => airspaceEvents.get(id) ?? [])),
    )
    for (const id of state.avoidedAnchors) {
      const space = airspaceEvents.get(id)
      if (space) spaces.add(space)
    }
    return [...spaces]
  }, [filtered, selectedEventIds, hoveredEvents, airspaceEvents, state.avoidedAnchors])

  const renderEventPopupBody = (event: typeof events[number], includeTitle = false) => {
    const selected = selectedEventIds.includes(event.id)
    const isPositive = event.direction === 'positive'
    return (
      <div key={event.id} className={includeTitle ? 'map-popup-group-item' : undefined}>
        <div className="chip-row">
          <Badge tone={isPositive ? 'good' : severity(event.score)}>
            {isPositive
              ? (zh ? '正向影响' : 'Positive')
              : `${event.score} · ${t(severity(event.score))}`}
          </Badge>
          <Badge>{t(event.channel === 'market' ? 'demandSignal' : event.channel)}</Badge>
        </div>
        {includeTitle && <div className="map-popup-group-title"><EventText>{event.title[language]}</EventText></div>}
        <p><EventText>{event.summary[language]}</EventText></p>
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
              <small><EventText>{evidence.source}</EventText> · {stampLabel(evidence.date)}</small>
              <p><EventText>{evidence.headline}</EventText></p>
            </div>
          ))}
        </details>
        <button className="button" onClick={() => toggleEvent(event.id)}>{t(selected ? 'deselect' : 'select')}</button>
      </div>
    )
  }

  const baseMarkers: MapOverlay[] = [
    ...(showChokes ? avoidanceIds : [])
      .filter(id => id !== avoidanceIds[3])
      .filter(id => !filtered.some(event => {
        const anchor = anchors[id]
        if (event.mapped === false) return false
        return event.primaryAnchor === id || event.anchors[0] === id || (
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
    ...riskGroups.map((group, groupIndex): MapOverlay => ({
      id: group.id,
      point: group.point,
      label: group.label,
      short: group.short,
      offset: markerOffsets[groupIndex % markerOffsets.length],
      kind: 'risk' as const,
      tone: group.tone,
      selected: group.selected,
      content: group.events.length === 1
        ? renderEventPopupBody(group.events[0], false)
        : <>{group.events.map(event => renderEventPopupBody(event, true))}</>,
    })),
  ]

  const markers: MapOverlay[] = [
    ...baseMarkers.filter(marker => !marketAnchor || (
      marker.id !== marketAnchor.id && !(marker.kind === 'risk' &&
        Math.hypot(marker.point[0] - marketAnchor.lon!, marker.point[1] - marketAnchor.lat!) < 0.1)
    )),
    ...(marketAnchor ? [{
      id: marketAnchor.id,
      point: [marketAnchor.lon!, marketAnchor.lat!] as Coordinates,
      label: marketAnchor.name[language],
      node: anchorGraphNode(marketAnchor),
      kind: marketAnchor.kind === 'airspace' ? 'node' as const : 'choke' as const,
      selected: true,
    }] : []),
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

  const toggleExpanded = (id: string, panel: EventPanel) =>
    setExpanded(current => ({ ...current, [id]: current[id] === panel ? undefined : panel }))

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
        <div className="risk-heading-title">
          <h1>{zh ? '中东非供应链风险' : 'MEA supply chain risk'}</h1>
        </div>
        <div className="risk-feed-tools" role="group" aria-label="信号与订阅">
          <button type="button" className={keywordFilterOnly ? 'active' : ''} onClick={() => openWatchlist('rules')}>
            <Hash size={19} />{t('watchlist')}<span>{enabledRules.length}/{rules.length}</span>
          </button>
          <button type="button" onClick={() => setSourceOpen(true)}>
            <Settings2 size={19} />{t('sources')}<span>{enabledSources.size}</span>
          </button>
        </div>
      </div>
      <div className="risk-summary surface">
        <div className="risk-figures" aria-live="polite">
          <div><span>{zh ? '已选事件' : 'Selected'}</span><strong>{selectedEvents.length}</strong>
            {criticalCount > 0 && <Badge tone="critical">{criticalCount} {zh ? '项危急' : 'critical'}</Badge>}
          </div>
          <div><span>{t('laneImpact')}</span><strong>{laneIds.length}</strong></div>
          <div><span>{zh ? '预计风险仓' : 'At-risk warehouses'}</span><strong className={atRisk ? 'risk-alert' : ''}>{atRisk ?? (branch ? '暂无数据' : pending)}</strong></div>
          <div><span>{zh ? '预计延误' : 'Est. delay'}</span><strong>{branch ? formatDelay(branch.delayDays, language) : pending}</strong></div>
        </div>
        <div className="risk-next">
          <small>{branch ? [simulationTracks[branch.track][language], round?.window].filter(Boolean).join(' · ') : state.simulationStatus === 'loading' ? t('running') : zh ? '推演失败' : 'Unavailable'}</small>
          <button className="button primary" onClick={goNext}>{zh ? '查看影响评估' : 'View impact'}<ArrowRight size={15} /></button>
        </div>
      </div>

      <div className="stage-one-unified">
        {/* Left rail: Top-level mode switch (Risk Events vs Prediction Markets) */}
        <aside className="risk-event-rail surface" aria-label={marketOpen ? t('market') : t('eventTab')}>
          <div className="rail-mode-switch" role="tablist" aria-label={zh ? '信号视图切换' : 'Signal view'}>
            <button
              type="button"
              role="tab"
              aria-selected={!marketOpen}
              className={`rail-mode-btn ${!marketOpen ? 'active' : ''}`}
              onClick={() => { setMarketFocus(null); setRailView('events') }}
            >
              <span>{t('eventTab')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={marketOpen}
              className={`rail-mode-btn ${marketOpen ? 'active' : ''}`}
              onClick={() => { setHovered(null); setRailView('market') }}
            >
              <span>{t('market')}</span>
            </button>
          </div>
          <div className={`subscription-filter ${hasActiveSubscription ? '' : 'is-empty'}`}>
            <button
              title={
                !marketOpen && keywordFilterOnly && includeCritical
                  ? `${activeSubscriptionExpression}（含危急事件默认纳入）`
                  : activeSubscriptionExpression
              }
              onClick={() => openWatchlist('rules')}
            >
              <Hash size={13} />
              <span>{activeSubscriptionExpression}</span>
            </button>
            {marketOpen ? (
              market.feed && unmatchedMarkets.length > 0 && (
                <button
                  type="button"
                  className="subscription-unmatched-btn"
                  onClick={() => openWatchlist('unmatchedMarkets')}
                  title="查看未被当前订阅规则命中的预测市场信号"
                >
                  未命中 {unmatchedMarkets.length}
                </button>
              )
            ) : (
              unmatchedEvents.length > 0 && (
                <button
                  type="button"
                  className="subscription-unmatched-btn"
                  onClick={() => openWatchlist('unmatched')}
                  title="查看未被当前订阅规则命中的事件，用于优化关键词组合"
                >
                  未命中 {unmatchedEvents.length}
                </button>
              )
            )}
          </div>
          {marketOpen ? (
            <PredictionRail
              state={state}
              focus={setMarketFocus}
              market={market}
              visible={visibleMarkets}
              totalGroups={groups.length}
              unmatchedCount={unmatchedMarkets.length}
              onOpenWatchlist={openWatchlist}
              reasons={result.markets}
              showRuleName={enabledRules.length > 1}
              subscriptionsEnabled={keywordFilterOnly}
            />
          ) : <>
          <div className="rail-channels">
            <div className="rail-channel-tabs">
              {([
                { id: 'all', label: 'all' },
                { id: 'news', label: 'geopolitics' },
                { id: 'weather', label: 'weather' },
              ] as const).map(({ id, label }) => {
                const count = scopedEvents.filter(e => id === 'all' || signalGroup(e) === id).length
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setChannel(id)}
                    aria-pressed={channel === id}
                    className={`chip rail-channel-chip ${channel === id ? 'active' : ''}`}
                  >
                    <span title={t(label)}>{t(label)}</span>
                    <small className="tnum">{count}</small>
                  </button>
                )
              })}
            </div>
            <div className="rail-channel-actions">
              <button className="rail-head-btn" aria-haspopup="dialog" onClick={() => setScoreModelOpen(true)}>
                <Calculator size={13} />{zh ? '评分说明' : 'Score'}
              </button>
            </div>
          </div>

          {extent && range && <RiskTimeline events={matching} extent={extent} range={range} onChange={setPeriod} />}
          <div className="rail-search-row">
            <div className="rail-search-box">
              <Search size={13} />
              <input
                type="search"
                value={eventQuery}
                onChange={e => setEventQuery(e.target.value)}
                placeholder={zh ? '搜索事件标题、摘要或线路…' : 'Search events or lanes…'}
                aria-label={zh ? '搜索风险事件' : 'Search risk events'}
              />
              {eventQuery && (
                <button
                  type="button"
                  className="rail-search-clear"
                  onClick={() => setEventQuery('')}
                  aria-label={zh ? '清除搜索' : 'Clear search'}
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <button
              type="button"
              className={`rail-filter-pill ${selectedOnly ? 'active' : ''}`}
              aria-pressed={selectedOnly}
              onClick={() => setSelectedOnly(v => !v)}
            >
              {zh ? '已选' : 'Selected'}
            </button>
            <button
              type="button"
              className={`rail-filter-pill ${highOnly ? 'active' : ''}`}
              aria-pressed={highOnly}
              title={zh ? '高危及以上' : 'High and critical'}
              onClick={() => setHighOnly(v => !v)}
            >
              {zh ? '高危+' : 'High+'}
            </button>
          </div>

          <div className="rail-selection" role="group" aria-label={zh ? '批量选择事件' : 'Bulk selection'}>
            <span className="tnum">{zh ? '已选' : 'Visible'} {visibleSelected}/{filtered.length}</span>
            <button className="rail-head-btn" disabled={visibleSelected === filtered.length}
              onClick={() => selectVisible(filtered)}>
              {zh ? '全选' : 'All'}
            </button>
            <button
              className={`rail-head-btn ${visibleCritical.length > 0 && onlyCriticalSelected ? 'active' : ''}`}
              aria-pressed={visibleCritical.length > 0 && onlyCriticalSelected}
              disabled={!visibleCritical.length}
              onClick={() => selectVisible(visibleCritical)}
            >
              {zh ? '只选危急' : 'Critical only'} {visibleCritical.length}
            </button>
            <button
              className="rail-head-btn rail-clear-btn"
              disabled={!selectedEventIds.length}
              title={zh ? '取消所有选择，包括筛选外的事件' : 'Clear all, including hidden events'}
              onClick={() => { setSelectedOnly(false); setEventIds([]) }}
            >
              {zh ? '清空' : 'Clear'}
            </button>
            <i className="rail-sep" aria-hidden="true" />
            <button
              type="button"
              className={`rail-head-btn rail-density-btn ${!compactList ? 'active' : ''}`}
              aria-pressed={!compactList}
              onClick={() => setCompactList(v => !v)}
              title={compactList ? (zh ? '切换为完整卡片视图' : 'Switch to detailed cards') : (zh ? '切换为紧凑列表视图' : 'Switch to compact list')}
            >
              <LayoutList size={12} />
              {compactList ? (zh ? '详览' : 'Detail') : (zh ? '紧凑' : 'Compact')}
            </button>
          </div>
          {(hiddenCount > 0 || !filtered.length) && (
            <div className="rail-filter-note" role="status">
              <span>{hiddenCount
                ? zh ? `筛选外的 ${hiddenCount} 个已选事件仍参与推演` : `${hiddenCount} hidden selections still apply`
                : !hasEventSubscription
                  ? '未启用任何关键词订阅'
                  : !keywordEvents.length
                    ? '当前订阅规则未命中任何事件'
                    : t('noEvents')}</span>
              <span className="rail-filter-note-actions">
                {hasRailFilters && (
                  <button className="text-button" onClick={clearFilters}>{zh ? '清除筛选' : 'Clear filters'}</button>
                )}
                {!keywordEvents.length && (
                  <button className="text-button" onClick={() => openWatchlist('rules')}>配置订阅</button>
                )}
                {unmatchedEvents.length > 0 && (!keywordEvents.length || !hasRailFilters) && (
                  <button className="text-button" onClick={() => openWatchlist('unmatched')}>查看未命中</button>
                )}
              </span>
            </div>
          )}
          <div className="rail-event-list">
            {filtered.length ? (
              filtered.map((event, i) => (
              <Fragment key={event.id}>
                {(!i || eventDateKey(filtered[i - 1].date) !== eventDateKey(event.date)) &&
                  <div className="rail-day">{eventDateKey(event.date)}<span>{dayCounts.get(eventDateKey(event.date))} 条</span></div>}
                <CompactEventCard
                  reasons={reasonsByEvent.get(event.id)}
                  showRuleName={enabledRules.length > 1}
                  event={event}
                  lanes={state.lanes}
                  language={language}
                  checked={selectedEventIds.includes(event.id)}
                  avoided={state.avoidedAnchors}
                  sharedCounts={sharedCounts}
                  toggleAvoid={toggleAvoid}
                  toggle={() => toggleEvent(event.id)}
                  expanded={expanded[event.id]}
                  expand={panel => toggleExpanded(event.id, panel)}
                  onHover={setHovered}
                  onOpenModel={() => setScoreModelOpen(true)}
                  compact={compactList}
                  detailsOpen={Boolean(openDetails[event.id])}
                  onToggleDetails={() => setOpenDetails(current => ({ ...current, [event.id]: !current[event.id] }))}
                />
              </Fragment>
              ))
            ) : (
              hiddenCount > 0 && (
                <div className="empty">
                  {!hasEventSubscription
                    ? '未启用关键词订阅，已隐藏全部事件。'
                    : !keywordEvents.length
                      ? '当前订阅规则未命中任何事件。'
                      : t('noEvents')}
                </div>
              )
            )}
          </div>
          </>}
        </aside>

        {/* Risk map */}
        <div className="risk-canvas-main">
          <section className="surface map-card">
            <div className="section-head">
              <div className="section-title">
                <Globe2 size={16} className="section-head-icon" />
                <h2>{pair('风险地图', 'Situation Map & Impacted Existing Lanes')[language]}</h2>
                {(context?.error || Object.values(errors).some(Boolean)) && (
                  <small role="status">{zh ? '部分地图数据加载失败' : 'Some map data failed to load'}</small>
                )}
              </div>
              <div className="risk-map-controls">
                <div className="risk-layers-wrap" ref={layerControl}>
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
                  {zh ? '全球航网 ↗' : 'Open Network Atlas ↗'}
                </button>
              </div>
            </div>

            {routes.length > 0 && (
              <div className="risk-route-strip">
                <div className="risk-route-toolbar">
                  <span className="risk-route-label">{zh ? '现有路线' : 'Existing lanes'}</span>
                  <Tabs className="compact risk-route-modes" value={currentMode}
                    onChange={mode => {
                      if (mode === currentMode) return
                      setRouteModeFilter(mode)
                      setSelectedRoute(null)
                      setHoveredLane(null)
                      setSelectedLaneId(id => id && routesByMode.get(mode)?.some(route => route.laneId === id) ? id : null)
                    }}
                    items={Array.from(routesByMode, ([id, paths]) => ({
                      id,
                      label: `${id === 'all' ? (zh ? '全部' : 'All') : modeTitle(id, language)} ${paths.length}`,
                    }))} />
                  <span className="risk-route-label">
                    {zh ? `${laneChips.length} 个起讫点组合` : `${laneChips.length} OD pairs`}
                  </span>
                  <span className="risk-route-label">{zh ? '线越粗，共用路径越多' : 'Thicker lines indicate more paths'}</span>
                  {!lanesExpanded && focusedLaneId && (
                    <button type="button" className="chip risk-route-focus"
                      title={zh ? '取消聚焦' : 'Clear focus'}
                      onClick={() => {
                        setSelectedLaneId(null)
                        setSelectedRoute(null)
                      }}>
                      {laneLabel(focusedLaneId, language, state.lanes)}
                      <X size={13} aria-hidden="true" />
                    </button>
                  )}
                  <button type="button" className="text-button risk-route-toggle"
                    aria-expanded={lanesExpanded}
                    onClick={() => {
                      setHoveredLane(null)
                      setLanesExpanded(open => !open)
                    }}>
                    {lanesExpanded ? (zh ? '收起线路' : 'Hide lanes') : (zh ? '展开线路' : 'Show lanes')}
                    {lanesExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>
                {lanesExpanded && <div className="chip-row">
                  {laneChips.map(route => (
                    <button
                      key={route.laneId}
                      type="button"
                      className={`chip ${activeLanes.has(route.laneId!) ? 'impacted' : ''}`}
                      aria-pressed={focusedLaneId === route.laneId}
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
                </div>}
              </div>
            )}

            <MultimodalMapCanvas
              language={language}
              routes={routes}
              markers={markers}
              height="clamp(380px, 46vh, 500px)"
              responsiveFit
              fitPoints={selectedGeometry?.length ? selectedGeometry : routeGeometry}
              fitKey={`${currentMode}:${selectedRoute ?? selectedLaneId ?? 'risk-context'}`}
              hoveredId={hoveredMapId}
              selectedRoute={selectedRoute ?? undefined}
              popupRoute={selectedRoute ?? undefined}
              onPopupClose={() => setSelectedRoute(null)}
              onHit={hit => {
                if (hit.route) {
                  setSelectedLaneId(null)
                  setSelectedRoute(hit.route.routeId)
                }
              }}
              onHover={id => setHovered(
                id && (events.some(event => event.id === id) || riskGroups.some(group => group.id === id))
                  ? id
                  : null,
              )}
              links={{ sea: enabledLayers.includes('sea') ? loaded.sea : undefined }}
              spaces={enabledLayers.includes('airspace') ? loaded.airspace : undefined}
              avoid={enabledLayers.includes('airspace') ? affectedAirspaces : undefined}
              showSpaces={enabledLayers.includes('airspace')}
              renderPopup={hit => {
                const route = hit.route
                const laneId = route?.laneId
                if (!route || !laneId) return undefined
                const hittingEvents = selectedEvents.filter(event => event.lanes.some(item => item.id === laneId && item.mode === route.mode))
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
                            <p><EventText>{event.title[language]}</EventText></p>
                          </div>
                        ))}
                      </details>
                    ) : (
                      <p className="map-popup-meta">{zh ? '当前未受已选事件直接影响' : 'Not directly impacted by selected events'}</p>
                    )}
                    <button type="button" className="button primary" onClick={() => openLane(laneId, route.mode)}>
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
                      width: 20,
                      borderTopWidth: 2,
                      borderColor: `var(--map-${mode})`,
                      borderTopStyle: mode === 'air' ? 'dashed' : mode === 'rail' ? 'dotted' : 'solid',
                    }}
                  />
                  {mode === 'road' && zh ? '公路运输' : modeTitle(mode, language)}
                </span>
              ))}
              {hasDistribution && (
                <span>
                  <svg width="26" height="10" viewBox="0 0 26 10" aria-hidden="true">
                    <path d="M0 5H19" stroke="currentColor" strokeWidth="1.35" strokeDasharray="5 4" />
                    <path d="M18 1.4L26 5L18 8.6Z" fill="currentColor" />
                  </svg>
                  {zh ? '配送示意' : 'Schematic distribution'}
                </span>
              )}
            </div>
          </section>
        </div>
      </div>

      <RiskPropagationFlow
        state={state}
        hoveredEventId={hovered}
        hoveredLaneId={hoveredLane}
        onHoverEvent={setHovered}
        onHoverLane={setHoveredLane}
        onOptimizeLane={openLane}
        onOpenSimulation={goNext}
        onOpenDecisionLab={() => openLane(laneIds.includes(state.laneId) ? state.laneId : laneIds[0] ?? state.laneId)}
      />

      {scoreModelOpen && (
        <RiskScoreModelModal
          events={events}
          language={language}
          close={() => setScoreModelOpen(false)}
          t={t}
        />
      )}

      {watchlistOpen && (
        <KeywordDialog subscriptions={subscriptions} close={() => setWatchlistOpen(false)} t={t}
          index={index} result={result} events={events} markets={groups} language={language} initialTab={watchlistTab}
          suggestions={watchlist.map(item => item.label[language])}
          unavailable={!market.feed || (!groups.length && !!market.feed.errors.length)}
          partial={market.error || !!market.feed?.errors.length} />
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
