import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronRight, Globe2, Layers3, Plus, X } from 'lucide-react'
import { MultimodalMapCanvas, type MapRoute } from '../MultimodalMapCanvas'
import { LaneMaintenancePanel, NewLaneForm, useLaneComparison } from './LaneMaintenancePanel'
import { NodePicker } from './NodePicker'
import { atlasLayers, layerName, useGraphLayers } from './graphLayers'
import { countryDestinationName, endpointAnchor, laneLabel } from '../../services/scenarioCatalog'
import {
  catalogRoutes,
  compareLane,
  geographicRoute,
  laneEndpoints,
  laneRouteNodes,
  routeRoleLabel,
} from '../../services/laneRoutes'
import { laneModes } from '../../services/laneCatalogService'
import { exportLaneCatalog, saveLanes } from '../../services/laneCatalogStorage'
import { modeTitle } from '../../map/mode-labels'
import { multimodalDataService, nodeName, useMapResource, useRouteParamOverrides } from '../../services/multimodalDataService'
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
const empty: never[] = []
const quickGroups = groups.filter((group) => group !== 'none' && group !== 'all' && group !== 'gateway')

function overviewRoutes(
  lane: ReferenceLane,
  ids: ReturnType<typeof laneRouteNodes>,
  mode: Mode | 'all',
  role: RouteRole | 'all',
  candidates: Parameters<typeof catalogRoutes>[2] = [],
  precomputed?: Parameters<typeof catalogRoutes>[3],
) {
  const paths = catalogRoutes(lane, ids, candidates, precomputed).filter(
    (route) => route.legs.length > 0 && (mode === 'all' || route.mode === mode),
  )
  return (['primary', 'alternate', 'secondary_alternate'] as const).flatMap((value) => {
    if (role !== 'all' && role !== value) return []
    const eligible = paths.filter((route) => route.routeRole === value)
    return eligible.find(geographicRoute) ?? eligible.slice(0, 1)
  })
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
  const catalog = useMapResource(multimodalDataService.nodes)
  const catalogNodes = catalog?.data ?? empty
  const [pickedNode, setPickedNode] = useState<GraphNode>()
  const [rememberedNodes, setRememberedNodes] = useState<GraphNode[]>([])
  const rememberNodes = (...newNodes: GraphNode[]) => {
    const extra = newNodes.filter((node) => !catalogNodes.some((item) => item.id === node.id))
    if (extra.length)
      setRememberedNodes((current) => [
        ...new Map([...current, ...extra].map((node) => [node.id, node])).values(),
      ])
  }
  const nodes = useMemo(
    () => [
      ...catalogNodes,
      ...rememberedNodes.filter((node) => !catalogNodes.some((item) => item.id === node.id)),
    ],
    [catalogNodes, rememberedNodes],
  )
  const ids = useMemo(() => laneRouteNodes(nodes), [nodes])
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes])
  const [exploring, setExploring] = useState(false)
  const [group, setGroup] = useState<Group>('all')
  const [major, setMajor] = useState(false)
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
  const [layersOpen, setLayersOpen] = useState(false)
  const layerPanelId = useId()
  const layerButton = useRef<HTMLButtonElement>(null)
  const layerControl = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!layersOpen) return
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !layerControl.current?.contains(event.target)) setLayersOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [layersOpen])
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
    setLayersOpen(false)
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
  const namedLanes = working.map((lane) => ({ lane, label: displayLane(lane) }))
  const originChoices = [
    ...new Map(working.map((lane) => [laneEndpoints(lane, ids).from, endpointName(lane.origin)])).entries(),
  ].sort((a, b) => a[1].localeCompare(b[1], language))
  const activeOrigin = originChoices.some(([id]) => id === originFilter) ? originFilter : ''
  const mapMode = exploring ? 'all' : modeFilter
  const mapRole = exploring ? 'all' : roleFilter
  const mapOrigin = exploring ? '' : activeOrigin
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
    return laneSearch
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((term) => text.includes(term))
  })
  const matchingIds = new Set(matchingLanes.map(({ lane }) => lane.id))
  const hasEditor = Boolean(editedLane)
  const overviewLanes = useMemo(
    () =>
      working.filter((lane) => {
        const { from, to } = laneEndpoints(lane, ids)
        return (
          from !== to &&
          (!mapOrigin || from === mapOrigin) &&
          Object.entries(lane.modes).some(
            ([mode, data]) =>
              (mapMode === 'all' || mode === mapMode) &&
              data.paths.some((path) => mapRole === 'all' || path.role === mapRole),
          )
        )
      }),
    [working, ids, mapOrigin, mapMode, mapRole],
  )
  const overrides = useRouteParamOverrides()
  const laneGeoms = useMapResource(multimodalDataService.laneGeometries)
  const precomputed = laneGeoms?.data
  const loadOverview = useMemo(() => {
    if (!catalog?.data || !showLanes || hasEditor || !overviewLanes.length) return undefined
    if (precomputed) {
      return async () => ({
        routes: overviewLanes.flatMap((lane) =>
          overviewRoutes(lane, ids, mapMode, mapRole, [], precomputed),
        ),
        routerUnavailable: false,
      })
    }
    return async () => {
      const results = await Promise.allSettled(overviewLanes.map((lane) => compareLane(lane, ids)))
      return {
        routes: results.flatMap((result, index) => {
          const data = result.status === 'fulfilled' ? result.value : undefined
          const candidates = data ? [...data.baseline, ...data.alternatives, ...data.landSubstitutions] : []
          return overviewRoutes(overviewLanes[index], ids, mapMode, mapRole, candidates, precomputed)
        }),
        routerUnavailable: results.some((result) => result.status === 'rejected'),
      }
    }
  }, [catalog?.data, showLanes, overviewLanes, ids, mapMode, mapRole, hasEditor, overrides, precomputed])
  const overview = useMapResource(loadOverview)
  const schematics = useMemo(
    () =>
      showLanes && !hasEditor
        ? overviewLanes.flatMap((lane) => overviewRoutes(lane, ids, mapMode, mapRole, [], precomputed))
        : empty,
    [overviewLanes, ids, mapMode, mapRole, showLanes, hasEditor, precomputed],
  )
  const focusedRoutes = useMemo(() => {
    if (!editedLane || !showLanes) return empty
    const data = detailed.data
    return catalogRoutes(
      editedLane,
      ids,
      data ? [...data.baseline, ...data.alternatives, ...data.landSubstitutions] : [],
      precomputed,
    ).filter((route) => route.legs.length > 0)
  }, [editedLane, ids, detailed.data, showLanes, precomputed])
  const laneLabels = new Map(namedLanes.map(({ lane, label }) => [lane.id, label]))
  const visibleRoutes = editedLane
    ? focusedRoutes
    : (overview?.data?.routes ?? schematics).filter(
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
  const markers = nodes
    .filter((node) => {
      if (node.id === selectedId) return true
      if (major && !node.featured) return false
      if (!exploring || group === 'none') return showLanes && laneHubIds.has(node.id)
      return matches(node, group)
    })
    .map((node) => {
      if (exploring) return node
      const refId = ids.reference(node.id)
      const zhName = countryDestinationName(refId, 'zh')
      const enName = countryDestinationName(refId, 'en')
      if (!zhName && !enName) return node
      return { ...node, name_zh: zhName ?? node.name_zh, name_en: enName ?? node.name_en }
    })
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
  const avoid = avoidedAnchors.map(ids.router)
  const spaceVisible = enabled.includes('airspace')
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
        {exploring && (
          <div className="atlas-explore-tools">
            <NodePicker
              language={language}
              label={zh ? '搜索节点、代码或别名' : 'Search nodes, codes or aliases'}
              value={selected}
              onPick={(node) => select(node, true)}
              onClear={clearNode}
            />
            <select
              value={group}
              onChange={(event) => setGroup(event.target.value as Group)}
              aria-label={zh ? '节点或口岸类型' : 'Node or gateway type'}
            >
              {groups.map((id) => (
                <option value={id} key={id}>
                  {nameGroup(id, language)}
                </option>
              ))}
            </select>
            <div
              className="atlas-legend"
              role="group"
              aria-label={zh ? '快捷节点分类' : 'Quick node categories'}
            >
              {quickGroups.map((id) => (
                <button
                  type="button"
                  className="chip"
                  key={id}
                  aria-pressed={group === id}
                  onClick={() => setGroup(group === id ? 'all' : id)}
                >
                  <i style={{ background: `var(--map-${groupColors[id]})` }} />
                  {nameGroup(id, language)}{' '}
                  <span className="tnum">{counts[id]?.toLocaleString(language)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="atlas-toolbar-end">
          {exploring && (draft || saveStatus) && (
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
          <button type="button" className="button primary" disabled={editorDisabled} onClick={startNewLane}>
            <Plus size={15} />
            {zh ? '新增线路' : 'New lane'}
          </button>
          <div
            className="atlas-layer-control"
            ref={layerControl}
            onBlur={(event) => {
              if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
                setLayersOpen(false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && layersOpen) {
                setLayersOpen(false)
                layerButton.current?.focus()
              }
            }}
          >
            <button
              ref={layerButton}
              type="button"
              className="button"
              aria-expanded={layersOpen}
              aria-controls={layerPanelId}
              onClick={() => setLayersOpen(!layersOpen)}
            >
              <Layers3 size={15} />
              {zh ? '图层与工具' : 'Layers & tools'}
            </button>
            <div id={layerPanelId} className="atlas-layers surface" hidden={!layersOpen}>
              <fieldset>
                <legend>{zh ? '地图显示' : 'Map display'}</legend>
                <label className="network-check">
                  <input
                    type="checkbox"
                    checked={major}
                    onChange={(event) => setMajor(event.target.checked)}
                  />
                  {zh ? '仅主要枢纽' : 'Major hubs only'}
                </label>
                <label className="network-check">
                  <input
                    type="checkbox"
                    checked={showLanes}
                    onChange={(event) => setShowLanes(event.target.checked)}
                  />
                  {zh ? '现有线路' : 'Existing lanes'}
                </label>
              </fieldset>
              <fieldset>
                <legend>{zh ? '底图图层' : 'Network layers'}</legend>
                {atlasLayers.map((layer) => (
                  <label className="network-check" key={layer}>
                    <input
                      type="checkbox"
                      checked={enabled.includes(layer)}
                      onChange={(event) =>
                        setEnabled(
                          event.target.checked
                            ? [...enabled, layer]
                            : enabled.filter((item) => item !== layer),
                        )
                      }
                    />
                    {layerName(layer, language)}
                  </label>
                ))}
              </fieldset>
              <div className="atlas-layer-export">
                <button
                  type="button"
                  className="button"
                  onClick={() => exportLaneCatalog(working)}
                  disabled={editorDisabled}
                >
                  {zh ? '导出 lanes.json' : 'Export lanes.json'}
                </button>
              </div>
            </div>
          </div>
        </div>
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
          spaces={
            spaceVisible ? loaded.airspace : loaded.airspace?.filter((space) => space.id === selectedId)
          }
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
          {visibleRoutes.length > 0 && (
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
              (!editedLane && showLanes && overview?.data?.routerUnavailable) ||
              (editedLane && detailed.failed && showLanes)
            const loadingRoutes =
              !routerDown &&
              !catalog?.error &&
              (editedLane ? detailed.loading : Boolean(loadOverview && !overview)) &&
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
                      {matchingLanes.map(({ lane, label }) => (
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
                            <span className="chip-row">
                              <Badge tone={lane.basis === 'verified' ? 'good' : undefined}>
                                {lane.basis === 'verified'
                                  ? zh
                                    ? '已核验'
                                    : 'Verified'
                                  : zh
                                    ? '参考'
                                    : 'Reference'}
                              </Badge>
                              {changedLanes.has(lane.id) && (
                                <Badge tone="guarded">{zh ? '未保存' : 'Unsaved'}</Badge>
                              )}
                              {Object.values(lane.modes).some((data) =>
                                data.paths.some(
                                  (path) =>
                                    Object.values(path.resources?.customs ?? {}).some((list) => list.length > 0) ||
                                    Object.values(path.resources?.segments ?? {}).some((list) => list.length > 0),
                                ),
                              ) && <Badge>{zh ? '已配资源' : 'Resources'}</Badge>}
                            </span>
                          </button>
                        </li>
                      ))}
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
