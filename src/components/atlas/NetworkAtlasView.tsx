import { useAtlasRoutes } from './useAtlasRoutes'
import { useGraphNodes } from '../../hooks/useGraphNodes'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Download, Globe2, Plus, X } from 'lucide-react'
import { MultimodalMapCanvas, type MapRoute } from '../MultimodalMapCanvas'
import { LaneMaintenancePanel, NewLaneForm, useLaneComparison } from './LaneMaintenancePanel'
import { NodePicker } from './NodePicker'
import {
  atlasLayers,
  atlasSources,
  layerName,
  layerSources,
  sourceLabel,
  useGraphLayers,
  type AtlasSource,
} from './graphLayers'
import { countryDestinationName, endpointAnchor, laneLabel } from '../../services/scenarioCatalog'
import {
  laneEndpoints,
  routeRoleLabel,
} from '../../services/laneRoutes'
import { laneModes } from '../../services/laneCatalogService'
import { exportLaneCatalog, saveLanes } from '../../services/laneCatalogStorage'
import { modeTitle } from '../../map/mode-labels'
import { nodeName } from '../../services/multimodalDataService'
import { type GraphLayer, type GraphLink, type GraphNode } from '../../map/types'
import type { Coordinates, Language, Mode, ReferenceLane, RouteRole } from '../../types'
import { Badge } from '../ui'

const groups = [
  'none',
  'all',
  'port',
  'airport',
  'city',
  'land',
  'passage',
  'gateway',
  'gateway-water',
  'gateway-air',
  'gateway-land',
] as const
type Group = (typeof groups)[number]
const groupNames: Record<Group, [string, string]> = {
  none: ['仅线路节点', 'Lane hubs only'],
  all: ['全部节点', 'All nodes'],
  port: ['港口', 'Ports'],
  airport: ['机场', 'Airports'],
  city: ['城市', 'Cities'],
  land: ['陆铁枢纽', 'Land and rail hubs'],
  passage: ['咽喉与空域', 'Chokepoints and airspace'],
  gateway: ['全部口岸', 'All gateways'],
  'gateway-water': ['水运口岸', 'Maritime gateways'],
  'gateway-air': ['航空口岸', 'Air gateways'],
  'gateway-land': ['陆路口岸', 'Land gateways'],
}
const groupColors: Partial<Record<Group, string>> = {
  port: 'sea',
  airport: 'air',
  city: 'local',
  land: 'rail',
  passage: 'road',
  'gateway-water': 'sea',
  'gateway-air': 'air',
  'gateway-land': 'rail',
}
const nameGroup = (group: Group, lang: Language) => groupNames[group][lang === 'zh' ? 0 : 1]
const matches = (node: GraphNode, group: Group) => {
  switch (group) {
    case 'none':
      return false
    case 'all':
      return true
    case 'gateway':
      return Boolean(node.gatewayType)
    case 'gateway-water':
    case 'gateway-air':
    case 'gateway-land':
      return group === `gateway-${node.gatewayType}`
    case 'port':
      return node.type === 'ferry_port' || node.type === 'port' || Boolean(node.functions?.includes('port'))
    case 'airport':
      return node.type === 'hub_airport' || node.type === 'airport'
    case 'city':
      return node.type === 'city' || Boolean(node.functions?.includes('city'))
    case 'passage':
      return ['chokepoint', 'airspace', 'sea_area'].includes(node.type)
    case 'land':
      return ![
        'port',
        'airport',
        'hub_airport',
        'city',
        'chokepoint',
        'airspace',
        'sea_area',
        'ferry_port',
      ].includes(node.type)
  }
}
const primaryGroups: Group[] = ['all', 'port', 'airport', 'city', 'land', 'passage', 'gateway']
const gatewaySubGroups: Group[] = ['gateway', 'gateway-water', 'gateway-air', 'gateway-land']
const shortGroupNames: Record<Group, [string, string]> = {
  none: ['隐藏节点', 'Hide nodes'],
  all: ['全部', 'All'],
  port: ['港口', 'Ports'],
  airport: ['机场', 'Airports'],
  city: ['城市', 'Cities'],
  land: ['陆铁', 'Land & rail'],
  passage: ['咽喉空域', 'Chokepoints'],
  gateway: ['口岸', 'Gateways'],
  'gateway-water': ['水运口岸', 'Maritime'],
  'gateway-air': ['航空口岸', 'Air'],
  'gateway-land': ['陆路口岸', 'Land'],
}
const shortGroupName = (group: Group, lang: Language) => shortGroupNames[group][lang === 'zh' ? 0 : 1]
const layerColors: Record<GraphLayer, string> = {
  sea: 'var(--map-sea)',
  air: 'var(--map-air)',
  land: 'var(--map-rail)',
  road: 'var(--map-road)',
  airspace: 'var(--map-local)',
  fir: 'var(--muted)',
}
const groupSources: Record<Group, AtlasSource[]> = {
  none: [],
  all: [atlasSources.unlocode, atlasSources.marnet, atlasSources.ourairports, atlasSources.builtinRef],
  port: [atlasSources.unlocode, atlasSources.marnet, atlasSources.builtinRef],
  airport: [atlasSources.ourairports, atlasSources.builtinRef],
  city: [atlasSources.unlocode, atlasSources.builtinRef],
  land: [atlasSources.unlocode, atlasSources.builtinRef],
  passage: [atlasSources.builtinRef],
  gateway: [atlasSources.unlocode, atlasSources.builtinRef],
  'gateway-water': [atlasSources.unlocode, atlasSources.marnet, atlasSources.builtinRef],
  'gateway-air': [atlasSources.ourairports, atlasSources.builtinRef],
  'gateway-land': [atlasSources.unlocode, atlasSources.builtinRef],
}
const formatSourceTooltip = (sources: AtlasSource[], lang: Language) => {
  if (!sources.length) return ''
  const text = sources.map((source) => sourceLabel(source, lang)).join(' · ')
  return lang === 'zh' ? `来源：${text}` : `Source: ${text}`
}

export function NetworkAtlasView({
  language,
  lanes,
  laneEtag,
  catalogLoading,
  onSaveLanes,
  avoidedAnchors,
  setEndpoint,
  toggleAvoid,
  openLane,
}: {
  language: Language
  lanes: ReferenceLane[]
  laneEtag: string | null
  catalogLoading: boolean
  onSaveLanes: (lanes: ReferenceLane[], etag: string | null) => void
  avoidedAnchors: string[]
  setEndpoint: (end: 'from' | 'to', id: string) => void
  toggleAvoid: (id: string) => void
  openLane?: (laneId: string) => void
}) {
  const zh = language === 'zh'
  const { catalog, catalogNodes, nodes, ids, byId, rememberNodes } = useGraphNodes('catalog-first')
  const [pickedNode, setPickedNode] = useState<GraphNode>()
  const [exploring, setExploring] = useState(false)
  const [group, setGroup] = useState<Group>('all')
  const [major, setMajor] = useState(true)
  const [showLanes, setShowLanes] = useState(true)
  const [enabled, setEnabled] = useState<GraphLayer[]>([])
  const selected = pickedNode
  const selectedId = selected?.id
  const [selectedLaneId, setSelectedLaneId] = useState<string>()
  const [selectedRouteId, setSelectedRouteId] = useState<string>()
  const [focus, setFocus] = useState<{ point: Coordinates; zoom: number } | null>(null)
  const [roleFilter, setRoleFilter] = useState<RouteRole | 'all'>('all')
  const [modeFilter, setModeFilter] = useState<Mode | 'all'>('all')
  const [originFilter, setOriginFilter] = useState('')
  const [laneSearch, setLaneSearch] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveStatus, setSaveStatus] = useState<'project' | 'browser' | 'conflict' | 'error'>()
  useEffect(() => {
    if (saveStatus !== 'project' && saveStatus !== 'browser') return
    const timer = window.setTimeout(() => setSaveStatus(undefined), 6500)
    return () => window.clearTimeout(timer)
  }, [saveStatus])
  const [draft, setDraft] = useState<ReferenceLane[] | null>(null)
  const working = draft ?? lanes
  const editorDisabled = saving || catalogLoading
  const editedLane = !exploring && !addOpen ? working.find((lane) => lane.id === selectedLaneId) : undefined
  const { from, to } = editedLane ? laneEndpoints(editedLane, ids) : {}
  const detailed = useLaneComparison(
    catalog?.data ? from : undefined,
    catalog?.data ? to : undefined,
    avoidedAnchors,
  )
  const workbench = useRef<HTMLDivElement>(null)
  const scrollToSelectedRef = useRef(false)
  const workbenchView = exploring ? 'explore' : addOpen ? 'new' : editedLane ? `od:${editedLane.id}` : 'list'
  const previousView = useRef(workbenchView)
  useEffect(() => {
    if (previousView.current === workbenchView) return
    previousView.current = workbenchView
    if (workbench.current && !scrollToSelectedRef.current) {
      workbench.current.scrollTop = 0
      workbench.current.querySelector('h2')?.focus({ preventScroll: true })
      if (workbench.current.getBoundingClientRect().top > window.innerHeight - 120) {
        workbench.current.scrollIntoView({ block: 'start' })
      }
    }
  }, [workbenchView])
  useEffect(() => {
    if (!selectedRouteId || !scrollToSelectedRef.current || !workbench.current) return
    const target = Array.from(
      workbench.current.querySelectorAll<HTMLElement>('article[data-route-id]'),
    ).find((el) => el.dataset.routeId === selectedRouteId)
    if (!target) return
    scrollToSelectedRef.current = false
    target.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [workbenchView, selectedRouteId])
  const changedLanes = useMemo(() => {
    if (!draft) return new Set<string>()
    const saved = new Map(lanes.map((lane) => [lane.id, JSON.stringify(lane)]))
    const changes = new Set(
      draft.filter((lane) => saved.get(lane.id) !== JSON.stringify(lane)).map((lane) => lane.id),
    )
    for (const lane of draft) saved.delete(lane.id)
    for (const id of saved.keys()) changes.add(id)
    return changes
  }, [draft, lanes])
  const setWorking = (next: ReferenceLane[]) => {
    if (editorDisabled) return
    setDraft(JSON.stringify(next) === JSON.stringify(lanes) ? null : next)
    setSaveStatus(undefined)
  }
  const persist = async () => {
    if (!draft || editorDisabled) return
    setSaving(true)
    setSaveStatus(undefined)
    try {
      const saved = await saveLanes(draft, laneEtag)
      onSaveLanes(saved.lanes, saved.etag)
      setDraft(null)
      setSaveStatus(saved.storage)
    } catch (error) {
      setSaveStatus(error instanceof Error && error.message === 'conflict' ? 'conflict' : 'error')
    } finally {
      setSaving(false)
    }
  }
  const clearNode = () => {
    setPickedNode(undefined)
    setFocus(null)
  }
  const closeLane = () => {
    setAddOpen(false)
    setSelectedLaneId(undefined)
    setSelectedRouteId(undefined)
    clearNode()
  }
  const pickLane = (id: string, routeId?: string, fromMap = false) => {
    scrollToSelectedRef.current = Boolean(fromMap && routeId)
    setExploring(false)
    setAddOpen(false)
    setSelectedLaneId(id)
    setSelectedRouteId(routeId)
    clearNode()
    setShowLanes(true)
  }
  const startNewLane = () => {
    closeLane()
    setExploring(false)
    setAddOpen(true)
  }
  const linkLayers: GraphLayer[] = selected
    ? [
        'land',
        ...(matches(selected, 'airport') ? ['air' as const] : []),
        ...(selected.hasMarnet || selected.type === 'chokepoint' ? ['sea' as const] : []),
        ...(selected.hasRoadnet ? ['road' as const] : []),
        ...(selected.type === 'airspace' ? ['airspace' as const] : []),
      ]
    : []
  const { loaded, errors, loading } = useGraphLayers([
    ...enabled,
    ...linkLayers.filter((layer) => !enabled.includes(layer)),
  ])
  const { namedLanes, originChoices, displayLane } = useMemo(() => {
    const endpointName = (id: string) => {
      const anchor = endpointAnchor(id)
      const countryName = countryDestinationName(anchor, language)
      if (countryName) return countryName
      const node = ids.point(anchor)
      return node ? nodeName(node, language) : id
    }
    const displayLane = (lane: ReferenceLane) =>
      nodes.length
        ? `${endpointName(lane.origin)} → ${endpointName(lane.destination)}`
        : laneLabel(lane.id, language, working)
    const namedLanes = working.map((lane) => ({ lane, label: displayLane(lane) }))
    const originChoices = [
      ...new Map(working.map((lane) => [laneEndpoints(lane, ids).from, endpointName(lane.origin)])).entries(),
    ].sort((a, b) => a[1].localeCompare(b[1], language))
    return { namedLanes, originChoices, displayLane }
  }, [working, ids, language, nodes.length])
  const activeOrigin = originChoices.some(([id]) => id === originFilter) ? originFilter : ''
  const mapMode = exploring ? 'all' : modeFilter
  const mapRole = exploring ? 'all' : roleFilter
  const mapOrigin = exploring ? '' : activeOrigin
  const { matchingLanes, matchingIds } = useMemo(() => {
    const terms = laneSearch.trim().toLowerCase().split(/\s+/)
    const matchingLanes = namedLanes.filter(({ lane, label }) => {
      const { from, to } = laneEndpoints(lane, ids)
      if (activeOrigin && from !== activeOrigin) return false
      if (
        !Object.entries(lane.modes).some(
          ([mode, data]) =>
            (modeFilter === 'all' || mode === modeFilter) &&
            data.paths.some((path) => roleFilter === 'all' || path.role === roleFilter),
        )
      )
        return false
      const endpoints = [from, to].flatMap((id) => {
        const node = ids.point(id)
        return [id, node?.code, node?.name_zh, node?.name_en, ...(node?.aliases ?? [])]
      })
      const text = [label, lane.id, ...endpoints].join(' ').toLowerCase()
      return terms.every(term => text.includes(term))
    })
    const matchingIds = new Set(matchingLanes.map(({ lane }) => lane.id))
    return { matchingLanes, matchingIds }
  }, [namedLanes, ids, activeOrigin, modeFilter, roleFilter, laneSearch])
  const { focusedRoutes, overviewRoutes, routerUnavailable, loadingOverview } = useAtlasRoutes({
    working, ids, mapOrigin, mapMode, mapRole, showLanes, catalogReady: Boolean(catalog?.data),
    editedLane, comparison: detailed.data,
  })
  const { visibleRoutes, highlightedRoute, existingRoutes, visibleModes, laneHubIds, fitPoints } = useMemo(() => {
    const laneLabels = new Map(namedLanes.map(({ lane, label }) => [lane.id, label]))
    const visibleRoutes = editedLane
      ? focusedRoutes
      : overviewRoutes.filter(
          (route) => exploring || addOpen || matchingIds.has(route.laneId!),
        )
    const highlightedRoute = focusedRoutes.find((route) => route.routeId === selectedRouteId)
    const existingRoutes: MapRoute[] = visibleRoutes.map((route) => ({
      ...route,
      label: laneLabels.get(route.laneId!),
      emphasis: route === highlightedRoute ? 'focus' : !editedLane || highlightedRoute ? 'context' : undefined,
    }))
    const visibleLanes = new Set(visibleRoutes.map((route) => route.laneId))
    const visibleModes = laneModes.filter((mode) =>
      visibleRoutes.some((route) => route.mode === mode || route.legs.some((leg) => leg.mode === mode)),
    )
    const laneHubIds = new Set(
      working
        .filter((lane) => visibleLanes.has(lane.id))
        .flatMap((lane) => Object.values(laneEndpoints(lane, ids))),
    )
    const fitPoints = (highlightedRoute ? [highlightedRoute] : visibleRoutes).flatMap((route) =>
      route.legs.flatMap((leg) => leg.geometry ?? []),
    )
    return { visibleRoutes, highlightedRoute, existingRoutes, visibleModes, laneHubIds, fitPoints }
  }, [namedLanes, editedLane, focusedRoutes, overviewRoutes, exploring, addOpen, matchingIds, selectedRouteId, working, ids])
  const markers = useMemo(() => nodes
    .filter((node) => {
      if (node.id === selectedId) return true
      if (!exploring) return showLanes && laneHubIds.has(node.id)
      if (group === 'none') return false
      if (major && !node.featured) return false
      return matches(node, group)
    })
    .map((node) => {
      if (exploring) return node
      const refId = ids.reference(node.id)
      const zhName = countryDestinationName(refId, 'zh')
      const enName = countryDestinationName(refId, 'en')
      if (!zhName && !enName) return node
      return { ...node, name_zh: zhName ?? node.name_zh, name_en: enName ?? node.name_en }
    }), [nodes, ids, selectedId, major, exploring, group, showLanes, laneHubIds])
  const counts = useMemo(
    () =>
      Object.fromEntries(
        groups.map((key) => [
          key,
          nodes.filter((node) => (!major || node.featured) && matches(node, key)).length,
        ]),
      ),
    [major, nodes],
  )
  const air = useMemo(
    () =>
      loaded.air?.flatMap(([from, to, frequency]): GraphLink[] => {
        if (!enabled.includes('air') && from !== selectedId && to !== selectedId) return []
        const a = byId.get(from),
          b = byId.get(to)
        return a && b
          ? [
              {
                mode: 'air',
                from,
                to,
                frequency,
                coords: [
                  [a.lon, a.lat],
                  [b.lon, b.lat],
                ],
              },
            ]
          : []
      }),
    [loaded.air, enabled, selectedId, byId],
  )
  const land = useMemo(
    () =>
      loaded.land?.filter(
        (link) => enabled.includes('land') || link.from === selectedId || link.to === selectedId,
      ),
    [loaded.land, enabled, selectedId],
  )
  const snapped = (layer: 'sea' | 'road') => {
    const vertex = layer === 'sea' ? selected?.marnetVertexId : selected?.roadVertexId
    return loaded[layer]?.flatMap((link) => {
      const related = Boolean(
        selected &&
        ((layer === 'sea' && link.passage === selected.id) ||
          (vertex !== undefined && (link.vertexFrom === vertex || link.vertexTo === vertex))),
      )
      if (related) return [{ ...link, from: selectedId }]
      return enabled.includes(layer) ? [link] : []
    })
  }
  const sea = useMemo(() => snapped('sea'), [loaded.sea, enabled, selected])
  const road = useMemo(() => snapped('road'), [loaded.road, enabled, selected])
  const connections = useMemo(
    () =>
      [...(air ?? []), ...(land ?? [])].flatMap((link) => {
        const peer = link.from === selectedId ? link.to : link.to === selectedId ? link.from : undefined
        const node = peer ? byId.get(peer) : undefined
        return node ? [{ node, link }] : []
      }),
    [air, land, byId, selectedId],
  )
  const exposedLaneCount = selected
    ? working.filter((lane) =>
        Object.values(lane.modes).some((data) =>
          Object.keys(data.anchor_exposure).some((id) => ids.router(id) === selected.id),
        ),
      ).length
    : 0
  const peers = [
    ...new Map(
      connections.map((connection) => [`${connection.node.id}:${connection.link.mode}`, connection]),
    ).values(),
  ]
  const avoid = useMemo(() => avoidedAnchors.map(ids.router), [avoidedAnchors, ids])
  const spaceVisible = enabled.includes('airspace')
  const visibleSpaces = useMemo(
    () => spaceVisible ? loaded.airspace : loaded.airspace?.filter(space => space.id === selectedId),
    [spaceVisible, loaded.airspace, selectedId],
  )
  const activeSources = useMemo(() => {
    const list: AtlasSource[] = []
    if (exploring) list.push(...groupSources[group])
    for (const layer of enabled) list.push(...layerSources[layer])
    return [...new Map(list.map((source) => [source.id, source])).values()]
  }, [exploring, group, enabled])
  const selectPath = (routeId: string, fromMap = false) => {
    scrollToSelectedRef.current = fromMap
    clearNode()
    setShowLanes(true)
    setSelectedRouteId(routeId)
  }
  const select = (node: GraphNode, recenter = false) => {
    rememberNodes(node)
    setPickedNode(node)
    if (recenter) setFocus({ point: [node.lon, node.lat], zoom: 9 })
  }
  const saveMessage =
    saveStatus === 'project'
      ? zh
        ? '已写入项目，风险感知已更新。'
        : 'Saved to the project. Risk Intelligence is up to date.'
      : saveStatus === 'browser'
        ? zh
          ? '静态环境：已保存到当前浏览器。'
          : 'Static build: saved in this browser.'
        : saveStatus === 'conflict'
          ? zh
            ? '项目文件已被其他编辑更新。请导出草稿后重新加载。'
            : 'The project file changed. Export your draft and reload.'
          : saveStatus === 'error'
            ? zh
              ? '保存失败，草稿仍在。'
              : 'Save failed. Your draft is still available.'
            : undefined
  const setMode = (nextExploring: boolean) => {
    setExploring(nextExploring)
    clearNode()
  }
  const reset = () => {
    if (!lanes.some((lane) => lane.id === selectedLaneId)) setSelectedLaneId(undefined)
    setSelectedRouteId(undefined)
    setDraft(null)
    setSaveStatus(undefined)
  }
  return (
    <section className="atlas-view" aria-label={zh ? '全球航网' : 'Network Atlas'}>
      <div className="atlas-toolbar surface">
        <div className="atlas-toolbar-row">
          <div className="atlas-toolbar-start">
            <h1>
              <Globe2 size={19} />
              {zh ? '全球航网' : 'Network Atlas'}
            </h1>
            <div className="atlas-switch" role="group" aria-label={zh ? '航网模式' : 'Atlas mode'}>
              <button type="button" className="button" aria-pressed={!exploring} onClick={() => setMode(false)}>
                {zh ? '线路配置' : 'Lane configuration'}
              </button>
              <button type="button" className="button" aria-pressed={exploring} onClick={() => setMode(true)}>
                {zh ? '探索底图' : 'Explore map'}
              </button>
            </div>
          </div>
          {exploring ? (
            <div className="atlas-explore-tools">
              <NodePicker
                language={language}
                label={zh ? '搜索节点、代码或别名' : 'Search nodes, codes or aliases'}
                value={selected}
                onPick={(node) => select(node, true)}
                onClear={clearNode}
              />
            </div>
          ) : (
            <div
              className="atlas-inline-group atlas-inline-layers"
              role="group"
              aria-label={zh ? '底图图层' : 'Network layers'}
            >
              <span className="atlas-group-label">{zh ? '图层' : 'Layers'}</span>
              {atlasLayers.map((layer) => {
                const active = enabled.includes(layer)
                return (
                  <button
                    type="button"
                    key={layer}
                    className="atlas-pill"
                    aria-pressed={active}
                    title={`${layerName(layer, language)} · ${formatSourceTooltip(layerSources[layer], language)}`}
                    onClick={() =>
                      setEnabled(
                        active ? enabled.filter((item) => item !== layer) : [...enabled, layer],
                      )
                    }
                  >
                    <i style={{ background: layerColors[layer] }} />
                    <span>{layerName(layer, language)}</span>
                  </button>
                )
              })}
            </div>
          )}
          <div className="atlas-toolbar-end">
            {exploring ? (
              <>
                {(draft || saveStatus) && (
                  <button
                    type="button"
                    className="chip atlas-draft-chip"
                    title={saveMessage}
                    onClick={() => setMode(false)}
                  >
                    {draft
                      ? zh
                        ? `未保存 · ${changedLanes.size}`
                        : `Unsaved · ${changedLanes.size}`
                      : zh
                        ? '保存状态'
                        : 'Save status'}
                  </button>
                )}
                <button
                  type="button"
                  className="chip atlas-toggle-chip"
                  aria-pressed={major}
                  onClick={() => setMajor((prev) => !prev)}
                >
                  {zh ? '仅主要枢纽' : 'Major hubs'}
                </button>
                <button
                  type="button"
                  className="chip atlas-toggle-chip"
                  aria-pressed={showLanes}
                  onClick={() => setShowLanes((prev) => !prev)}
                >
                  {zh ? '现有线路' : 'Existing lanes'}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="button"
                  onClick={() => exportLaneCatalog(working)}
                  disabled={editorDisabled}
                >
                  <Download size={14} />
                  {zh ? '导出 lanes.json' : 'Export lanes.json'}
                </button>
                <button type="button" className="button primary" disabled={editorDisabled} onClick={startNewLane}>
                  <Plus size={15} />
                  {zh ? '新增线路' : 'New lane'}
                </button>
              </>
            )}
          </div>
        </div>
        {exploring && (
          <div className="atlas-toolbar-sub">
            <div
              className="atlas-inline-group"
              role="group"
              aria-label={zh ? '节点分类' : 'Node categories'}
            >
              <span className="atlas-group-label">{zh ? '节点' : 'Nodes'}</span>
              {primaryGroups.map((id) => {
                const isGatewayFamily = id === 'gateway' && group.startsWith('gateway')
                const active = group === id || isGatewayFamily
                const count = counts[id]
                const color = groupColors[id]
                return (
                  <button
                    type="button"
                    className="atlas-pill"
                    key={id}
                    aria-pressed={active}
                    title={[
                      count !== undefined && id !== 'none'
                        ? `${nameGroup(id, language)} (${count.toLocaleString(language)})`
                        : nameGroup(id, language),
                      formatSourceTooltip(groupSources[id], language),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    onClick={() => setGroup(active ? 'none' : id)}
                  >
                    {color && <i style={{ background: `var(--map-${color})` }} />}
                    <span>{shortGroupName(id, language)}</span>
                  </button>
                )
              })}
            </div>
            <span className="atlas-toolbar-sep" aria-hidden="true" />
            <div
              className="atlas-inline-group"
              role="group"
              aria-label={zh ? '底图图层' : 'Network layers'}
            >
              <span className="atlas-group-label">{zh ? '图层' : 'Layers'}</span>
              {atlasLayers.map((layer) => {
                const active = enabled.includes(layer)
                return (
                  <button
                    type="button"
                    key={layer}
                    className="atlas-pill"
                    aria-pressed={active}
                    title={`${layerName(layer, language)} · ${formatSourceTooltip(layerSources[layer], language)}`}
                    onClick={() =>
                      setEnabled(
                        active ? enabled.filter((item) => item !== layer) : [...enabled, layer],
                      )
                    }
                  >
                    <i style={{ background: layerColors[layer] }} />
                    <span>{layerName(layer, language)}</span>
                  </button>
                )
              })}
            </div>
            {group.startsWith('gateway') && (
              <div
                className="atlas-inline-group atlas-gateway-row"
                role="group"
                aria-label={zh ? '口岸细分' : 'Gateway types'}
              >
                <span className="atlas-group-label">{zh ? '口岸细分' : 'Gateways'}</span>
                {gatewaySubGroups.map((id) => {
                  const color = groupColors[id]
                  const count = counts[id]
                  return (
                    <button
                      type="button"
                      className="atlas-pill"
                      key={id}
                      aria-pressed={group === id}
                      title={[
                        `${nameGroup(id, language)} (${(count ?? 0).toLocaleString(language)})`,
                        formatSourceTooltip(groupSources[id], language),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      onClick={() => setGroup(id)}
                    >
                      {color && <i style={{ background: `var(--map-${color})` }} />}
                      <span>{id === 'gateway' ? (zh ? '全部口岸' : 'All gateways') : shortGroupName(id, language)}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
      <div className={`atlas-map-layout${exploring ? '' : ' with-lane-panel'}`}>
        <MultimodalMapCanvas
          language={language}
          className="atlas-map"
          nodes={markers}
          selectedNode={selectedId}
          routes={existingRoutes}
          selectedRoute={highlightedRoute?.routeId}
          popupRoute={highlightedRoute?.routeId}
          onPopupClose={() => setSelectedRouteId(undefined)}
          fitPoints={fitPoints}
          fitKey={
            editedLane
              ? `${editedLane.id}:${highlightedRoute?.routeId ?? 'all'}:${Boolean(detailed.data)}`
              : `atlas:${exploring}:${mapMode}:${mapRole}:${mapOrigin}`
          }
          focus={focus}
          avoid={avoid}
          showSpaces={spaceVisible || selected?.type === 'airspace'}
          spaces={visibleSpaces}
          fir={enabled.includes('fir') ? loaded.fir : undefined}
          links={{ air, land, sea, road }}
          onHit={(hit) => {
            if (hit.route?.laneId) {
              const active = hit.route.laneId === editedLane?.id
              if (active) selectPath(hit.route.routeId, true)
              else pickLane(hit.route.laneId, hit.route.routeId, true)
              return
            }
            const node = hit.marker?.node ?? byId.get(hit.id)
            if (node) select(node)
          }}
          renderPopup={(hit) => {
            const route = hit.route
            const laneId = route?.laneId
            if (!route || !laneId || laneId !== selectedLaneId) return undefined
            return (
              <>
                <div className="chip-row">
                  <Badge tone="guarded">{routeRoleLabel(route.routeRole ?? 'primary', language)}</Badge>
                  <Badge>{modeTitle(route.mode, language)}</Badge>
                </div>
                <p>
                  {route.metrics
                    ? `${Math.round(route.metrics.distanceKm).toLocaleString(language)} km · ${route.metrics.transitDays.toFixed(1)} ${zh ? '天' : 'd'}`
                    : zh
                      ? '锚点示意'
                      : 'Anchor schematic'}
                </p>
                {route.chokepoints.length > 0 && (
                  <p className="map-popup-meta">
                    {zh ? '途经咽喉' : 'Chokepoints'} ·{' '}
                    {route.chokepoints.map((cp) => nodeName(cp, language)).join(' · ')}
                  </p>
                )}
              </>
            )
          }}
        >
          {!exploring && visibleRoutes.length > 0 && (
            <div className="map-legend atlas-route-legend">
              <span>
                <i className="legend-line neutral primary" />
                {zh ? '主路线（实线）' : 'Primary (solid)'}
              </span>
              {visibleRoutes.some((route) => route.routeRole === 'alternate') && (
                <span>
                  <i className="legend-line neutral" />
                  {zh ? '主备选（虚线）' : 'Primary alt (dashed)'}
                </span>
              )}
              {visibleRoutes.some((route) => route.routeRole === 'secondary_alternate') && (
                <span>
                  <i className="legend-line neutral" style={{ borderTopStyle: 'dotted' }} />
                  {zh ? '次备选（点线）' : 'Secondary alt (dotted)'}
                </span>
              )}
              {visibleRoutes.some((route) => route.modeled) && (
                <span>
                  <i className="legend-ring" />
                  {zh ? '锚点示意' : 'Anchor schematic'}
                </span>
              )}
              {visibleModes.length > 0 && <span className="legend-sep" aria-hidden="true" />}
              {visibleModes.map((mode) => (
                <span key={mode}>
                  <i className="legend-line primary" style={{ borderColor: `var(--map-${mode})` }} />
                  {modeTitle(mode, language)}
                </span>
              ))}
            </div>
          )}
          {(() => {
            const layerError = Object.values(errors).find(Boolean)
            const routerDown =
              (!editedLane && showLanes && routerUnavailable) ||
              (editedLane && detailed.failed && showLanes)
            const loadingRoutes =
              !routerDown &&
              !catalog?.error &&
              (editedLane ? detailed.loading : loadingOverview) &&
              Boolean(catalog?.data)
            const statusText =
              catalog?.error ??
              layerError ??
              (!catalog?.data
                ? zh
                  ? '正在加载节点…'
                  : 'Loading nodes…'
                : loading.length > 0
                  ? loading.map((layer) => layerName(layer, language)).join(' · ')
                  : loadingRoutes
                    ? zh
                      ? '正在加载路由轨迹…'
                      : 'Loading route geometry…'
                    : routerDown
                      ? zh
                        ? '路由引擎未连接，当前按目录锚点显示示意连线'
                        : 'Router offline; showing catalog anchor schematics'
                      : undefined)
            return statusText ? (
              <div className="atlas-status" role="status">
                {statusText}
              </div>
            ) : null
          })()}
          {activeSources.length > 0 && (
            <div className="atlas-attribution" aria-label={zh ? '数据来源' : 'Data sources'}>
              <span className="atlas-attribution-label">{zh ? '数据来源' : 'Sources'}</span>
              {activeSources.map((source, index) => (
                <span key={source.id} className="atlas-attribution-item">
                  {index > 0 && <span className="atlas-attribution-sep" aria-hidden="true">·</span>}
                  {source.url ? (
                    <a href={source.url} target="_blank" rel="noopener noreferrer" title={source.url}>
                      {sourceLabel(source, language)}
                    </a>
                  ) : (
                    <span>{sourceLabel(source, language)}</span>
                  )}
                </span>
              ))}
            </div>
          )}
          {selected && (
            <article className="network-node-card surface" aria-label={zh ? '节点详情' : 'Node details'}>
              <div className="map-popup-title">
                <strong>{nodeName(selected, language)}</strong>
                <button
                  className="icon-button"
                  aria-label={zh ? '关闭节点详情' : 'Close node details'}
                  onClick={clearNode}
                >
                  <X size={14} />
                </button>
              </div>
              <div className="chip-row">
                <Badge tone="guarded">
                  {nameGroup(groups.slice(1, 6).find((id) => matches(selected, id)) ?? 'all', language)}
                </Badge>
                {selected.gatewayType && (
                  <Badge>{nameGroup(`gateway-${selected.gatewayType}`, language)}</Badge>
                )}
                <Badge>{selected.code ?? selected.id}</Badge>
              </div>
              <dl>
                <div>
                  <dt>{zh ? '位置' : 'Location'}</dt>
                  <dd>
                    {selected.lat.toFixed(2)}°, {selected.lon.toFixed(2)}° {selected.country}
                  </dd>
                </div>
                {selected.routeCount !== undefined && (
                  <div>
                    <dt>{zh ? '航空航线' : 'Air routes'}</dt>
                    <dd>{selected.routeCount}</dd>
                  </div>
                )}
                {selected.landDegree !== undefined && (
                  <div>
                    <dt>{zh ? '陆铁连接' : 'Land links'}</dt>
                    <dd>{selected.landDegree}</dd>
                  </div>
                )}
                {selected.portTier !== undefined && (
                  <div>
                    <dt>{zh ? '港口等级' : 'Port tier'}</dt>
                    <dd>{selected.portTier}</dd>
                  </div>
                )}
                {exposedLaneCount > 0 && (
                  <div>
                    <dt>{zh ? '暴露 OD' : 'Exposed OD pairs'}</dt>
                    <dd>{exposedLaneCount}</dd>
                  </div>
                )}
                {selected.hasMarnet && (
                  <div>
                    <dt>{zh ? '航道接入' : 'Sea network snap'}</dt>
                    <dd>{selected.snapDistanceKm ?? '–'} km</dd>
                  </div>
                )}
                {selected.hasRoadnet && (
                  <div>
                    <dt>{zh ? '公路接入' : 'Road network snap'}</dt>
                    <dd>{selected.roadSnapKm ?? '–'} km</dd>
                  </div>
                )}
              </dl>
              <div className="chip-row atlas-actions">
                {!matches(selected, 'passage') && (
                  <>
                    <button className="button" onClick={() => setEndpoint('from', selected.id)}>
                      {zh ? '设为起点' : 'Set as origin'}
                    </button>
                    <button className="button" onClick={() => setEndpoint('to', selected.id)}>
                      {zh ? '设为终点' : 'Set as destination'}
                    </button>
                  </>
                )}
                <button
                  className="button"
                  aria-pressed={avoid.includes(selected.id)}
                  onClick={() => toggleAvoid(ids.reference(selected.id))}
                >
                  {avoid.includes(selected.id)
                    ? zh
                      ? '移出受阻'
                      : 'Remove disruption'
                    : zh
                      ? '加入受阻模拟'
                      : 'Simulate disruption'}
                </button>
              </div>
              {!!selected.aliases?.length && (
                <p className="muted atlas-aliases">
                  {zh ? '别名' : 'Aliases'} · {selected.aliases.join(' / ')}
                </p>
              )}
              {(peers.length > 0 ||
                sea?.some((link) => link.from === selectedId) ||
                road?.some((link) => link.from === selectedId)) && (
                <details open>
                  <summary>
                    {zh ? '连接' : 'Connections'} (
                    {peers.length +
                      (sea?.filter((link) => link.from === selectedId).length ?? 0) +
                      (road?.filter((link) => link.from === selectedId).length ?? 0)}
                    )
                  </summary>
                  <ul className="atlas-connections">
                    {peers.map(({ node, link }) => (
                      <li key={`${node.id}:${link.mode}`}>
                        <button className="text-button" onClick={() => select(node, true)}>
                          {nodeName(node, language)} · {node.id}
                        </button>
                        <small>{link.distanceKm ? `${link.distanceKm} km` : (link.frequency ?? '')}</small>
                      </li>
                    ))}
                    {(['sea', 'road'] as const).flatMap(
                      (layer) =>
                        (layer === 'sea' ? sea : road)
                          ?.filter((link) => link.from === selectedId)
                          .map((link, i) => (
                            <li key={`${layer}-${i}`}>
                              <span>
                                {layerName(layer, language)} · {i + 1}
                              </span>
                              <small>{link.distanceKm ? Math.round(link.distanceKm) + ' km' : ''}</small>
                            </li>
                          )) ?? [],
                    )}
                  </ul>
                </details>
              )}
            </article>
          )}
        </MultimodalMapCanvas>
        {!exploring && (
          <aside className="lane-maintenance surface" aria-label={zh ? '线路工作台' : 'Lane workbench'}>
            <div className="lane-workspace" ref={workbench}>
              {addOpen ? (
                <NewLaneForm
                  language={language}
                  catalog={working}
                  nodes={catalogNodes}
                  ids={ids}
                  avoided={avoidedAnchors}
                  disabled={editorDisabled}
                  close={closeLane}
                  onExisting={pickLane}
                  onAdd={(lane, endpoints) => {
                    rememberNodes(...endpoints)
                    setWorking([...working, lane])
                    pickLane(lane.id)
                  }}
                />
              ) : editedLane ? (
                <LaneMaintenancePanel
                  key={editedLane.id}
                  lane={editedLane}
                  title={displayLane(editedLane)}
                  savedLane={lanes.find((lane) => lane.id === editedLane.id)}
                  language={language}
                  ids={ids}
                  comparison={detailed}
                  disabled={editorDisabled}
                  selectedRouteId={selectedRouteId}
                  rememberNode={rememberNodes}
                  change={(lane) => setWorking(working.map((item) => (item.id === lane.id ? lane : item)))}
                  remove={() => {
                    setWorking(working.filter((lane) => lane.id !== editedLane.id))
                    closeLane()
                  }}
                  close={closeLane}
                  openLane={
                    openLane && lanes.some((lane) => lane.id === editedLane.id)
                      ? () => openLane(editedLane.id)
                      : undefined
                  }
                  highlight={(mode, path) => selectPath(`catalog:${editedLane.id}:${mode}:${path.id}`)}
                />
              ) : (
                <>
                  <header className="lane-heading">
                    <div className="lane-card-heading lane-directory-title">
                      <h2 tabIndex={-1}>{zh ? '业务线路清单' : 'Business lanes'}</h2>
                      <button
                        type="button"
                        className="button primary"
                        disabled={editorDisabled}
                        onClick={startNewLane}
                      >
                        <Plus size={15} />
                        {zh ? '新增 OD 线路' : 'New OD lane'}
                      </button>
                    </div>
                    <input
                      className="lane-search"
                      type="search"
                      aria-label={zh ? '搜索业务线路' : 'Search business lanes'}
                      placeholder={zh ? '搜索 OD、城市或代码' : 'Search OD, city or code'}
                      value={laneSearch}
                      onChange={(event) => setLaneSearch(event.target.value)}
                    />
                    <div className="lane-filters">
                      <select
                        value={modeFilter}
                        aria-label={zh ? '按运输方式筛选' : 'Filter by mode'}
                        onChange={(event) => setModeFilter(event.target.value as typeof modeFilter)}
                      >
                        <option value="all">{zh ? '全部方式' : 'All modes'}</option>
                        {laneModes.map((mode) => (
                          <option value={mode} key={mode}>
                            {modeTitle(mode, language)}
                          </option>
                        ))}
                      </select>
                      <select
                        value={roleFilter}
                        aria-label={zh ? '按线路角色筛选' : 'Filter by route role'}
                        onChange={(event) => setRoleFilter(event.target.value as typeof roleFilter)}
                      >
                        <option value="all">{zh ? '全部角色' : 'All roles'}</option>
                        <option value="primary">{zh ? '有主路线' : 'Has primary'}</option>
                        <option value="alternate">{zh ? '有主备选' : 'Has primary alt'}</option>
                        <option value="secondary_alternate">{zh ? '有次备选' : 'Has secondary alt'}</option>
                      </select>
                      <select
                        value={activeOrigin}
                        aria-label={zh ? '按起点筛选' : 'Filter by origin'}
                        onChange={(event) => setOriginFilter(event.target.value)}
                      >
                        <option value="">{zh ? '全部起点' : 'All origins'}</option>
                        {originChoices.map(([id, label]) => (
                          <option value={id} key={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </header>
                  {catalogLoading ? (
                    <p role="status" className="lane-message">
                      {zh ? '正在加载线路目录…' : 'Loading the lane catalog…'}
                    </p>
                  ) : matchingLanes.length ? (
                    <ul className="lane-directory">
                      {matchingLanes.map(({ lane, label }) => {
                        const isChanged = changedLanes.has(lane.id)
                        const hasResources = Object.values(lane.modes).some((data) =>
                          data.paths.some(
                            (path) =>
                              Object.values(path.resources?.customs ?? {}).some((list) => list.length > 0) ||
                              Object.values(path.resources?.segments ?? {}).some((list) => list.length > 0),
                          ),
                        )
                        return (
                        <li key={lane.id}>
                          <button
                            type="button"
                            className="lane-directory-card"
                            onClick={() => pickLane(lane.id)}
                          >
                            <strong className="lane-chain">{label}</strong>
                            <ChevronRight className="lane-directory-arrow" size={17} aria-hidden="true" />
                            <span className="chip-row">
                              {laneModes.flatMap((mode) => {
                                const paths = lane.modes[mode]?.paths
                                if (!paths) return []
                                const primary = paths.filter((path) => path.role === 'primary').length
                                const alternate = paths.length - primary
                                const counts = [
                                  primary ? (zh ? `${primary}主` : `${primary} primary`) : '',
                                  alternate ? (zh ? `${alternate}备` : `${alternate} alt`) : '',
                                ].filter(Boolean)
                                return (
                                  <Badge key={mode}>
                                    {modeTitle(mode, language)} {counts.join(zh ? '' : ' · ')}
                                  </Badge>
                                )
                              })}
                            </span>
                            {(isChanged || hasResources) && (
                              <span className="chip-row">
                                {isChanged && <Badge tone="guarded">{zh ? '未保存' : 'Unsaved'}</Badge>}
                                {hasResources && <Badge>{zh ? '已配资源' : 'Resources'}</Badge>}
                              </span>
                            )}
                          </button>
                        </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <div className="lane-message lane-empty" role="status">
                      <strong>
                        {working.length
                          ? zh
                            ? '没有匹配的线路'
                            : 'No matching lanes'
                          : zh
                            ? '还没有业务线路'
                            : 'No business lanes yet'}
                      </strong>
                      <p>
                        {working.length
                          ? zh
                            ? '试试更换关键词或放宽筛选条件。'
                            : 'Try a different search or broaden your filters.'
                          : zh
                            ? '选择「新增 OD 线路」配置第一条线路。'
                            : 'Select New OD lane to configure your first lane.'}
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
            {(draft !== null || saveStatus) && (
              <footer className="lane-save">
                <div role="status">
                  {draft && (
                    <strong>
                      {zh
                        ? `有未保存修改 · ${changedLanes.size} 条 OD`
                        : `Unsaved changes · ${changedLanes.size} ${changedLanes.size === 1 ? 'OD lane' : 'OD lanes'}`}
                    </strong>
                  )}
                  {saveMessage && <p className="muted">{saveMessage}</p>}
                </div>
                {draft && (
                  <div className="chip-row">
                    <button
                      type="button"
                      className="button primary"
                      disabled={editorDisabled}
                      onClick={() => void persist()}
                    >
                      {saving ? (zh ? '正在保存…' : 'Saving…') : zh ? '保存到项目' : 'Save to project'}
                    </button>
                    <button type="button" className="button" disabled={editorDisabled} onClick={reset}>
                      {zh ? '撤销修改' : 'Undo changes'}
                    </button>
                  </div>
                )}
              </footer>
            )}
          </aside>
        )}
      </div>
    </section>
  )
}
